import * as THREE from "three";
import ENGINE from "@/lib/that-open/instance";

export function setupHighlighter(
  onSelectObject?: (payload: { modelId: string; localId: number } | null) => void,
  onHoverObject?: (payload: { modelId: string; localId: number } | null) => void
) {
  ENGINE.highlighter.setup({
    world: ENGINE.world,
    selectMaterialDefinition: {
      opacity: 1,
      renderedFaces: 0,
      transparent: false,
      color: new THREE.Color("#38bdf8"),
    },
  });

  try {
    const hoverStyle = (ENGINE.highlighter as any).styles?.get?.("hover");
    if (!hoverStyle && typeof (ENGINE.highlighter as any).add === "function") {
      (ENGINE.highlighter as any).add("hover", new THREE.Color("#facc15"), 0.45);
    }
  } catch {}

  ENGINE.highlighter.events.select.onHighlight.add((modelIdMap) => {
    const firstEntry = Object.entries(modelIdMap ?? {})?.[0];
    if (!firstEntry) return;
    const [modelId, localIds] = firstEntry;
    const firstLocalId = [...(localIds ?? [])]?.[0];
    if (firstLocalId !== undefined) {
      onSelectObject?.({ modelId, localId: firstLocalId });
    }
  });

  ENGINE.highlighter.events.select.onClear.add(() => {
    onSelectObject?.(null);
  });

  const hoverEvents = (ENGINE.highlighter as any)?.events?.hover;
  if (hoverEvents?.onHighlight?.add) {
    hoverEvents.onHighlight.add((modelIdMap: Record<string, Set<number>>) => {
      const firstEntry = Object.entries(modelIdMap ?? {})?.[0];
      if (!firstEntry) return;
      const [modelId, localIds] = firstEntry;
      const firstLocalId = [...(localIds ?? [])]?.[0];
      if (firstLocalId !== undefined) {
        onHoverObject?.({ modelId, localId: firstLocalId });
      }
    });
  }

  if (hoverEvents?.onClear?.add) {
    hoverEvents.onClear.add(() => {
      onHoverObject?.(null);
    });
  }
}