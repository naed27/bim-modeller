import ENGINE from "@/lib/that-open/instance"
import { INITIAL_CAMERA_POSITION } from "@/lib/that-open/constants"
import { POSITION, TARGET } from "@/modules/bim-viewer/hooks/use-bim-viewer-controller"

export async function resetCamera(animate = true) {
    const controls = ENGINE.world?.camera?.controls
    if (!controls?.setLookAt) return

    POSITION.set(
        INITIAL_CAMERA_POSITION.positionX,
        INITIAL_CAMERA_POSITION.positionY,
        INITIAL_CAMERA_POSITION.positionZ
    )
    TARGET.set(
        INITIAL_CAMERA_POSITION.targetX,
        INITIAL_CAMERA_POSITION.targetY,
        INITIAL_CAMERA_POSITION.targetZ
    )

    try {
        await controls.setLookAt(
            POSITION.x,
            POSITION.y,
            POSITION.z,
            TARGET.x,
            TARGET.y,
            TARGET.z,
            animate
        )
    } catch {
        controls.setLookAt(
            POSITION.x,
            POSITION.y,
            POSITION.z,
            TARGET.x,
            TARGET.y,
            TARGET.z,
            false
        )
    }
}