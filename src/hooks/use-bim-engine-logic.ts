import {
  useRef,
  useMemo,
  useState,
  useEffect,
  useCallback,
  useLayoutEffect,
} from "react"
import {
  flyToObject,
  loadFragFile,
  clearFragments,
  setIsolateObject,
  setGridsVisible,
  setBatchVisibility,
  setObjectHighlight,
  setObjectVisibility,
  showAllModelObjects,
  restoreSceneOpacity,
  dimOtherObjectsOpacity,
  clearSectionPlanes,
  downloadFragments,
  loadSampleFragModel,
  extractModelObjects,
  getObjectDimensions,
  clearSelectionHighlight,
  ObjectBoundsSummary,
} from "@/lib/that-open/helpers/fragment-helpers"
import { BimObjectItem } from "@/lib/types"
import ENGINE from "@/lib/that-open/instance"
import { loadIfcFile } from "@/lib/that-open/helpers/ifc-helpers"
import { resetCamera } from "@/lib/that-open/helpers/camera-helpers"

export default function useBimEngineLogic({
  onLoadEndCallback,
  onLoadStartCallback,
  onSelectObjectCallback,
  onModelLoadedCallback,
}: {
  onLoadEndCallback?: (...args: any) => any
  onLoadStartCallback?: (...args: any) => any
  onSelectObjectCallback?: (item: BimObjectItem | null) => any
  onModelLoadedCallback?: (...args: any) => any
} = {}) {
  const initialized = useRef(false)
  const isSelectingFromCanvas = useRef(false)
  const isUpdatingHighlight = useRef(false)
  const [engine, setEngine] = useState<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isExtractingObjects, setIsExtractingObjects] = useState(false)
  const [modelObjects, setModelObjects] = useState<BimObjectItem[]>([])
  const [selectedObject, setSelectedObject] = useState<BimObjectItem | null>(null)
  const [selectedDimensions, setSelectedDimensions] = useState<ObjectBoundsSummary | null>(null)
  const [isHighlighted, setIsHighlighted] = useState(true)
  const [isIsolated, setIsIsolated] = useState(false)
  const [hiddenObjectKeys, setHiddenObjectKeys] = useState<string[]>([])
  const [hiddenCategories, setHiddenCategories] = useState<string[]>([])
  const [showGrid, setShowGrid] = useState(true)
  const [sectionPlaneCount, setSectionPlaneCount] = useState(0)

  const runWithLoading = useCallback(async <T,>(action: () => Promise<T> | T): Promise<T | undefined> => {
    setIsLoading(true)
    try {
      return await action()
    } finally {
      setIsLoading(false)
    }
  }, [])

  const onLoadStart = () => {
    setIsLoading?.(true)
    onLoadStartCallback?.()
  }

  const onLoadEnd = () => {
    setIsLoading?.(false)
    onLoadEndCallback?.()
  }

  const onSuccessfulLoad = useCallback(async () => {
    setIsExtractingObjects(true)
    try {
      const objects = await extractModelObjects()
      setModelObjects(objects)
      setSelectedObject(null)
      setSelectedDimensions(null)
      setIsHighlighted(true)
      setIsIsolated(false)
      setHiddenObjectKeys([])
      setHiddenCategories([])
      setSectionPlaneCount(0)
      onModelLoadedCallback?.()
    } finally {
      setIsExtractingObjects(false)
    }
  }, [onModelLoadedCallback])

  const onClearCallback = useCallback(() => {
    setModelObjects([])
    setSelectedObject(null)
    setSelectedDimensions(null)
    setIsHighlighted(true)
    setIsIsolated(false)
    setHiddenObjectKeys([])
    setHiddenCategories([])
    setSectionPlaneCount(0)
  }, [])

  const initializeWorld = useCallback(async () => {
    if (initialized.current) return
    initialized.current = true
    if (!containerRef.current) return
    const worldEngine = await ENGINE.generateEngine(containerRef.current)
    setEngine(worldEngine)
  }, [])

  const hasModel = useMemo(() => {
    return (engine?.fragments?.list?.size ?? 0) > 0 || modelObjects.length > 0 || isExtractingObjects
  }, [engine?.fragments?.list?.size, modelObjects.length, isExtractingObjects])

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const obj of modelObjects) {
      counts[obj.category] = (counts[obj.category] ?? 0) + 1
    }
    return counts
  }, [modelObjects])

  useLayoutEffect(() => {
    initializeWorld?.()
  }, [initializeWorld])

  const handleSelectObject = useCallback(
    async (item: BimObjectItem, options?: { skipFlyTo?: boolean }) => {
      setSelectedObject(item)
      onSelectObjectCallback?.(item)

      await runWithLoading(async () => {
        const dims = await getObjectDimensions(item.modelId, item.localId)
        setSelectedDimensions(dims)

        if (isIsolated) {
          await setIsolateObject({ modelId: item.modelId, localId: item.localId }, modelObjects)
        } else {
          const key = `${item.modelId}:${item.localId}`
          if (hiddenObjectKeys.includes(key)) {
            await setObjectVisibility(item.modelId, item.localId, true)
            setHiddenObjectKeys((prev) => prev.filter((k) => k !== key))
          }
        }

        isUpdatingHighlight.current = true
        try {
          if (options?.skipFlyTo) {
            await setObjectHighlight(item.modelId, item.localId, isHighlighted)
            await dimOtherObjectsOpacity(item.modelId, item.localId)
          } else {
            await flyToObject(item.modelId, item.localId, isHighlighted)
          }
        } finally {
          isUpdatingHighlight.current = false
        }
      })
    },
    [onSelectObjectCallback, isIsolated, modelObjects, hiddenObjectKeys, isHighlighted, runWithLoading]
  )

  useEffect(() => {
    const selectEvents = engine?.highlighter?.events?.select
    if (!selectEvents?.onHighlight || !selectEvents?.onClear) return

    const handleCanvasHighlight = async (modelIdMap: Record<string, Set<number>>) => {
      if (isSelectingFromCanvas.current || isUpdatingHighlight.current) return
      const firstEntry = Object.entries(modelIdMap ?? {})?.[0]
      if (!firstEntry) return
      const [modelId, localIds] = firstEntry
      const firstLocalId = [...(localIds ?? [])]?.[0]
      if (firstLocalId === undefined) return

      const matched = modelObjects.find(
        (obj) => obj.modelId === modelId && obj.localId === firstLocalId
      ) ?? {
        modelId,
        localId: firstLocalId,
        name: `Object #${firstLocalId}`,
        category: "BIM Element",
        rawData: {},
      }

      isSelectingFromCanvas.current = true
      try {
        await handleSelectObject(matched, { skipFlyTo: true })
      } finally {
        isSelectingFromCanvas.current = false
      }
    }

    const handleCanvasClear = () => {
      if (isSelectingFromCanvas.current || isUpdatingHighlight.current) return
      restoreSceneOpacity()
      setSelectedObject(null)
      setSelectedDimensions(null)
      onSelectObjectCallback?.(null)
    }

    selectEvents.onHighlight.add(handleCanvasHighlight)
    selectEvents.onClear.add(handleCanvasClear)

    return () => {
      selectEvents.onHighlight.remove?.(handleCanvasHighlight)
      selectEvents.onClear.remove?.(handleCanvasClear)
    }
  }, [engine, modelObjects, handleSelectObject, onSelectObjectCallback])

  const handleToggleHighlight = useCallback(async () => {
    if (!selectedObject) return
    await runWithLoading(async () => {
      const nextHighlighted = !isHighlighted
      setIsHighlighted(nextHighlighted)
      isUpdatingHighlight.current = true
      try {
        await setObjectHighlight(selectedObject.modelId, selectedObject.localId, nextHighlighted)
      } finally {
        isUpdatingHighlight.current = false
      }
    })
  }, [selectedObject, isHighlighted, runWithLoading])

  const handleToggleIsolateSelected = useCallback(async () => {
    if (!selectedObject) return
    await runWithLoading(async () => {
      const nextIsolated = !isIsolated
      setIsIsolated(nextIsolated)
      await setIsolateObject(
        nextIsolated ? { modelId: selectedObject.modelId, localId: selectedObject.localId } : null,
        modelObjects
      )
      if (!nextIsolated) {
        setHiddenObjectKeys([])
        setHiddenCategories([])
      }
      isUpdatingHighlight.current = true
      try {
        await flyToObject(selectedObject.modelId, selectedObject.localId, isHighlighted)
      } finally {
        isUpdatingHighlight.current = false
      }
    })
  }, [selectedObject, isIsolated, modelObjects, isHighlighted, runWithLoading])

  const handleToggleHideSelected = useCallback(async () => {
    if (!selectedObject) return
    await runWithLoading(async () => {
      const key = `${selectedObject.modelId}:${selectedObject.localId}`
      const currentlyHidden = hiddenObjectKeys.includes(key)
      const nextVisible = currentlyHidden

      await setObjectVisibility(selectedObject.modelId, selectedObject.localId, nextVisible)
      setHiddenObjectKeys((prev) =>
        currentlyHidden ? prev.filter((k) => k !== key) : [...prev, key]
      )
    })
  }, [selectedObject, hiddenObjectKeys, runWithLoading])

  const handleToggleCategoryVisibility = useCallback(async (category: string) => {
    if (!category || category === "ALL") return
    await runWithLoading(async () => {
      const isCurrentlyHidden = hiddenCategories.includes(category)
      const nextVisible = isCurrentlyHidden
      const matchingItems = modelObjects.filter((obj) => obj.category === category)

      await setBatchVisibility(matchingItems, nextVisible)
      setHiddenCategories((prev) =>
        isCurrentlyHidden ? prev.filter((c) => c !== category) : [...prev, category]
      )
    })
  }, [hiddenCategories, modelObjects, runWithLoading])

  const handleShowAllObjects = useCallback(async () => {
    await runWithLoading(async () => {
      await showAllModelObjects()
      setIsIsolated(false)
      setHiddenObjectKeys([])
      setHiddenCategories([])
    })
  }, [runWithLoading])

  const handleToggleGrid = useCallback(() => {
    setShowGrid((prev) => {
      const next = !prev
      setGridsVisible(next)
      return next
    })
  }, [])

  const handleClearSectionPlanes = useCallback(() => {
    const count = clearSectionPlanes()
    setSectionPlaneCount(count)
  }, [])

  const handleResetView = useCallback(async () => {
    await runWithLoading(async () => {
      restoreSceneOpacity()
      isUpdatingHighlight.current = true
      try {
        await clearSelectionHighlight()
      } finally {
        isUpdatingHighlight.current = false
      }
      setSelectedObject(null)
      setSelectedDimensions(null)
      onSelectObjectCallback?.(null)
      await resetCamera(true)
    })
  }, [onSelectObjectCallback, runWithLoading])

  const handleLoadIfcFile = async () =>
    await loadIfcFile?.({ onLoadStart, onLoadEnd, onClearCallback, onSuccessfulLoad })

  const handleLoadFragFile = async () =>
    await loadFragFile?.({ onLoadStart, onLoadEnd, onClearCallback, onSuccessfulLoad })

  const handleLoadSampleFragFile = async () =>
    await loadSampleFragModel?.({ onLoadStart, onLoadEnd, onClearCallback, onSuccessfulLoad })

  const handleClearFragments = async () => {
    await clearFragments?.({ onLoadStart, onLoadEnd, onClearCallback })
  }

  const handleDownloadFragFile = () => runWithLoading(() => downloadFragments?.())

  return {
    showGrid,
    hasModel,
    isLoading,
    isIsolated,
    setIsLoading,
    containerRef,
    modelObjects,
    isHighlighted,
    categoryCounts,
    selectedObject,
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
  }
}