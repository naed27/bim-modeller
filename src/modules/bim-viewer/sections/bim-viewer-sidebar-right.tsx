import { useContext, useEffect, useMemo, useState } from "react"
import { BimViewerContext } from "../bim-viewer"
import SmartSidebar from "@/layouts/smart-sidebar/smart-sidebar"
import SmartButton from "@/components/ui/smart-button"
import { formatKey } from "@/helpers/format-helpers"
import { ResponsiveBar } from "@nivo/bar"
import { ResponsivePie } from "@nivo/pie"
import { CHART_THEME } from "@/components/nivo/theme"

const INITIAL_PSETS_LIMIT = 6

function toCategoryInitials(category: string): string {
    const cleaned = category.replace(/^IFC/i, "").trim()
    const words = cleaned
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .split(/\s+/)
        .filter(Boolean)

    if (words.length >= 2) {
        return words.map((w) => w[0]).join("").toUpperCase().slice(0, 4)
    }
    return cleaned.slice(0, 3).toUpperCase() || "OBJ"
}

function extractDisplayValue(val: any): string {
    if (val === null || val === undefined) return "—"
    if (typeof val === "object" && "value" in val) {
        return val.value === null || val.value === undefined ? "—" : String(val.value)
    }
    if (typeof val === "boolean") return val ? "Yes" : "No"
    if (typeof val === "number") return Number.isInteger(val) ? String(val) : val.toFixed(4)
    if (typeof val === "string") return val || "—"
    return JSON.stringify(val)
}

export default function BimViewerSidebarRight() {

    const {
        isLoading,
        modelObjects,
        categoryCounts,
        selectedObject,
        selectedDimensions,
        sidebarRightLogic,
        isHighlighted,
        isIsolated,
        hiddenObjectKeys,
        hiddenCategories,
        handleSelectObject,
        handleToggleHighlight,
        handleToggleIsolateSelected,
        handleToggleHideSelected,
        handleAddSectionPlane,
    } = useContext(BimViewerContext)

    const [activeTab, setActiveTab] = useState<"details" | "analytics">("details")
    const [copied, setCopied] = useState(false)
    const [visiblePsetCount, setVisiblePsetCount] = useState(INITIAL_PSETS_LIMIT)

    useEffect(() => {
        setVisiblePsetCount(INITIAL_PSETS_LIMIT)
        setCopied(false)
    }, [selectedObject?.modelId, selectedObject?.localId])

    const { attributes, propertySets } = useMemo(() => {
        if (!selectedObject?.rawData) {
            return { attributes: [], propertySets: [] }
        }

        const attrs: { label: string; value: string }[] = []
        const psets: { title: string; props: { label: string; value: string }[] }[] = []

        Object.entries(selectedObject.rawData).forEach(([key, val]) => {
            if (key.startsWith("_")) return

            if (Array.isArray(val)) {
                val.forEach((relItem: any, index: number) => {
                    const psetName =
                        relItem?.Name?.value ??
                        relItem?.Name ??
                        `${formatKey(key)} #${index + 1}`

                    const propEntries: { label: string; value: string }[] = []
                    const nestedProps = relItem?.HasProperties ?? relItem?.Quantities

                    if (Array.isArray(nestedProps)) {
                        nestedProps.forEach((p: any) => {
                            const pName = p?.Name?.value ?? p?.Name
                            const pVal =
                                p?.NominalValue ??
                                p?.LengthValue ??
                                p?.AreaValue ??
                                p?.VolumeValue ??
                                p?.CountValue ??
                                p?.WeightValue ??
                                p?.Value
                            if (pName) {
                                propEntries.push({
                                    label: String(pName),
                                    value: extractDisplayValue(pVal),
                                })
                            }
                        })
                    } else if (relItem && typeof relItem === "object") {
                        Object.entries(relItem).forEach(([rk, rv]) => {
                            if (!rk.startsWith("_") && rk !== "Name") {
                                propEntries.push({
                                    label: formatKey(rk),
                                    value: extractDisplayValue(rv),
                                })
                            }
                        })
                    }

                    if (propEntries.length > 0) {
                        psets.push({ title: String(psetName), props: propEntries })
                    }
                })
                return
            }

            attrs.push({
                label: formatKey(key),
                value: extractDisplayValue(val),
            })
        })

        return { attributes: attrs, propertySets: psets }
    }, [selectedObject])

    const siblings = useMemo(() => {
        if (!selectedObject) return []
        return (modelObjects ?? []).filter(
            (item) =>
                item.category === selectedObject.category &&
                !(item.modelId === selectedObject.modelId && item.localId === selectedObject.localId)
        )
    }, [modelObjects, selectedObject])

    const topCategoriesChartData = useMemo(() => {
        const entries = Object.entries(categoryCounts ?? {})
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
        return entries.map(([category, count], idx) => ({
            code: `${toCategoryInitials(category)}_${idx + 1}`,
            initials: toCategoryInitials(category),
            fullCategory: category,
            count,
        }))
    }, [categoryCounts])

    const categorySharePieData = useMemo(() => {
        const total = modelObjects?.length ?? 0
        if (!selectedObject || total === 0) return []
        const catCount = categoryCounts?.[selectedObject.category] ?? 1
        const othersCount = Math.max(total - catCount, 0)
        return [
            {
                id: selectedObject.category,
                label: selectedObject.category,
                value: catCount,
            },
            {
                id: "Other Categories",
                label: "Other Categories",
                value: othersCount,
            },
        ]
    }, [selectedObject, categoryCounts, modelObjects?.length])

    const dimensionsBarData = useMemo(() => {
        if (!selectedDimensions) return []
        return [
            { axis: "W", value: selectedDimensions.width },
            { axis: "H", value: selectedDimensions.height },
            { axis: "D", value: selectedDimensions.depth },
        ]
    }, [selectedDimensions])

    const isSelectedHidden = selectedObject
        ? hiddenObjectKeys?.includes(`${selectedObject.modelId}:${selectedObject.localId}`) ||
          hiddenCategories?.includes(selectedObject.category)
        : false

    const visiblePropertySets = useMemo(
        () => propertySets.slice(0, visiblePsetCount),
        [propertySets, visiblePsetCount]
    )

    const remainingPsets = Math.max(propertySets.length - visiblePropertySets.length, 0)

    const handleCopyJson = async () => {
        if (!selectedObject) return
        try {
            await navigator.clipboard.writeText(
                JSON.stringify(
                    {
                        name: selectedObject.name,
                        category: selectedObject.category,
                        localId: selectedObject.localId,
                        modelId: selectedObject.modelId,
                        dimensions: selectedDimensions,
                        attributes: Object.fromEntries(attributes.map((a) => [a.label, a.value])),
                        propertySets: Object.fromEntries(
                            propertySets.map((ps) => [
                                ps.title,
                                Object.fromEntries(ps.props.map((p) => [p.label, p.value])),
                            ])
                        ),
                    },
                    null,
                    2
                )
            )
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
        } catch {}
    }

    return (
        <SmartSidebar {...sidebarRightLogic} className="self-end ml-auto h-full max-h-[calc(100svh-5.5rem)]">
            <div className="flex flex-col flex-1 min-h-0 h-full gap-2.5">
                <div className="border-b border-gray-600 pb-2 shrink-0 flex flex-col gap-2">
                    <div>
                        <h3 className="font-semibold text-sm text-gray-100">
                            Object Inspector
                        </h3>
                        <p className="text-xs text-gray-400 truncate">
                            {selectedObject
                                ? `${selectedObject.category} • Local ID #${selectedObject.localId}`
                                : "Select an object from the left list or 3D canvas"}
                        </p>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                        <button
                            type="button"
                            onClick={() => setActiveTab("details")}
                            className={`py-1 px-2 rounded text-xs font-medium border transition-colors cursor-pointer ${
                                activeTab === "details"
                                    ? "bg-blue-700/80 border-blue-400 text-white"
                                    : "bg-gray-900 border-gray-700 text-gray-300 hover:bg-gray-800"
                            }`}
                        >
                            Details
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab("analytics")}
                            className={`py-1 px-2 rounded text-xs font-medium border transition-colors cursor-pointer ${
                                activeTab === "analytics"
                                    ? "bg-blue-700/80 border-blue-400 text-white"
                                    : "bg-gray-900 border-gray-700 text-gray-300 hover:bg-gray-800"
                            }`}
                        >
                            Analytics
                        </button>
                    </div>
                </div>

                {!selectedObject ? (
                    <div className="flex-1 flex items-center justify-center text-center text-xs text-gray-400 px-4">
                        Click any object in the Model Objects sidebar to fly to it and inspect its details and analytics.
                    </div>
                ) : activeTab === "details" ? (
                    <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pr-1">
                        {/* Summary Header */}
                        <div className="rounded-md border border-blue-500/40 bg-blue-950/30 p-2.5 flex flex-col gap-1 shrink-0">
                            <span className="text-xs text-blue-300 font-medium">
                                {selectedObject.category}
                            </span>
                            <span className="text-sm font-semibold text-white break-words">
                                {selectedObject.name}
                            </span>
                            <span className="text-[11px] font-mono text-gray-400">
                                Model: {selectedObject.modelId} • ID: {selectedObject.localId}
                            </span>
                            <div className="flex flex-wrap gap-1.5 pt-1.5">
                                <SmartButton
                                    disabled={isLoading}
                                    label={isIsolated ? "Unisolate" : "Isolate"}
                                    onClick={handleToggleIsolateSelected}
                                    className={isIsolated ? "bg-blue-700 border-blue-400" : ""}
                                />
                                <SmartButton
                                    disabled={isLoading}
                                    label={isHighlighted ? "Remove Highlight" : "Show Highlight"}
                                    onClick={handleToggleHighlight}
                                    className={!isHighlighted ? "bg-amber-900/60 border-amber-500/60" : ""}
                                />
                                <SmartButton
                                    disabled={isLoading}
                                    label={isSelectedHidden ? "Show Object" : "Hide Object"}
                                    onClick={handleToggleHideSelected}
                                />
                                {/* <SmartButton
                                    disabled={isLoading}
                                    label="Section Plane"
                                    onClick={handleAddSectionPlane}
                                /> */}
                                <SmartButton
                                    disabled={isLoading}
                                    label={copied ? "Copied!" : "Copy Data"}
                                    onClick={handleCopyJson}
                                />
                            </div>
                        </div>

                        {/* Quick Analysis */}
                        <div className="flex flex-col gap-1.5 shrink-0">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                                Quick Analysis
                            </h4>
                            <div className="rounded-md border border-gray-700 bg-gray-900/70 divide-y divide-gray-800">
                                <div className="px-2.5 py-1.5 flex justify-between items-center text-xs">
                                    <span className="text-gray-400">Same Category Count</span>
                                    <span className="text-gray-100 font-mono text-[11px]">
                                        {categoryCounts?.[selectedObject.category] ?? 1}
                                    </span>
                                </div>
                                <div className="px-2.5 py-1.5 flex justify-between items-center text-xs">
                                    <span className="text-gray-400">Property Sets</span>
                                    <span className="text-gray-100 font-mono text-[11px]">
                                        {propertySets.length}
                                    </span>
                                </div>
                                {selectedDimensions && (
                                    <div className="px-2.5 py-1.5 flex justify-between items-start gap-2 text-xs">
                                        <span className="text-gray-400 shrink-0">Bounds (W×H×D)</span>
                                        <span className="text-gray-100 text-right font-mono text-[11px]">
                                            {selectedDimensions.width} × {selectedDimensions.height} × {selectedDimensions.depth}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Direct Attributes */}
                        {attributes.length > 0 && (
                            <div className="flex flex-col gap-1.5 shrink-0">
                                <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                                    Attributes
                                </h4>
                                <div className="rounded-md border border-gray-700 bg-gray-900/70 divide-y divide-gray-800">
                                    {attributes.map((attr, idx) => (
                                        <div
                                            key={`${attr.label}-${idx}`}
                                            className="px-2.5 py-1.5 flex justify-between items-start gap-3 text-xs"
                                        >
                                            <span className="text-gray-400 shrink-0">
                                                {attr.label}
                                            </span>
                                            <span className="text-gray-100 text-right break-all font-mono text-[11px]">
                                                {attr.value}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Property Sets / Relations (Lazy-loaded) */}
                        {visiblePropertySets.map((pset, pIdx) => (
                            <div key={`${pset.title}-${pIdx}`} className="flex flex-col gap-1.5 shrink-0">
                                <h4 className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                                    {pset.title}
                                </h4>
                                <div className="rounded-md border border-gray-700 bg-gray-900/70 divide-y divide-gray-800">
                                    {pset.props.map((prop, idx) => (
                                        <div
                                            key={`${prop.label}-${idx}`}
                                            className="px-2.5 py-1.5 flex justify-between items-start gap-3 text-xs"
                                        >
                                            <span className="text-gray-400 shrink-0">
                                                {prop.label}
                                            </span>
                                            <span className="text-gray-100 text-right break-all font-mono text-[11px]">
                                                {prop.value}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}

                        {remainingPsets > 0 && (
                            <SmartButton
                                className="w-full text-center shrink-0"
                                label={`Load More Property Sets (${remainingPsets} remaining)`}
                                onClick={() => setVisiblePsetCount((c) => c + INITIAL_PSETS_LIMIT)}
                            />
                        )}
                    </div>
                ) : (
                    <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pr-1">
                        {/* Object & Category Stats */}
                        <div className="grid grid-cols-2 gap-2 shrink-0">
                            <div className="rounded-md border border-gray-700 bg-gray-900/70 p-2">
                                <div className="text-[11px] text-gray-400">Category Items</div>
                                <div className="text-base font-bold font-mono text-blue-300">
                                    {categoryCounts?.[selectedObject.category] ?? 1}
                                </div>
                                <div className="text-[10px] text-gray-500 truncate">
                                    {selectedObject.category}
                                </div>
                            </div>
                            <div className="rounded-md border border-gray-700 bg-gray-900/70 p-2">
                                <div className="text-[11px] text-gray-400">Model Share</div>
                                <div className="text-base font-bold font-mono text-emerald-300">
                                    {(
                                        ((categoryCounts?.[selectedObject.category] ?? 1) /
                                            Math.max(modelObjects?.length ?? 1, 1)) *
                                        100
                                    ).toFixed(1)}
                                    %
                                </div>
                                <div className="text-[10px] text-gray-500">
                                    of {modelObjects?.length ?? 0} total
                                </div>
                            </div>
                        </div>

                        {/* Object Dimensions Chart */}
                        {dimensionsBarData.length > 0 && (
                            <div className="rounded-md border border-gray-700 bg-gray-900/70 p-2.5 flex flex-col gap-1.5 shrink-0">
                                <div className="text-xs font-semibold text-gray-200">
                                    Object Bounding Dimensions (W / H / D)
                                </div>
                                <div className="h-[150px] w-full">
                                    <ResponsiveBar
                                        data={dimensionsBarData}
                                        keys={["value"]}
                                        indexBy="axis"
                                        theme={CHART_THEME}
                                        colors={{ scheme: "category10" }}
                                        margin={{ top: 10, right: 12, bottom: 26, left: 36 }}
                                        enableLabel={true}
                                    />
                                </div>
                            </div>
                        )}

                        {/* Category Share Pie */}
                        {categorySharePieData.length > 0 && (
                            <div className="rounded-md border border-gray-700 bg-gray-900/70 p-2.5 flex flex-col gap-1.5 shrink-0">
                                <div className="text-xs font-semibold text-gray-200">
                                    Category Proportion in Model
                                </div>
                                <div className="h-[150px] w-full">
                                    <ResponsivePie
                                        data={categorySharePieData}
                                        innerRadius={0.5}
                                        padAngle={1}
                                        cornerRadius={3}
                                        theme={CHART_THEME}
                                        colors={{ scheme: "dark2" }}
                                        enableArcLinkLabels={false}
                                        margin={{ top: 10, right: 10, bottom: 10, left: 10 }}
                                    />
                                </div>
                            </div>
                        )}

                        {/* Top Categories Chart (Initials on X-axis) */}
                        {topCategoriesChartData.length > 0 && (
                            <div className="rounded-md border border-gray-700 bg-gray-900/70 p-2.5 flex flex-col gap-1.5 shrink-0">
                                <div className="text-xs font-semibold text-gray-200">
                                    Top Categories by Count
                                </div>
                                <div className="h-[175px] w-full">
                                    <ResponsiveBar
                                        data={topCategoriesChartData}
                                        keys={["count"]}
                                        indexBy="code"
                                        theme={CHART_THEME}
                                        colors={{ scheme: "blue_green" }}
                                        margin={{ top: 10, right: 12, bottom: 30, left: 42 }}
                                        enableLabel={false}
                                        axisBottom={{
                                            tickSize: 5,
                                            tickPadding: 5,
                                            format: (code) =>
                                                topCategoriesChartData.find((d) => d.code === code)?.initials ?? code,
                                        }}
                                        tooltip={({ data }) => (
                                            <div className="rounded border border-gray-600 bg-black px-2 py-1 text-xs text-white shadow-md">
                                                <div className="font-semibold">{data.fullCategory}</div>
                                                <div className="font-mono text-[11px] text-blue-300">
                                                    Count: {data.count}
                                                </div>
                                            </div>
                                        )}
                                    />
                                </div>
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {topCategoriesChartData.map((item) => (
                                        <span
                                            key={item.code}
                                            className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-800 border border-gray-700 text-gray-300"
                                        >
                                            {item.initials} = {item.fullCategory}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Siblings in Same Category */}
                        <div className="rounded-md border border-gray-700 bg-gray-900/70 p-2.5 flex flex-col gap-1.5 shrink-0">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-gray-200">
                                    Category Siblings
                                </span>
                                <span className="text-[11px] font-mono text-gray-400">
                                    {siblings.length}
                                </span>
                            </div>
                            {siblings.length === 0 ? (
                                <div className="text-xs text-gray-400 py-2">
                                    No other items in this category.
                                </div>
                            ) : (
                                <div className="max-h-[160px] overflow-y-auto flex flex-col gap-1 pr-1">
                                    {siblings.slice(0, 30).map((sib) => (
                                        <button
                                            key={`${sib.modelId}-${sib.localId}`}
                                            type="button"
                                            disabled={isLoading}
                                            onClick={() => handleSelectObject(sib)}
                                            className="w-full text-left px-2 py-1.5 rounded border border-gray-800 bg-black/50 hover:bg-gray-800 hover:border-gray-600 transition-colors flex items-center justify-between gap-2 text-xs cursor-pointer"
                                        >
                                            <span className="truncate text-gray-200">
                                                {sib.name}
                                            </span>
                                            <span className="text-[10px] font-mono text-gray-400 shrink-0">
                                                #{sib.localId}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </SmartSidebar>
    )
}