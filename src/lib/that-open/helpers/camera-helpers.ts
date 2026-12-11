import * as THREE from "three";
import ENGINE from "@/lib/that-open/instance";
import { CameraProjectionMode, PlanOrElevationPreset } from "@/lib/types";
import { INITIAL_CAMERA_POSITION } from "@/lib/that-open/constants";
import { POSITION, TARGET } from "@/modules/bim-viewer/hooks/use-bim-viewer-controller";

export function getCameraProjectionMode(): CameraProjectionMode {
  const cam = ENGINE.world?.camera as any;
  const raw =
    cam?.projection?.current ??
    cam?.projectionMode ??
    cam?.mode ??
    (cam?.three?.isOrthographicCamera ? "Orthographic" : "Perspective");
  return String(raw).toLowerCase().includes("ortho") ? "Orthographic" : "Perspective";
}

export async function setCameraProjectionMode(
  mode: CameraProjectionMode,
  options?: {
    focusTarget?: THREE.Vector3;
    focusRadius?: number;
  }
): Promise<CameraProjectionMode> {
  const cam = ENGINE.world?.camera as any;
  const controls = cam?.controls;
  if (!cam) return getCameraProjectionMode();

  const currentPos = new THREE.Vector3();
  const currentTarget = new THREE.Vector3();

  try {
    controls?.getPosition?.(currentPos);
    controls?.getTarget?.(currentTarget);
  } catch {
    currentPos.copy(POSITION);
    currentTarget.copy(TARGET);
  }

  const pivot = options?.focusTarget ? options.focusTarget.clone() : currentTarget;
  const offset = currentPos.clone().sub(pivot);
  if (offset.lengthSq() < 0.0001) {
    offset.set(6, 5, 6);
  }

  const targetMode: CameraProjectionMode =
    mode === "Orthographic" ? "Orthographic" : "Perspective";

  try {
    if (cam.projection && typeof cam.projection.set === "function") {
      await cam.projection.set(targetMode);
    } else if (typeof cam.set === "function") {
      await cam.set(targetMode);
    } else if ("mode" in cam) {
      cam.mode = targetMode;
    }
  } catch {
    // Fallback if projection setter throws on specific camera builds
  }

  if (options?.focusRadius && options.focusRadius > 0) {
    const fovDeg = (cam?.three as THREE.PerspectiveCamera)?.fov ?? 45;
    const fovRad = THREE.MathUtils.degToRad(fovDeg);
    const fitDist = Math.max(
      (options.focusRadius / Math.sin(fovRad * 0.5)) * 1.15,
      1.5
    );
    offset.normalize().multiplyScalar(fitDist);
  }

  const nextPos = pivot.clone().add(offset);
  POSITION.copy(nextPos);
  TARGET.copy(pivot);

  if (controls?.setLookAt) {
    try {
      await controls.setLookAt(
        nextPos.x,
        nextPos.y,
        nextPos.z,
        pivot.x,
        pivot.y,
        pivot.z,
        false
      );
    } catch {}
  }

  try {
    cam?.updateProjectionMatrix?.();
    cam?.three?.updateProjectionMatrix?.();
  } catch {}

  await ENGINE.fragments?.core?.update?.(true);
  return getCameraProjectionMode();
}

export async function toggleCameraProjectionMode(options?: {
  focusTarget?: THREE.Vector3;
  focusRadius?: number;
}): Promise<CameraProjectionMode> {
  const current = getCameraProjectionMode();
  return setCameraProjectionMode(
    current === "Perspective" ? "Orthographic" : "Perspective",
    options
  );
}

export async function resetCamera(animate = true) {
  const controls = ENGINE.world?.camera?.controls;
  if (!controls?.setLookAt) return;

  POSITION.set(
    INITIAL_CAMERA_POSITION.positionX,
    INITIAL_CAMERA_POSITION.positionY,
    INITIAL_CAMERA_POSITION.positionZ
  );
  TARGET.set(
    INITIAL_CAMERA_POSITION.targetX,
    INITIAL_CAMERA_POSITION.targetY,
    INITIAL_CAMERA_POSITION.targetZ
  );

  try {
    await controls.setLookAt(
      POSITION.x,
      POSITION.y,
      POSITION.z,
      TARGET.x,
      TARGET.y,
      TARGET.z,
      animate
    );
  } catch {
    controls.setLookAt(
      POSITION.x,
      POSITION.y,
      POSITION.z,
      TARGET.x,
      TARGET.y,
      TARGET.z,
      false
    );
  }
}

export function computeSceneBounds(): THREE.Box3 {
  const box = new THREE.Box3();
  for (const [, model] of ENGINE.fragments?.list ?? []) {
    const obj = (model as any)?.object as THREE.Object3D | undefined;
    if (obj && obj.visible) {
      box.expandByObject(obj);
    }
  }
  if (box.isEmpty()) {
    box.set(new THREE.Vector3(-15, -5, -15), new THREE.Vector3(15, 15, 15));
  }
  return box;
}

export async function applyPlanOrElevationView(
  preset: PlanOrElevationPreset,
  options?: {
    focusTarget?: THREE.Vector3;
    focusRadius?: number;
  }
): Promise<void> {
  if (preset === "3D") {
    await setCameraProjectionMode("Perspective", options);
    if (!options?.focusTarget) {
      await resetCamera(true);
    }
    return;
  }

  const controls = ENGINE.world?.camera?.controls;
  if (!controls?.setLookAt) return;

  const box = computeSceneBounds();
  const center = options?.focusTarget
    ? options.focusTarget.clone()
    : box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = options?.focusRadius
    ? Math.max(options.focusRadius * 2.4, 2)
    : Math.max(size.x, size.y, size.z, 10);
  const dist = maxDim * 1.65;

  await setCameraProjectionMode("Orthographic");

  const nextPos = center.clone();
  switch (preset) {
    case "TOP_PLAN":
      nextPos.set(center.x, center.y + dist, center.z + 0.001);
      break;
    case "FRONT_ELEVATION":
      nextPos.set(center.x, center.y, center.z + dist);
      break;
    case "BACK_ELEVATION":
      nextPos.set(center.x, center.y, center.z - dist);
      break;
    case "RIGHT_ELEVATION":
      nextPos.set(center.x + dist, center.y, center.z);
      break;
    case "LEFT_ELEVATION":
      nextPos.set(center.x - dist, center.y, center.z);
      break;
  }

  POSITION.copy(nextPos);
  TARGET.copy(center);

  await controls.setLookAt(
    nextPos.x,
    nextPos.y,
    nextPos.z,
    center.x,
    center.y,
    center.z,
    true
  );
  await ENGINE.fragments?.core?.update?.(true);
}