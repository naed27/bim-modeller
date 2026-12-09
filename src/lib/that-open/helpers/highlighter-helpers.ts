import * as THREE from "three";
import ENGINE from "@/lib/that-open/instance";

export function setupHighlighter(
    onSelectObject?: (payload: { modelId: string; localId: number } | null) => void
) {
    ENGINE.highlighter.setup({ 
        world: ENGINE.world, 
        selectMaterialDefinition: {
            opacity: 1,
            renderedFaces: 0,
            transparent: false,
            color: new THREE.Color("lightblue"),
        }
    })

    ENGINE.highlighter.events.select.onHighlight.add(async (modelIdMap) => {
        const firstEntry = Object.entries(modelIdMap)?.[0]
        if (!firstEntry) return
        const [modelId, localIds] = firstEntry
        const firstLocalId = [...localIds]?.[0]
        if (firstLocalId !== undefined) {
            onSelectObject?.({ modelId, localId: firstLocalId })
        }
    })

    ENGINE.highlighter.events.select.onClear.add(() => {
        onSelectObject?.(null)
    })
}