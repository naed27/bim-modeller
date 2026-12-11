import { useContext, useState } from "react";
import { BimViewerContext } from "../bim-viewer";
import SmartButton from "@/components/ui/smart-button";

export default function BimControlPanelTop() {
  const {
    hasModel,
    showGrid,
    isLoading,
    isIsolated,
    hoveredObject,
    selectedObject,
    projectionMode,
    handleResetView,
    handleToggleGrid,
    hiddenObjectKeys,
    hiddenCategories,
    sectionPlaneCount,
    handleShowAllObjects,
    handleClearSectionPlanes,
    handleToggleProjection,
    handleSaveViewpoint,
    viewpoints,
    handleApplyViewpoint,
  } = useContext(BimViewerContext);

  const [viewName, setViewName] = useState("");

  const hasHiddenOrIsolated =
    isIsolated ||
    (hiddenObjectKeys?.length ?? 0) > 0 ||
    (hiddenCategories?.length ?? 0) > 0;

  return (
    <div className="flex flex-wrap gap-2 justify-between items-start w-full mb-auto">
      <div className="flex flex-wrap gap-1.5 items-center justify-start">
        <SmartButton
          hide={!hasModel || !selectedObject}
          className="pointer-events-none bg-blue-950/90 border-blue-400"
          label={`Selected: ${selectedObject?.name ?? ""}`}
        />
        {hasModel && hoveredObject && (
          <span className="pointer-events-none px-2.5 py-1 rounded-full text-[11px] bg-amber-950/80 border border-amber-500/50 text-amber-200 truncate max-w-[220px]">
            Hover: {hoveredObject.name}
          </span>
        )}
        <SmartButton
          hide={!hasModel || !hasHiddenOrIsolated}
          disabled={isLoading}
          label={isIsolated ? "Show All (Unisolate)" : "Show All Hidden"}
          onClick={handleShowAllObjects}
        />
        <SmartButton
          hide={!hasModel || sectionPlaneCount <= 0}
          disabled={isLoading}
          label={`Clear Sections (${sectionPlaneCount})`}
          onClick={handleClearSectionPlanes}
        />
      </div>

      <div className="flex flex-wrap gap-1.5 items-center justify-end">
        {hasModel && (
          <div className="pointer-events-auto flex items-center gap-1 rounded-md border border-gray-700 bg-black/80 px-2 py-1 text-[11px]">
            <input
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder="View name..."
              className="w-24 bg-gray-900 border border-gray-700 rounded px-1.5 py-0.5 text-gray-200 focus:outline-none"
            />
            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                handleSaveViewpoint(viewName);
                setViewName("");
              }}
              className="px-1.5 py-0.5 rounded bg-blue-900/80 border border-blue-500/60 text-blue-100 hover:bg-blue-800 cursor-pointer"
            >
              Save View
            </button>
            {viewpoints.slice(0, 3).map((vp) => (
              <button
                key={vp.id}
                type="button"
                disabled={isLoading}
                onClick={() => handleApplyViewpoint(vp)}
                className="px-1.5 py-0.5 rounded bg-gray-900 border border-gray-700 text-gray-300 hover:bg-gray-800 cursor-pointer max-w-[90px] truncate"
                title={`Jump to ${vp.name} (${vp.projection})`}
              >
                {vp.name}
              </button>
            ))}
          </div>
        )}

        <SmartButton
          hide={!hasModel}
          disabled={isLoading}
          label={projectionMode}
          onClick={handleToggleProjection}
        />
        <SmartButton
          hide={!hasModel}
          disabled={isLoading}
          label={`Grid: ${showGrid ? "ON" : "OFF"}`}
          onClick={handleToggleGrid}
        />
        <SmartButton
          hide={!hasModel}
          disabled={isLoading}
          label="Reset View"
          onClick={handleResetView}
        />
      </div>
    </div>
  );
}