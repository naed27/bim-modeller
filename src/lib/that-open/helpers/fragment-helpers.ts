import * as THREE from "three"
import ENGINE from "@/lib/that-open/instance"
import { BimObjectItem } from "@/lib/types"
import { resetCamera } from "./camera-helpers"
import { POSITION, TARGET } from "./controller-helpers"
import { DEFAULT_FILE_NAME, INPUT_ACCEP_FRAG, INPUT_TYPE, WORKER_URL } from "../constants"

export type ObjectBoundsSummary = {
  width: number
  height: number
  depth: number
}

export function setupFragmentsManager() {
  ENGINE.fragments.init(WORKER_URL)

  ENGINE.world?.camera?.controls?.addEventListener?.("rest", () => ENGINE.fragments?.core?.update?.(true))
  
  ENGINE.world.onCameraChanged.add((camera) => {
    for (const [, model] of ENGINE.fragments?.list){
      model?.useCamera?.(camera?.three);
    }
    ENGINE.fragments?.core?.update?.(true);
  });

  ENGINE.fragments.list.onItemSet.add(({ value: model }: { value: any }) => {
    if (!model) return
    if (model.useCamera && ENGINE.world?.camera?.three) model.useCamera(ENGINE.world.camera.three)
    if (model.object && ENGINE.world?.scene?.three) ENGINE.world.scene.three.add(model.object)
    if (ENGINE.fragments?.core) ENGINE.fragments.core.update(true)
  })
}

export async function extractModelObjects(): Promise<BimObjectItem[]> {
  const objects: BimObjectItem[] = []

  for (const [modelId, model] of ENGINE.fragments.list) {
    if (!model) continue
    try {
      const itemsIds = await model.getItemsIdsWithGeometry()
      if (!itemsIds?.length) continue

      const itemsData = await model.getItemsData(itemsIds, {
        attributesDefault: true,
        relations: {
          IsDefinedBy: { attributes: true, relations: true },
          ContainedInStructure: { attributes: true, relations: false },
        },
      })

      itemsIds.forEach((localId: number, idx: number) => {
        const rawData = (itemsData?.[idx] ?? {}) as Record<string, any>
        const rawName = rawData?.Name?.value ?? rawData?.Name ?? rawData?.ObjectType?.value
        const rawCategory =
          rawData?._category?.value ??
          rawData?.category ??
          rawData?.type ??
          "BIM Element"

        objects.push({
          localId,
          modelId,
          name: rawName ? String(rawName) : `${String(rawCategory)} #${localId}`,
          category: String(rawCategory),
          rawData,
        })
      })
    } catch (err) {
      console.error(`Failed to scrape objects from model ${modelId}:`, err)
    }
  }

  return objects
}

export async function getObjectDimensions(modelId: string, localId: number): Promise<ObjectBoundsSummary | null> {
  const model = ENGINE.fragments.list.get(modelId) as any
  if (!model?.getMergedBox) return null
  try {
    const box: THREE.Box3 = await model.getMergedBox([localId])
    if (!box || box.isEmpty() || !isFinite(box.min.x) || !isFinite(box.max.x)) return null
    const size = box.getSize(new THREE.Vector3())
    return {
      width: Number(size.x.toFixed(3)),
      height: Number(size.y.toFixed(3)),
      depth: Number(size.z.toFixed(3)),
    }
  } catch {
    return null
  }
}

async function computeObjectBoundingBox(model: any, localId: number): Promise<THREE.Box3 | null> {
  try {
    const box: THREE.Box3 = await model.getMergedBox([localId])
    if (box && !box.isEmpty() && isFinite(box.min.x) && isFinite(box.max.x)) {
      return box
    }
  } catch {
    // Fallback below if getMergedBox is unavailable or returns empty
  }

  if (!model?.object) return null
  const fallbackBox = new THREE.Box3().setFromObject(model.object)
  return fallbackBox.isEmpty() ? null : fallbackBox
}

export async function setObjectHighlight(modelId: string, localId: number, enabled: boolean) {
  try {
    await ENGINE.highlighter?.clear?.("select")
    if (enabled) {
      await ENGINE.highlighter?.highlightByID?.("select", {
        [modelId]: new Set([localId]),
      }, true)
    }
  } catch (err) {
    console.warn("Highlight update skipped:", err)
  }
}

export async function flyToObject(modelId: string, localId: number, shouldHighlight = true) {
  const model = ENGINE.fragments.list.get(modelId)
  if (!model) return

  await setObjectHighlight(modelId, localId, shouldHighlight)

  try {
    const box = await computeObjectBoundingBox(model, localId)
    if (!box) return

    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())

    const fovDeg = (ENGINE.world?.camera?.three as THREE.PerspectiveCamera)?.fov ?? 45
    const fovRad = THREE.MathUtils.degToRad(fovDeg)
    const boundingRadius = Math.max(size.length() * 0.5, 0.75)

    const fitDistance = Math.max(
      (boundingRadius / Math.sin(fovRad * 0.5)) * 1.15,
      Math.max(size.x, size.y, size.z) * 1.6,
      1.5
    )

    const viewDir = new THREE.Vector3(0.75, 0.45, 0.85).normalize()
    const camPos = center.clone().addScaledVector(viewDir, fitDistance)

    const controls = ENGINE.world?.camera?.controls
    if (controls?.setLookAt) {
      await controls.setLookAt(
        camPos.x, camPos.y, camPos.z,
        center.x, center.y, center.z,
        true
      )
      controls.getPosition(POSITION)
      controls.getTarget(TARGET)
    }
  } catch (err) {
    console.error("Failed to fly to object:", err)
  }
}

export function toggleCameraProjection() {
  const cam = ENGINE.world?.camera as any
  if (!cam?.setProjection || !cam?.projection) return "Perspective"
  const next = cam.projection.current === "Perspective" ? "Orthographic" : "Perspective"
  cam.setProjection(next)
  return next
}

export function setGridsVisible(visible: boolean) {
  for (const [, grid] of ENGINE.grids?.list ?? []) {
    if (grid?.three) {
      grid.three.visible = visible
    }
  }
}

export async function createSectionPlaneAtObject(modelId: string, localId: number): Promise<number> {
  const model = ENGINE.fragments.list.get(modelId)
  if (!model || !ENGINE.clipper) return ENGINE.clipper?.list?.size ?? 0

  const box = await computeObjectBoundingBox(model, localId)
  const center = box ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3()
  const normal = new THREE.Vector3(0, -1, 0)

  await ENGINE.clipper.create(ENGINE.world)
  return ENGINE.clipper.list.size
}

export function clearSectionPlanes(): number {
  try {
    ENGINE.clipper?.deleteAll?.()
  } catch {}
  return ENGINE.clipper?.list?.size ?? 0
}

export async function setObjectVisibility(modelId: string, localId: number, visible: boolean) {
  const model = ENGINE.fragments.list.get(modelId) as any
  if (!model?.setVisible) return
  await model.setVisible([localId], visible)
  await ENGINE.fragments?.core?.update?.(true)
}

export async function setBatchVisibility(
  items: { modelId: string; localId: number }[],
  visible: boolean
) {
  const byModel = new Map<string, number[]>()
  for (const item of items) {
    const ids = byModel.get(item.modelId) ?? []
    ids.push(item.localId)
    byModel.set(item.modelId, ids)
  }

  for (const [modelId, ids] of byModel.entries()) {
    const model = ENGINE.fragments.list.get(modelId) as any
    if (!model?.setVisible || !ids.length) continue
    await model.setVisible(ids, visible)
  }

  await ENGINE.fragments?.core?.update?.(true)
}

export async function setIsolateObject(
  target: { modelId: string; localId: number } | null,
  allObjects: { modelId: string; localId: number }[]
) {
  const byModel = new Map<string, number[]>()
  for (const obj of allObjects) {
    const list = byModel.get(obj.modelId) ?? []
    list.push(obj.localId)
    byModel.set(obj.modelId, list)
  }

  for (const [modelId, ids] of byModel.entries()) {
    const model = ENGINE.fragments.list.get(modelId) as any
    if (!model?.setVisible) continue

    if (!target) {
      await model.setVisible(ids, true)
    } else {
      const hiddenIds = ids.filter((id) => !(modelId === target.modelId && id === target.localId))
      const shownIds = ids.filter((id) => modelId === target.modelId && id === target.localId)
      if (hiddenIds.length) await model.setVisible(hiddenIds, false)
      if (shownIds.length) await model.setVisible(shownIds, true)
    }
  }

  await ENGINE.fragments?.core?.update?.(true)
}

export async function showAllModelObjects() {
  for (const [, model] of ENGINE.fragments.list) {
    const m = model as any
    if (!m?.setVisible || !m?.getItemsIdsWithGeometry) continue
    const ids = await m.getItemsIdsWithGeometry()
    if (ids?.length) await m.setVisible(ids, true)
  }
  await ENGINE.fragments?.core?.update?.(true)
}

export async function clearSelectionHighlight() {
  try {
    await ENGINE.highlighter?.clear?.("select")
  } catch {}
}

export const clearFragments = async ({
  onLoadEnd,
  onLoadStart,
  onClearCallback,
}:{
  onLoadEnd?: (...args: any) => void,
  onLoadStart?: (...args: any) => void,
  onClearCallback?: (...args: any) => void,
}={}) => {
  try {
    onLoadStart?.()
    ENGINE.fragments.core.update(true)
    await ENGINE.highlighter?.clear?.()
    clearSectionPlanes()
    for (const [key, model] of ENGINE.fragments.list) {
      await model?.dispose?.()
      ENGINE.world.scene.three.remove(model?.object)
      ENGINE.fragments.list.delete(key)
    }
    ENGINE.fragments.list?.clear()
    resetCamera()
    ENGINE.fragments.core.update(true)
    ENGINE.model = undefined
    onClearCallback?.()
  } catch (err) {} finally {
    onLoadEnd?.()
  }
}

export async function loadFragFile({
  onLoadEnd,
  onLoadStart,
  onClearCallback,
  onSuccessfulLoad,
}:{
  onLoadEnd?: (...args: any) => void,
  onLoadStart?: (...args: any) => void,
  onClearCallback?: (...args: any) => void,
  onSuccessfulLoad?: (...args: any) => void,
}): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const input = document.createElement('input')
    input.type = INPUT_TYPE
    input.accept = INPUT_ACCEP_FRAG

    input.onchange = async () => {
      onLoadStart?.()
      const file = input.files?.[0]
      if (!file) return reject()

      try {
        await clearFragments({ onClearCallback })
        const data = await file.arrayBuffer()
        const buffer = new Uint8Array(data)
        
        const model = await ENGINE.fragments.core.load(buffer, {
          modelId: file.name,
          camera: ENGINE.world.camera.three,
        })

        ENGINE.model = model
        onSuccessfulLoad?.()
        resolve()
      } catch (err) {
        reject(err)
      } finally {
        onLoadEnd?.()
      }
    }

    input.click()
  })
}

export async function downloadFragments(defaultFileName = DEFAULT_FILE_NAME) {
  const [model] = ENGINE.fragments.list.values()
  if (!model) return

  const buffer = await model.getBuffer(false)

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
      })
      const writable = await handle.createWritable()
      await writable.write(buffer)
      await writable.close()
    } catch (err) {}
  } else {
    const file = new File([buffer], defaultFileName)
    const link = document.createElement("a")
    link.href = URL.createObjectURL(file)
    link.download = file.name
    link.click()
    URL.revokeObjectURL(link.href)
  }
}

export async function loadSampleFragModel({
  onLoadEnd,
  onLoadStart,
  onClearCallback,
  onSuccessfulLoad,
}: {
  onLoadEnd?: (...args: any) => void,
  onLoadStart?: (...args: any) => void,
  onClearCallback?: (...args: any) => void,
  onSuccessfulLoad?: (...args: any) => void,
}) {
  onLoadStart?.()

  try {
      await clearFragments({ onClearCallback })

      const response = await fetch('/test-files/test-model.frag') 
      if (!response.ok) throw new Error(`Failed to fetch model: ${response.statusText}`)

      const arrayBuffer = await response.arrayBuffer()
      const buffer = new Uint8Array(arrayBuffer)

      const model = await ENGINE.fragments.core.load(buffer, {
          modelId: 'test-model.frag',
          camera: ENGINE.world.camera.three,
      })

      ENGINE.model = model

      onSuccessfulLoad?.()
  } catch (err) {
      console.error('Error loading sample model:', err)
      throw err
  } finally {
      onLoadEnd?.()
  }
}