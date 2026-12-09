import { useContext } from "react";
import { BimViewerContext } from "../bim-viewer";
import SmartButton from "@/components/ui/smart-button";

export default function BimControlPanelTop() {

    const {
        hasModel,
        isLoading,
        selectedObject,
        isIsolated,
        hiddenObjectKeys,
        hiddenCategories,
        cameraProjection,
        showGrid,
        sectionPlaneCount,
        handleResetView,
        handleShowAllObjects,
        handleToggleProjection,
        handleToggleGrid,
        handleClearSectionPlanes,
    } = useContext(BimViewerContext)

    const hasHiddenOrIsolated =
        isIsolated ||
        (hiddenObjectKeys?.length ?? 0) > 0 ||
        (hiddenCategories?.length ?? 0) > 0

    return (
        <div className="flex flex-nowrap gap-2 justify-between w-full mb-auto">
            <div className="flex flex-wrap gap-2 justify-start">
                <SmartButton 
                    hide={!hasModel || !selectedObject} 
                    className="pointer-events-none bg-blue-950/90 border-blue-400"
                    label={`Selected: ${selectedObject?.name ?? ''}`}
                />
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
            
            <div className="flex flex-wrap gap-2 justify-center" />

            <div className="flex flex-wrap gap-2 justify-end">
                {/* <SmartButton
                    hide={!hasModel}
                    disabled={isLoading}
                    label={`Cam: ${cameraProjection}`}
                    onClick={handleToggleProjection}
                /> */}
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
    )
}