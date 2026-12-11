import { Matrix4, Vector3 } from "three"
import ENGINE from "@/lib/that-open/instance"
import { useEffect, useRef, useState } from "react"

export const POSITION = new Vector3()
export const TARGET = new Vector3()
export const FORWARD = new Vector3()
export const RIGHT = new Vector3()
export const UP = new Vector3(0, 1, 0)

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tagName = target.tagName.toLowerCase()
  return (
    tagName === "input" ||
    tagName === "textarea" ||
    tagName === "select" ||
    target.isContentEditable
  )
}

export function useBimViewerController({
  speed = 1,
  rotationSpeed = 0.033,
}: {
  speed?: number
  rotationSpeed?: number
}) {
  const [isEnabled, setIsEnabled] = useState(true)

  const keysRef = useRef<Record<string, boolean>>({})
  const runningRef = useRef(false)
  const intervalRef = useRef<number | null>(null)

  const startLoop = () => {
    if (!runningRef.current) {
      runningRef.current = true
      intervalRef.current = window.setInterval(update, 16)
    }
  }

  const stopLoop = () => {
    runningRef.current = false
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
  }

  const clearMovementKeys = () => {
    keysRef.current = {}
    stopLoop()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (!isEnabled) return
    if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) {
      clearMovementKeys()
      return
    }
    keysRef.current[e.key.toLowerCase()] = true
    startLoop()
  }

  const onKeyUp = (e: KeyboardEvent) => {
    keysRef.current[e.key.toLowerCase()] = false
    if (!Object.values(keysRef.current).some(Boolean)) {
      stopLoop()
    }
  }

  const onFocusIn = (e: FocusEvent) => {
    if (isEditableTarget(e.target)) {
      clearMovementKeys()
    }
  }

  const update = async () => {
    const controls = ENGINE.world.camera.controls

    if (!controls) return
    if (!isEnabled) return

    let moved = false

    controls.getPosition(POSITION)
    controls.getTarget(TARGET)

    FORWARD.copy(TARGET).sub(POSITION).normalize()
    RIGHT.copy(FORWARD).cross(UP).normalize()

    // Movement
    if (keysRef.current["w"]) {
      POSITION.addScaledVector(FORWARD, speed)
      TARGET.addScaledVector(FORWARD, speed)
      moved = true
    }
    if (keysRef.current["s"]) {
      POSITION.addScaledVector(FORWARD, -speed)
      TARGET.addScaledVector(FORWARD, -speed)
      moved = true
    }
    if (keysRef.current["a"]) {
      POSITION.addScaledVector(RIGHT, -speed)
      TARGET.addScaledVector(RIGHT, -speed)
      moved = true
    }
    if (keysRef.current["d"]) {
      POSITION.addScaledVector(RIGHT, speed)
      TARGET.addScaledVector(RIGHT, speed)
      moved = true
    }

    // Rotation
    if (keysRef.current["arrowleft"]) {
      const m = new Matrix4().makeRotationY(rotationSpeed)
      FORWARD.copy(TARGET).sub(POSITION).applyMatrix4(m)
      TARGET.copy(POSITION).add(FORWARD)
      moved = true
    }

    if (keysRef.current["arrowright"]) {
      const m = new Matrix4().makeRotationY(-rotationSpeed)
      FORWARD.copy(TARGET).sub(POSITION).applyMatrix4(m)
      TARGET.copy(POSITION).add(FORWARD)
      moved = true
    }

    if (keysRef.current["arrowup"]) {
      const m = new Matrix4().makeRotationAxis(RIGHT, rotationSpeed)
      FORWARD.copy(TARGET).sub(POSITION).applyMatrix4(m)
      TARGET.copy(POSITION).add(FORWARD)
      moved = true
    }

    if (keysRef.current["arrowdown"]) {
      const m = new Matrix4().makeRotationAxis(RIGHT, -rotationSpeed)
      FORWARD.copy(TARGET).sub(POSITION).applyMatrix4(m)
      TARGET.copy(POSITION).add(FORWARD)
      moved = true
    }

    if (moved) {
      await controls.setLookAt(
        POSITION.x,
        POSITION.y,
        POSITION.z,
        TARGET.x,
        TARGET.y,
        TARGET.z
      )
    }
  }

  const enable = () => setIsEnabled(true)
  const disable = () => setIsEnabled(false)
  const toggle = () => setIsEnabled((c) => !c)

  useEffect(() => {
    const controls = ENGINE.world.camera.controls
    if (!controls) return
    controls.enabled = isEnabled

    if (!isEnabled) {
      clearMovementKeys()
    }

    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("keyup", onKeyUp)
    window.addEventListener("focusin", onFocusIn)

    return () => {
      clearMovementKeys()
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
      window.removeEventListener("focusin", onFocusIn)
    }
  }, [isEnabled, speed, rotationSpeed])

  return {
    enable,
    disable,
    toggle,
  }
}