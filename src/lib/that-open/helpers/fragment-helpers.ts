import * as THREE from "three";
import ENGINE from "@/lib/that-open/instance";
import { BimObjectItem, SpatialNode } from "@/lib/types";
import { resetCamera } from "./camera-helpers";
import { DEFAULT_FILE_NAME, INPUT_ACCEP_FRAG, INPUT_TYPE, WORKER_URL } from "../constants";
import { POSITION, TARGET } from "@/modules/bim-viewer/hooks/use-bim-viewer-controller";

export type ObjectBoundsSummary = {
  width: number;
  height: number;
  depth: number;
};

type MaterialSnapshot = {
  material: THREE.Material;
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
};

const DIMMED_OPACITY = 0.25;
let savedMaterialSnapshots: MaterialSnapshot[] = [];
let activeSelectionOutline: THREE.Box3Helper | null = null;
let lastDimmedTargetKey: string | null = null;

export function clearSelectionOutline() {
  if (!activeSelectionOutline) return;
  try {
    ENGINE.world?.scene?.three?.remove?.(activeSelectionOutline);
    activeSelectionOutline.geometry?.dispose?.();
    (activeSelectionOutline.material as THREE.Material)?.dispose?.();
  } catch {}
  activeSelectionOutline = null;
}

export async function updateSelectionOutline(modelId: string, localId: number, enabled = true) {
  clearSelectionOutline();
  if (!enabled) return;

  const model = ENGINE.fragments?.list?.get(modelId) as any;
  if (!model) return;

  const box = await computeObjectBoundingBox(model, localId);
  if (!box || box.isEmpty()) return;

  const helper = new THREE.Box3Helper(box, new THREE.Color("#38bdf8"));
  ENGINE.world?.scene?.three?.add?.(helper);
  activeSelectionOutline = helper;
}

export function setupFragmentsManager() {
  ENGINE.fragments.init(WORKER_URL);

  ENGINE.world?.camera?.controls?.addEventListener?.("rest", () =>
    ENGINE.fragments?.core?.update?.(true)
  );

  ENGINE.world.onCameraChanged.add((camera) => {
    for (const [, model] of ENGINE.fragments?.list) {
      model?.useCamera?.(camera?.three);
    }
    ENGINE.fragments?.core?.update?.(true);
  });

  ENGINE.fragments.list.onItemSet.add(({ value: model }: { value: any }) => {
    if (!model) return;
    if (model.useCamera && ENGINE.world?.camera?.three) {
      model.useCamera(ENGINE.world.camera.three);
    }
    if (model.object && ENGINE.world?.scene?.three) {
      ENGINE.world.scene.three.add(model.object);
    }
    if (ENGINE.fragments?.core) {
      ENGINE.fragments.core.update(true);
    }
  });
}

function extractSpatialContainerName(rawData: Record<string, any>, fallback = "Unassigned"): string {
  const contained = rawData?.ContainedInStructure;
  if (Array.isArray(contained) && contained.length > 0) {
    const first = contained[0];
    const name =
      first?.RelatingStructure?.Name?.value ??
      first?.RelatingStructure?.Name ??
      first?.Name?.value ??
      first?.Name;
    if (name) return String(name);
  } else if (contained && typeof contained === "object") {
    const name =
      contained?.RelatingStructure?.Name?.value ??
      contained?.RelatingStructure?.Name ??
      contained?.Name?.value ??
      contained?.Name;
    if (name) return String(name);
  }
  return fallback;
}

function extractClassifications(rawData: Record<string, any>): string[] {
  const found: string[] = [];
  const assoc = rawData?.HasAssociations;
  if (Array.isArray(assoc)) {
    for (const item of assoc) {
      const ref = item?.RelatingClassification ?? item;
      const ident = ref?.Identification?.value ?? ref?.Identification ?? ref?.ItemReference?.value;
      const title = ref?.Name?.value ?? ref?.Name;
      const label = [ident, title].filter(Boolean).join(" — ");
      if (label) found.push(String(label));
    }
  }
  return found;
}

export async function extractModelObjects(): Promise<BimObjectItem[]> {
  const objects: BimObjectItem[] = [];

  for (const [modelId, model] of ENGINE.fragments.list) {
    if (!model) continue;
    try {
      const itemsIds = await model.getItemsIdsWithGeometry();
      if (!itemsIds?.length) continue;

      const itemsData = await model.getItemsData(itemsIds, {
        attributesDefault: true,
        relations: {
          IsDefinedBy: { attributes: true, relations: true },
          ContainedInStructure: { attributes: true, relations: true },
          HasAssociations: { attributes: true, relations: true },
        },
      });

      itemsIds.forEach((localId: number, idx: number) => {
        const rawData = (itemsData?.[idx] ?? {}) as Record<string, any>;
        const rawName = rawData?.Name?.value ?? rawData?.Name ?? rawData?.ObjectType?.value;
        const rawCategory =
          rawData?._category?.value ??
          rawData?.category ??
          rawData?.type ??
          "BIM Element";

        const storey = extractSpatialContainerName(rawData, "Default Storey");
        const classifications = extractClassifications(rawData);

        objects.push({
          localId,
          modelId,
          name: rawName ? String(rawName) : `${String(rawCategory)} #${localId}`,
          category: String(rawCategory),
          storey,
          building: "Main Building",
          site: "Default Site",
          project: modelId,
          classifications,
          rawData,
        });
      });
    } catch (err) {
      console.error(`Failed to scrape objects from model ${modelId}:`, err);
    }
  }

  return objects;
}

export function buildSpatialHierarchyTree(objects: BimObjectItem[]): SpatialNode[] {
  if (!objects.length) return [];

  const byProject = new Map<string, BimObjectItem[]>();
  for (const obj of objects) {
    const projKey = obj.project || obj.modelId || "Project";
    const list = byProject.get(projKey) ?? [];
    list.push(obj);
    byProject.set(projKey, list);
  }

  const roots: SpatialNode[] = [];

  for (const [projectName, projItems] of byProject.entries()) {
    const byStorey = new Map<string, BimObjectItem[]>();
    for (const item of projItems) {
      const storeyName = item.storey || "Default Storey";
      const list = byStorey.get(storeyName) ?? [];
      list.push(item);
      byStorey.set(storeyName, list);
    }

    const storeyNodes: SpatialNode[] = [];
    for (const [storeyName, storeyItems] of byStorey.entries()) {
      const byCat = new Map<string, BimObjectItem[]>();
      for (const sItem of storeyItems) {
        const list = byCat.get(sItem.category) ?? [];
        list.push(sItem);
        byCat.set(sItem.category, list);
      }

      const categoryNodes: SpatialNode[] = Array.from(byCat.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([catName, catItems]) => ({
          id: `cat:${projectName}:${storeyName}:${catName}`,
          label: `${catName} (${catItems.length})`,
          kind: "CATEGORY",
          category: catName,
          children: catItems.map((el) => ({
            id: `el:${el.modelId}:${el.localId}`,
            label: `${el.name} #${el.localId}`,
            kind: "ELEMENT",
            category: el.category,
            objectItem: el,
            children: [],
          })),
        }));

      storeyNodes.push({
        id: `storey:${projectName}:${storeyName}`,
        label: storeyName,
        kind: "STOREY",
        children: categoryNodes,
      });
    }

    roots.push({
      id: `project:${projectName}`,
      label: projectName,
      kind: "PROJECT",
      children: [
        {
          id: `site:${projectName}`,
          label: projItems[0]?.site || "Default Site",
          kind: "SITE",
          children: [
            {
              id: `building:${projectName}`,
              label: projItems[0]?.building || "Main Building",
              kind: "BUILDING",
              children: storeyNodes,
            },
          ],
        },
      ],
    });
  }

  return roots;
}

export async function getObjectDimensions(
  modelId: string,
  localId: number
): Promise<ObjectBoundsSummary | null> {
  const model = ENGINE.fragments.list.get(modelId) as any;
  if (!model?.getMergedBox) return null;
  try {
    const box: THREE.Box3 = await model.getMergedBox([localId]);
    if (!box || box.isEmpty() || !isFinite(box.min.x) || !isFinite(box.max.x)) return null;
    const size = box.getSize(new THREE.Vector3());
    return {
      width: Number(size.x.toFixed(3)),
      height: Number(size.y.toFixed(3)),
      depth: Number(size.z.toFixed(3)),
    };
  } catch {
    return null;
  }
}

async function computeObjectBoundingBox(model: any, localId: number): Promise<THREE.Box3 | null> {
  try {
    const box: THREE.Box3 = await model.getMergedBox([localId]);
    if (box && !box.isEmpty() && isFinite(box.min.x) && isFinite(box.max.x)) {
      return box;
    }
  } catch {
    // Fallback below if getMergedBox is unavailable or returns empty
  }

  if (!model?.object) return null;
  const fallbackBox = new THREE.Box3().setFromObject(model.object);
  return fallbackBox.isEmpty() ? null : fallbackBox;
}

function collectObstacleMeshes(excludeRoot?: THREE.Object3D | null): THREE.Object3D[] {
  const obstacles: THREE.Object3D[] = [];
  for (const [, model] of ENGINE.fragments?.list ?? []) {
    const root = (model as any)?.object;
    if (!root) continue;
    root.traverse((child: any) => {
      if (!child?.isMesh || !child.visible) return;
      if (excludeRoot && (child === excludeRoot || isDescendantOf(child, excludeRoot))) return;
      obstacles.push(child);
    });
  }
  return obstacles;
}

function isDescendantOf(node: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let curr: THREE.Object3D | null = node.parent;
  while (curr) {
    if (curr === ancestor) return true;
    curr = curr.parent;
  }
  return false;
}

function pickClearCameraPosition(
  center: THREE.Vector3,
  fitDistance: number,
  targetBox: THREE.Box3,
  targetModelObject?: THREE.Object3D | null
): THREE.Vector3 {
  const candidateDirs = [
    new THREE.Vector3(0.75, 0.45, 0.85),
    new THREE.Vector3(-0.75, 0.45, 0.85),
    new THREE.Vector3(0.75, 0.45, -0.85),
    new THREE.Vector3(-0.75, 0.45, -0.85),
    new THREE.Vector3(0, 0.85, 0.55),
    new THREE.Vector3(1, 0.25, 0),
    new THREE.Vector3(-1, 0.25, 0),
    new THREE.Vector3(0, 0.25, 1),
    new THREE.Vector3(0, 0.25, -1),
  ].map((v) => v.normalize());

  const obstacles = collectObstacleMeshes(targetModelObject);
  const raycaster = new THREE.Raycaster();

  let bestPos = center.clone().addScaledVector(candidateDirs[0], fitDistance);
  let bestScore = Number.POSITIVE_INFINITY;

  for (const dir of candidateDirs) {
    const pos = center.clone().addScaledVector(dir, fitDistance);
    let penalty = 0;

    for (const [, model] of ENGINE.fragments?.list ?? []) {
      const obj = (model as any)?.object;
      if (!obj || obj === targetModelObject || !obj.visible) continue;
      const modelBox = new THREE.Box3().setFromObject(obj);
      if (!modelBox.isEmpty() && modelBox.expandByScalar(0.15).containsPoint(pos)) {
        penalty += 100;
      }
    }

    if (obstacles.length > 0) {
      const toCenter = center.clone().sub(pos);
      const distToCenter = toCenter.length();
      if (distToCenter > 0.001) {
        raycaster.set(pos, toCenter.normalize());
        raycaster.far = distToCenter;
        const hits = raycaster.intersectObjects(obstacles, false);
        const blockingHits = hits.filter((h) => !targetBox.containsPoint(h.point));
        penalty += blockingHits.length * 25;
      }
    }

    penalty += Math.abs(dir.y - 0.4) * 0.5;

    if (penalty < bestScore) {
      bestScore = penalty;
      bestPos = pos;
    }

    if (penalty < 0.5) break;
  }

  return bestPos;
}

export function restoreSceneOpacity() {
  lastDimmedTargetKey = null;
  if (!savedMaterialSnapshots.length) return;
  for (const snap of savedMaterialSnapshots) {
    try {
      snap.material.opacity = snap.opacity;
      snap.material.transparent = snap.transparent;
      snap.material.depthWrite = snap.depthWrite;
      snap.material.needsUpdate = true;
    } catch {}
  }
  savedMaterialSnapshots = [];
}

async function applyPerElementDimmingIfSupported(
  targetModelId: string,
  targetLocalId: number
): Promise<boolean> {
  const fragmentsList = ENGINE.fragments?.list;
  if (!fragmentsList) return false;

  let anyApplied = false;

  for (const [modelId, model] of fragmentsList) {
    const m = model as any;
    if (!m?.getItemsIdsWithGeometry || typeof m.setColor !== "function") continue;

    try {
      const allIds: number[] = await m.getItemsIdsWithGeometry();
      if (!allIds?.length) continue;

      const dimmedIds =
        modelId === targetModelId ? allIds.filter((id) => id !== targetLocalId) : allIds;

      if (dimmedIds.length > 0) {
        await m.setColor(dimmedIds, new THREE.Color(0x666666));
        anyApplied = true;
      }
    } catch {
      return false;
    }
  }

  return anyApplied;
}

export async function dimOtherObjectsOpacity(targetModelId: string, targetLocalId: number) {
  const key = `${targetModelId}:${targetLocalId}`;
  if (lastDimmedTargetKey === key) return;

  restoreSceneOpacity();
  lastDimmedTargetKey = key;

  const perElementApplied = await applyPerElementDimmingIfSupported(targetModelId, targetLocalId);
  if (perElementApplied) {
    return;
  }

  const targetModel = ENGINE.fragments?.list?.get(targetModelId) as any;
  const targetObject = targetModel?.object as THREE.Object3D | undefined;

  for (const [, model] of ENGINE.fragments?.list ?? []) {
    const root = (model as any)?.object as THREE.Object3D | undefined;
    if (!root || !root.visible) continue;

    root.traverse((child: any) => {
      if (!child?.isMesh || !child.material) return;
      if (targetObject && (child === targetObject || isDescendantOf(child, targetObject))) return;

      const mats: THREE.Material[] = Array.isArray(child.material)
        ? child.material
        : [child.material];

      for (const mat of mats) {
        if (!mat || typeof mat.opacity !== "number") continue;
        savedMaterialSnapshots.push({
          material: mat,
          opacity: mat.opacity,
          transparent: Boolean(mat.transparent),
          depthWrite: mat.depthWrite !== false,
        });
        mat.transparent = true;
        mat.opacity = Math.min(mat.opacity, DIMMED_OPACITY);
        mat.depthWrite = false;
        mat.needsUpdate = true;
      }
    });
  }
}

export async function setObjectHighlight(
  modelId: string,
  localId: number,
  enabled: boolean
) {
  try {
    await ENGINE.highlighter?.clear?.("select");
    if (enabled) {
      await ENGINE.highlighter?.highlightByID?.(
        "select",
        {
          [modelId]: new Set([localId]),
        },
        true
      );
      await updateSelectionOutline(modelId, localId, true);
    } else {
      clearSelectionOutline();
    }
  } catch (err) {
    console.warn("Highlight update skipped:", err);
  }
}

export async function flyToObject(
  modelId: string,
  localId: number,
  shouldHighlight = true
) {
  const model = ENGINE.fragments.list.get(modelId) as any;
  if (!model) return;

  await setObjectHighlight(modelId, localId, shouldHighlight);
  await dimOtherObjectsOpacity(modelId, localId);

  try {
    const box = await computeObjectBoundingBox(model, localId);
    if (!box) return;

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());

    const fovDeg = (ENGINE.world?.camera?.three as THREE.PerspectiveCamera)?.fov ?? 45;
    const fovRad = THREE.MathUtils.degToRad(fovDeg);
    const boundingRadius = Math.max(size.length() * 0.5, 0.75);

    const fitDistance = Math.max(
      (boundingRadius / Math.sin(fovRad * 0.5)) * 1.15,
      Math.max(size.x, size.y, size.z) * 1.6,
      1.5
    );

    const camPos = pickClearCameraPosition(center, fitDistance, box, model?.object);

    const controls = ENGINE.world?.camera?.controls;
    if (controls?.setLookAt) {
      await controls.setLookAt(
        camPos.x,
        camPos.y,
        camPos.z,
        center.x,
        center.y,
        center.z,
        true
      );
      controls.getPosition(POSITION);
      controls.getTarget(TARGET);
    }
  } catch (err) {
    console.error("Failed to fly to object:", err);
  }
}

export function setGridsVisible(visible: boolean) {
  for (const [, grid] of ENGINE.grids?.list ?? []) {
    if (grid?.three) {
      grid.three.visible = visible;
    }
  }
}

export function clearSectionPlanes(): number {
  try {
    ENGINE.clipper?.deleteAll?.();
  } catch {}
  return ENGINE.clipper?.list?.size ?? 0;
}

export async function setBatchVisibility(
  items: { modelId: string; localId: number }[],
  visible: boolean
) {
  const byModel = new Map<string, number[]>();
  for (const item of items) {
    const ids = byModel.get(item.modelId) ?? [];
    ids.push(item.localId);
    byModel.set(item.modelId, ids);
  }

  for (const [modelId, ids] of byModel.entries()) {
    const model = ENGINE.fragments.list.get(modelId) as any;
    if (!model?.setVisible || !ids.length) continue;
    await model.setVisible(ids, visible);
  }

  await ENGINE.fragments?.core?.update?.(true);
}

export async function setIsolateObject(
  target: { modelId: string; localId: number } | null,
  allObjects: { modelId: string; localId: number }[]
) {
  const byModel = new Map<string, number[]>();
  for (const obj of allObjects) {
    const list = byModel.get(obj.modelId) ?? [];
    list.push(obj.localId);
    byModel.set(obj.modelId, list);
  }

  for (const [modelId, ids] of byModel.entries()) {
    const model = ENGINE.fragments.list.get(modelId) as any;
    if (!model?.setVisible) continue;

    if (!target) {
      await model.setVisible(ids, true);
    } else {
      const hiddenIds = ids.filter((id) => !(modelId === target.modelId && id === target.localId));
      const shownIds = ids.filter((id) => modelId === target.modelId && id === target.localId);
      if (hiddenIds.length) await model.setVisible(hiddenIds, false);
      if (shownIds.length) await model.setVisible(shownIds, true);
    }
  }

  await ENGINE.fragments?.core?.update?.(true);
}

export async function showAllModelObjects() {
  restoreSceneOpacity();
  for (const [, model] of ENGINE.fragments.list) {
    const m = model as any;
    if (typeof m?.resetColor === "function" && typeof m?.getItemsIdsWithGeometry === "function") {
      const ids = await m.getItemsIdsWithGeometry();
      if (ids?.length) await m.resetColor(ids);
    }
    if (!m?.setVisible || !m?.getItemsIdsWithGeometry) continue;
    const ids = await m.getItemsIdsWithGeometry();
    if (ids?.length) await m.setVisible(ids, true);
  }
  await ENGINE.fragments?.core?.update?.(true);
}

export async function clearSelectionHighlight() {
  try {
    clearSelectionOutline();
    await ENGINE.highlighter?.clear?.("select");
    await ENGINE.fragments?.core?.update?.(true);
  } catch {}
}

export const clearFragments = async ({
  onLoadEnd,
  onLoadStart,
  onClearCallback,
}: {
  onLoadEnd?: (...args: any) => void;
  onLoadStart?: (...args: any) => void;
  onClearCallback?: (...args: any) => void;
} = {}) => {
  try {
    onLoadStart?.();
    restoreSceneOpacity();
    clearSelectionOutline();
    ENGINE.fragments.core.update(true);
    await ENGINE.highlighter?.clear?.();
    clearSectionPlanes();
    for (const [key, model] of ENGINE.fragments.list) {
      await model?.dispose?.();
      ENGINE.world.scene.three.remove(model?.object);
      ENGINE.fragments.list.delete(key);
    }
    ENGINE.fragments.list?.clear();
    await resetCamera(false);
    ENGINE.fragments.core.update(true);
    ENGINE.model = undefined;
    onClearCallback?.();
  } catch (err) {
  } finally {
    onLoadEnd?.();
  }
};

export async function loadFragFile({
  onLoadEnd,
  onLoadStart,
  onClearCallback,
  onSuccessfulLoad,
}: {
  onLoadEnd?: (...args: any) => void;
  onLoadStart?: (...args: any) => void;
  onClearCallback?: (...args: any) => void;
  onSuccessfulLoad?: (...args: any) => void;
}): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const input = document.createElement("input");
    input.type = INPUT_TYPE;
    input.accept = INPUT_ACCEP_FRAG;

    input.onchange = async () => {
      onLoadStart?.();
      const file = input.files?.[0];
      if (!file) return reject();

      try {
        await clearFragments({ onClearCallback });
        const data = await file.arrayBuffer();
        const buffer = new Uint8Array(data);

        const model = await ENGINE.fragments.core.load(buffer, {
          modelId: file.name,
          camera: ENGINE.world.camera.three,
        });

        ENGINE.model = model;
        onSuccessfulLoad?.();
        resolve();
      } catch (err) {
        reject(err);
      } finally {
        onLoadEnd?.();
      }
    };

    input.click();
  });
}

export async function downloadFragments(defaultFileName = DEFAULT_FILE_NAME) {
  const [model] = ENGINE.fragments.list.values();
  if (!model) return;

  const buffer = await model.getBuffer(false);

  if ("showSaveFilePicker" in window) {
    try {
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: defaultFileName,
        types: [
          {
            description: "Fragments File",
            accept: { "application/octet-stream": [".frag"] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(buffer);
      await writable.close();
    } catch (err) {}
  } else {
    const file = new File([buffer], defaultFileName);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(link.href);
  }
}

export async function loadSampleFragModel({
  onLoadEnd,
  onLoadStart,
  onClearCallback,
  onSuccessfulLoad,
}: {
  onLoadEnd?: (...args: any) => void;
  onLoadStart?: (...args: any) => void;
  onClearCallback?: (...args: any) => void;
  onSuccessfulLoad?: (...args: any) => void;
}) {
  onLoadStart?.();

  try {
    await clearFragments({ onClearCallback });

    const response = await fetch("/test-files/test-model.frag");
    if (!response.ok) throw new Error(`Failed to fetch model: ${response.statusText}`);

    const arrayBuffer = await response.arrayBuffer();
    const buffer = new Uint8Array(arrayBuffer);

    const model = await ENGINE.fragments.core.load(buffer, {
      modelId: "test-model.frag",
      camera: ENGINE.world.camera.three,
    });

    ENGINE.model = model;

    onSuccessfulLoad?.();
  } catch (err) {
    console.error("Error loading sample model:", err);
    throw err;
  } finally {
    onLoadEnd?.();
  }
}