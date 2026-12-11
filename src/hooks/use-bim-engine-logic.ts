import * as THREE from "three";
import {
  useRef,
  useMemo,
  useState,
  useEffect,
  useCallback,
  useLayoutEffect,
} from "react";
import {
  flyToObject,
  loadFragFile,
  clearFragments,
  setIsolateObject,
  setGridsVisible,
  setBatchVisibility,
  setObjectHighlight,
  showAllModelObjects,
  restoreSceneOpacity,
  dimOtherObjectsOpacity,
  clearSectionPlanes,
  downloadFragments,
  loadSampleFragModel,
  extractModelObjects,
  getObjectDimensions,
  clearSelectionHighlight,
  buildSpatialHierarchyTree,
  ObjectBoundsSummary,
} from "@/lib/that-open/helpers/fragment-helpers";
import {
  BimObjectItem,
  CameraProjectionMode,
  PlanOrElevationPreset,
  SavedCameraViewpoint,
} from "@/lib/types";
import ENGINE from "@/lib/that-open/instance";
import { loadIfcFile } from "@/lib/that-open/helpers/ifc-helpers";
import {
  resetCamera,
  getCameraProjectionMode,
  setCameraProjectionMode,
  toggleCameraProjectionMode,
  applyPlanOrElevationView,
} from "@/lib/that-open/helpers/camera-helpers";
import { POSITION, TARGET } from "@/modules/bim-viewer/hooks/use-bim-viewer-controller";

export default function useBimEngineLogic({
  onLoadEndCallback,
  onLoadStartCallback,
  onSelectObjectCallback,
  onModelLoadedCallback,
}: {
  onLoadEndCallback?: (...args: any) => any;
  onLoadStartCallback?: (...args: any) => any;
  onSelectObjectCallback?: (item: BimObjectItem | null) => any;
  onModelLoadedCallback?: (...args: any) => any;
} = {}) {
  const initialized = useRef(false);
  const isSelectingFromCanvas = useRef(false);
  const isUpdatingHighlight = useRef(false);
  const [engine, setEngine] = useState<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isExtractingObjects, setIsExtractingObjects] = useState(false);
  const [modelObjects, setModelObjects] = useState<BimObjectItem[]>([]);
  const [selectedObject, setSelectedObject] = useState<BimObjectItem | null>(null);
  const [hoveredObject, setHoveredObject] = useState<BimObjectItem | null>(null);
  const [selectedDimensions, setSelectedDimensions] = useState<ObjectBoundsSummary | null>(null);
  const [isHighlighted, setIsHighlighted] = useState(true);
  const [isIsolated, setIsIsolated] = useState(false);
  const [hiddenObjectKeys, setHiddenObjectKeys] = useState<string[]>([]);
  const [hiddenCategories, setHiddenCategories] = useState<string[]>([]);
  const [showGrid, setShowGrid] = useState(true);
  const [sectionPlaneCount, setSectionPlaneCount] = useState(0);
  const [projectionMode, setProjectionMode] = useState<CameraProjectionMode>("Perspective");
  const [activePlanView, setActivePlanView] = useState<PlanOrElevationPreset>("3D");
  const [viewpoints, setViewpoints] = useState<SavedCameraViewpoint[]>([]);

  const getSelectedFocusBounds = useCallback(async () => {
    if (!selectedObject) return undefined;
    const model = ENGINE.fragments?.list?.get(selectedObject.modelId) as any;
    try {
      const box: THREE.Box3 | undefined = await model?.getMergedBox?.([selectedObject.localId]);
      if (box && !box.isEmpty()) {
        return {
          focusTarget: box.getCenter(new THREE.Vector3()),
          focusRadius: Math.max(box.getSize(new THREE.Vector3()).length() * 0.5, 0.75),
        };
      }
    } catch {}
    return undefined;
  }, [selectedObject]);

  const runWithLoading = useCallback(
    async <T,>(action: () => Promise<T> | T): Promise<T | undefined> => {
      setIsLoading(true);
      try {
        return await action();
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const onLoadStart = () => {
    setIsLoading?.(true);
    onLoadStartCallback?.();
  };

  const onLoadEnd = () => {
    setIsLoading?.(false);
    onLoadEndCallback?.();
  };

  const resetViewerState = useCallback(() => {
    setSelectedObject(null);
    setHoveredObject(null);
    setSelectedDimensions(null);
    setIsHighlighted(true);
    setIsIsolated(false);
    setHiddenObjectKeys([]);
    setHiddenCategories([]);
    setSectionPlaneCount(0);
    setActivePlanView("3D");
  }, []);

  const onSuccessfulLoad = useCallback(async () => {
    setIsExtractingObjects(true);
    try {
      const objects = await extractModelObjects();
      setModelObjects(objects);
      resetViewerState();
      setProjectionMode(getCameraProjectionMode());
      onModelLoadedCallback?.();
    } finally {
      setIsExtractingObjects(false);
    }
  }, [onModelLoadedCallback, resetViewerState]);

  const onClearCallback = useCallback(() => {
    setModelObjects([]);
    resetViewerState();
  }, [resetViewerState]);

  const initializeWorld = useCallback(async () => {
    if (initialized.current) return;
    initialized.current = true;
    if (!containerRef.current) return;
    const worldEngine = await ENGINE.generateEngine(containerRef.current);
    setEngine(worldEngine);
    setProjectionMode(getCameraProjectionMode());
  }, []);

  const hasModel = useMemo(() => {
    return (
      (engine?.fragments?.list?.size ?? 0) > 0 ||
      modelObjects.length > 0 ||
      isExtractingObjects
    );
  }, [engine?.fragments?.list?.size, modelObjects.length, isExtractingObjects]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const obj of modelObjects) {
      counts[obj.category] = (counts[obj.category] ?? 0) + 1;
    }
    return counts;
  }, [modelObjects]);

  const spatialTree = useMemo(() => buildSpatialHierarchyTree(modelObjects), [modelObjects]);

  useLayoutEffect(() => {
    initializeWorld?.();
  }, [initializeWorld]);

  const handleSelectObject = useCallback(
    async (item: BimObjectItem, options?: { skipFlyTo?: boolean }) => {
      setSelectedObject(item);
      onSelectObjectCallback?.(item);

      const dims = await getObjectDimensions(item.modelId, item.localId);
      setSelectedDimensions(dims);

      if (isIsolated) {
        await setIsolateObject({ modelId: item.modelId, localId: item.localId }, modelObjects);
      } else {
        const key = `${item.modelId}:${item.localId}`;
        if (hiddenObjectKeys.includes(key)) {
          await setBatchVisibility([{ modelId: item.modelId, localId: item.localId }], true);
          setHiddenObjectKeys((prev) => prev.filter((k) => k !== key));
        }
      }

      isUpdatingHighlight.current = true;
      try {
        if (options?.skipFlyTo) {
          await setObjectHighlight(item.modelId, item.localId, isHighlighted);
          await dimOtherObjectsOpacity(item.modelId, item.localId);
        } else {
          await flyToObject(item.modelId, item.localId, isHighlighted);
        }
      } finally {
        isUpdatingHighlight.current = false;
      }
    },
    [
      onSelectObjectCallback,
      isIsolated,
      modelObjects,
      hiddenObjectKeys,
      isHighlighted,
    ]
  );

  // Canvas selection + hover events
  useEffect(() => {
    const selectEvents = engine?.highlighter?.events?.select;
    if (!selectEvents?.onHighlight || !selectEvents?.onClear) return;

    const resolveItem = (modelId: string, localId: number): BimObjectItem =>
      modelObjects.find((obj) => obj.modelId === modelId && obj.localId === localId) ?? {
        modelId,
        localId,
        name: `Object #${localId}`,
        category: "BIM Element",
        rawData: {},
      };

    const handleCanvasHighlight = async (modelIdMap: Record<string, Set<number>>) => {
      if (isSelectingFromCanvas.current || isUpdatingHighlight.current) return;
      const firstEntry = Object.entries(modelIdMap ?? {})?.[0];
      if (!firstEntry) return;
      const [modelId, localIds] = firstEntry;
      const firstLocalId = [...(localIds ?? [])]?.[0];
      if (firstLocalId === undefined) return;

      isSelectingFromCanvas.current = true;
      try {
        await handleSelectObject(resolveItem(modelId, firstLocalId), { skipFlyTo: true });
      } finally {
        isSelectingFromCanvas.current = false;
      }
    };

    const handleCanvasClear = () => {
      if (isSelectingFromCanvas.current || isUpdatingHighlight.current) return;
      restoreSceneOpacity();
      setSelectedObject(null);
      setSelectedDimensions(null);
      onSelectObjectCallback?.(null);
    };

    const hoverEvents = engine?.highlighter?.events?.hover;
    const handleHoverHighlight = (modelIdMap: Record<string, Set<number>>) => {
      const firstEntry = Object.entries(modelIdMap ?? {})?.[0];
      if (!firstEntry) return;
      const [modelId, localIds] = firstEntry;
      const firstLocalId = [...(localIds ?? [])]?.[0];
      if (firstLocalId === undefined) return;
      setHoveredObject(resolveItem(modelId, firstLocalId));
    };

    const handleHoverClear = () => {
      setHoveredObject(null);
    };

    selectEvents.onHighlight.add(handleCanvasHighlight);
    selectEvents.onClear.add(handleCanvasClear);
    hoverEvents?.onHighlight?.add?.(handleHoverHighlight);
    hoverEvents?.onClear?.add?.(handleHoverClear);

    return () => {
      selectEvents.onHighlight.remove?.(handleCanvasHighlight);
      selectEvents.onClear.remove?.(handleCanvasClear);
      hoverEvents?.onHighlight?.remove?.(handleHoverHighlight);
      hoverEvents?.onClear?.remove?.(handleHoverClear);
    };
  }, [engine, modelObjects, handleSelectObject, onSelectObjectCallback]);

  const handleToggleHighlight = useCallback(async () => {
    if (!selectedObject) return;
    const nextHighlighted = !isHighlighted;
    setIsHighlighted(nextHighlighted);
    isUpdatingHighlight.current = true;
    try {
      await setObjectHighlight(selectedObject.modelId, selectedObject.localId, nextHighlighted);
    } finally {
      isUpdatingHighlight.current = false;
    }
  }, [selectedObject, isHighlighted]);

  const handleToggleIsolateSelected = useCallback(async () => {
    if (!selectedObject) return;
    const nextIsolated = !isIsolated;
    setIsIsolated(nextIsolated);
    await setIsolateObject(
      nextIsolated ? { modelId: selectedObject.modelId, localId: selectedObject.localId } : null,
      modelObjects
    );
    if (!nextIsolated) {
      setHiddenObjectKeys([]);
      setHiddenCategories([]);
    }
    isUpdatingHighlight.current = true;
    try {
      await flyToObject(selectedObject.modelId, selectedObject.localId, isHighlighted);
    } finally {
      isUpdatingHighlight.current = false;
    }
  }, [selectedObject, isIsolated, modelObjects, isHighlighted]);

  const handleToggleHideSelected = useCallback(async () => {
    if (!selectedObject) return;
    const key = `${selectedObject.modelId}:${selectedObject.localId}`;
    const currentlyHidden = hiddenObjectKeys.includes(key);
    const nextVisible = currentlyHidden;

    await setBatchVisibility(
      [{ modelId: selectedObject.modelId, localId: selectedObject.localId }],
      nextVisible
    );
    setHiddenObjectKeys((prev) =>
      currentlyHidden ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }, [selectedObject, hiddenObjectKeys]);

  const handleToggleCategoryVisibility = useCallback(
    async (category: string) => {
      if (!category || category === "ALL") return;
      const isCurrentlyHidden = hiddenCategories.includes(category);
      const nextVisible = isCurrentlyHidden;
      const matchingItems = modelObjects.filter((obj) => obj.category === category);

      await setBatchVisibility(matchingItems, nextVisible);
      setHiddenCategories((prev) =>
        isCurrentlyHidden ? prev.filter((c) => c !== category) : [...prev, category]
      );
    },
    [hiddenCategories, modelObjects]
  );

  const handleShowAllObjects = useCallback(async () => {
    await showAllModelObjects();
    setIsIsolated(false);
    setHiddenObjectKeys([]);
    setHiddenCategories([]);
  }, []);

  const handleToggleGrid = useCallback(() => {
    setShowGrid((prev) => {
      const next = !prev;
      setGridsVisible(next);
      return next;
    });
  }, []);

  const handleClearSectionPlanes = useCallback(() => {
    const count = clearSectionPlanes();
    setSectionPlaneCount(count);
  }, []);

  const handleToggleProjection = useCallback(async () => {
    const focusBounds = await getSelectedFocusBounds();
    const nextMode = await toggleCameraProjectionMode(focusBounds);
    setProjectionMode(nextMode);

    if (selectedObject) {
      isUpdatingHighlight.current = true;
      try {
        await flyToObject(selectedObject.modelId, selectedObject.localId, isHighlighted);
      } finally {
        isUpdatingHighlight.current = false;
      }
    }
  }, [getSelectedFocusBounds, selectedObject, isHighlighted]);

  const handleSelectPlanView = useCallback(
    async (preset: PlanOrElevationPreset) => {
      setActivePlanView(preset);
      const focusBounds = await getSelectedFocusBounds();
      await applyPlanOrElevationView(preset, focusBounds);
      setProjectionMode(getCameraProjectionMode());

      if (selectedObject && preset === "3D") {
        isUpdatingHighlight.current = true;
        try {
          await flyToObject(selectedObject.modelId, selectedObject.localId, isHighlighted);
        } finally {
          isUpdatingHighlight.current = false;
        }
      }
    },
    [getSelectedFocusBounds, selectedObject, isHighlighted]
  );

  const handleSaveViewpoint = useCallback(
    (customName?: string) => {
      const controls = ENGINE.world?.camera?.controls;
      const pos = { x: POSITION.x, y: POSITION.y, z: POSITION.z };
      const tgt = { x: TARGET.x, y: TARGET.y, z: TARGET.z };
      try {
        controls?.getPosition?.(POSITION);
        controls?.getTarget?.(TARGET);
        pos.x = Number(POSITION.x.toFixed(2));
        pos.y = Number(POSITION.y.toFixed(2));
        pos.z = Number(POSITION.z.toFixed(2));
        tgt.x = Number(TARGET.x.toFixed(2));
        tgt.y = Number(TARGET.y.toFixed(2));
        tgt.z = Number(TARGET.z.toFixed(2));
      } catch {}

      const vp: SavedCameraViewpoint = {
        id: `vp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: customName?.trim() || `Viewpoint ${viewpoints.length + 1}`,
        projection: projectionMode,
        position: pos,
        target: tgt,
        selectedObjectKey: selectedObject
          ? `${selectedObject.modelId}:${selectedObject.localId}`
          : null,
      };
      setViewpoints((prev) => [vp, ...prev]);
    },
    [viewpoints.length, projectionMode, selectedObject]
  );

  const handleApplyViewpoint = useCallback(async (vp: SavedCameraViewpoint) => {
    await setCameraProjectionMode(vp.projection);
    setProjectionMode(vp.projection);
    POSITION.set(vp.position.x, vp.position.y, vp.position.z);
    TARGET.set(vp.target.x, vp.target.y, vp.target.z);
    await ENGINE.world?.camera?.controls?.setLookAt?.(
      vp.position.x,
      vp.position.y,
      vp.position.z,
      vp.target.x,
      vp.target.y,
      vp.target.z,
      true
    );
    await ENGINE.fragments?.core?.update?.(true);
  }, []);

  const handleDeleteViewpoint = useCallback((id: string) => {
    setViewpoints((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleResetView = useCallback(async () => {
    restoreSceneOpacity();
    isUpdatingHighlight.current = true;
    try {
      await clearSelectionHighlight();
    } finally {
      isUpdatingHighlight.current = false;
    }
    setSelectedObject(null);
    setSelectedDimensions(null);
    setActivePlanView("3D");
    await setCameraProjectionMode("Perspective");
    setProjectionMode("Perspective");
    onSelectObjectCallback?.(null);
    await resetCamera(true);
  }, [onSelectObjectCallback]);

  const handleLoadIfcFile = async () =>
    await runWithLoading(() =>
      loadIfcFile?.({ onLoadStart, onLoadEnd, onClearCallback, onSuccessfulLoad })
    );

  const handleLoadFragFile = async () =>
    await runWithLoading(() =>
      loadFragFile?.({ onLoadStart, onLoadEnd, onClearCallback, onSuccessfulLoad })
    );

  const handleLoadSampleFragFile = async () =>
    await runWithLoading(() =>
      loadSampleFragModel?.({ onLoadStart, onLoadEnd, onClearCallback, onSuccessfulLoad })
    );

  const handleClearFragments = async () => {
    await runWithLoading(() =>
      clearFragments?.({ onLoadStart, onLoadEnd, onClearCallback })
    );
  };

  const handleDownloadFragFile = () => runWithLoading(() => downloadFragments?.());

  return {
    showGrid,
    hasModel,
    isLoading,
    isIsolated,
    spatialTree,
    setIsLoading,
    containerRef,
    modelObjects,
    hoveredObject,
    isHighlighted,
    categoryCounts,
    selectedObject,
    projectionMode,
    activePlanView,
    viewpoints,
    hiddenObjectKeys,
    hiddenCategories,
    handleToggleGrid,
    handleResetView,
    sectionPlaneCount,
    handleLoadIfcFile,
    setSelectedObject,
    selectedDimensions,
    handleLoadFragFile,
    handleSelectObject,
    isExtractingObjects,
    handleShowAllObjects,
    handleClearFragments,
    handleToggleHighlight,
    handleDownloadFragFile,
    handleToggleHideSelected,
    handleLoadSampleFragFile,
    handleClearSectionPlanes,
    handleToggleIsolateSelected,
    handleToggleCategoryVisibility,
    handleToggleProjection,
    handleSelectPlanView,
    handleSaveViewpoint,
    handleApplyViewpoint,
    handleDeleteViewpoint,
  };
}