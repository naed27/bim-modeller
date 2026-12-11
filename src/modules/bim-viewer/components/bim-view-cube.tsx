import { useContext } from "react";
import { BimViewerContext } from "../bim-viewer";
import { PlanOrElevationPreset } from "@/lib/types";

const FACE_BUTTONS: { label: string; preset: PlanOrElevationPreset; title: string }[] = [
  { label: "TOP", preset: "TOP_PLAN", title: "Top Plan View" },
  { label: "L", preset: "LEFT_ELEVATION", title: "Left Elevation" },
  { label: "3D", preset: "3D", title: "3D Perspective View" },
  { label: "R", preset: "RIGHT_ELEVATION", title: "Right Elevation" },
  { label: "FRONT", preset: "FRONT_ELEVATION", title: "Front Elevation" },
  { label: "BACK", preset: "BACK_ELEVATION", title: "Back Elevation" },
];

export default function BimViewCube() {
  const { hasModel, isLoading, activePlanView, projectionMode, handleSelectPlanView, handleToggleProjection } =
    useContext(BimViewerContext);

  if (!hasModel) return null;

  return (
    <div className="pointer-events-auto rounded-md border border-gray-600 bg-black/85 p-2 text-xs text-gray-200 flex flex-col gap-1.5 shadow-lg">
      <div className="flex items-center justify-between gap-2 border-b border-gray-700 pb-1">
        <span className="font-semibold text-[11px] uppercase tracking-wider text-gray-300">
          View Cube
        </span>
        <button
          type="button"
          disabled={isLoading}
          onClick={handleToggleProjection}
          className="px-1.5 py-0.5 rounded text-[10px] font-mono border border-blue-500/60 bg-blue-950/70 text-blue-200 hover:bg-blue-900 cursor-pointer"
        >
          {projectionMode === "Orthographic" ? "Ortho" : "Persp"}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1">
        {FACE_BUTTONS.map((btn) => {
          const active = activePlanView === btn.preset;
          return (
            <button
              key={btn.preset}
              type="button"
              title={btn.title}
              disabled={isLoading}
              onClick={() => handleSelectPlanView(btn.preset)}
              className={`px-2 py-1 rounded text-[10px] font-mono border transition-colors cursor-pointer ${
                active
                  ? "bg-blue-700 border-blue-400 text-white font-semibold"
                  : "bg-gray-900 border-gray-700 text-gray-300 hover:bg-gray-800 hover:border-gray-500"
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[10px] font-mono text-gray-400 pt-0.5">
        <span className="text-red-400">X+ Right</span>
        <span className="text-emerald-400">Y+ Up</span>
        <span className="text-sky-400">Z+ Front</span>
      </div>
    </div>
  );
}