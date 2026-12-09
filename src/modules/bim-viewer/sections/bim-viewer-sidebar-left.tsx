import { cn } from "@/lib/utils"
import { useContext, useEffect, useMemo, useRef, useState } from "react"
import { BimViewerContext } from "../bim-viewer"
import SmartSidebar from "@/layouts/smart-sidebar/smart-sidebar"
import SmartButton from "@/components/ui/smart-button"
import LoadingSpinner from "@/components/ui/loading-spinner"
import { Input } from "@/components/ui/input"

const PAGE_SIZE = 25

export default function BimViewerSidebarLeft() {

    const {
        isLoading,
        isExtractingObjects,
        modelObjects,
        categoryCounts,
        selectedObject,
        sidebarLeftLogic,
        hiddenObjectKeys,
        hiddenCategories,
        handleSelectObject,
        handleToggleCategoryVisibility,
    } = useContext(BimViewerContext)

    const [searchQuery, setSearchQuery] = useState("")
    const [selectedCategory, setSelectedCategory] = useState<string>("ALL")
    const [currentPage, setCurrentPage] = useState(1)
    const listContainerRef = useRef<HTMLDivElement | null>(null)

    const categories = useMemo(() => {
        const unique = new Set<string>()
        modelObjects?.forEach((obj) => {
            if (obj?.category) unique.add(obj.category)
        })
        return ["ALL", ...Array.from(unique).sort()]
    }, [modelObjects])

    const filteredObjects = useMemo(() => {
        const query = searchQuery.trim().toLowerCase()
        return (modelObjects ?? []).filter((obj) => {
            const matchesCategory =
                selectedCategory === "ALL" || obj.category === selectedCategory
            const matchesQuery =
                !query ||
                obj.name.toLowerCase().includes(query) ||
                obj.category.toLowerCase().includes(query) ||
                String(obj.localId).includes(query)
            return matchesCategory && matchesQuery
        })
    }, [modelObjects, searchQuery, selectedCategory])

    const totalPages = Math.max(1, Math.ceil(filteredObjects.length / PAGE_SIZE))

    useEffect(() => {
        setCurrentPage(1)
    }, [searchQuery, selectedCategory, modelObjects])

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages)
        }
    }, [currentPage, totalPages])

    useEffect(() => {
        if (listContainerRef.current) {
            listContainerRef.current.scrollTop = 0
        }
    }, [currentPage, searchQuery, selectedCategory])

    const paginatedObjects = useMemo(() => {
        const start = (currentPage - 1) * PAGE_SIZE
        return filteredObjects.slice(start, start + PAGE_SIZE)
    }, [filteredObjects, currentPage])

    const isActiveCategoryHidden =
        selectedCategory !== "ALL" && hiddenCategories?.includes(selectedCategory)

    const showListLoading = isExtractingObjects || (isLoading && (modelObjects?.length ?? 0) === 0)

    return (
        <SmartSidebar {...sidebarLeftLogic} className="self-start h-full max-h-[calc(100svh-5.5rem)]">
            <div className="flex flex-col flex-1 min-h-0 h-full gap-2">
                <div className="flex items-center justify-between border-b border-gray-600 pb-2 shrink-0">
                    <h3 className="font-semibold text-sm text-gray-100">
                        Model Objects
                    </h3>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-800 border border-gray-600 text-gray-300">
                        {filteredObjects.length} / {modelObjects?.length ?? 0}
                    </span>
                </div>

                <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, category, or ID..."
                    className="h-8 text-xs bg-gray-900 border-gray-600 text-gray-100 placeholder:text-gray-400 shrink-0"
                />

                {categories.length > 2 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                        <select
                            value={selectedCategory}
                            onChange={(e) => setSelectedCategory(e.target.value)}
                            className="flex-1 min-w-0 h-8 rounded-md border border-gray-600 bg-gray-900 px-2 text-xs text-gray-200 focus:outline-none"
                        >
                            {categories.map((cat) => (
                                <option key={cat} value={cat}>
                                    {cat === "ALL"
                                        ? `All (${modelObjects?.length ?? 0})`
                                        : `${cat} (${categoryCounts?.[cat] ?? 0})`}
                                </option>
                            ))}
                        </select>
                        {selectedCategory !== "ALL" && (
                            <SmartButton
                                disabled={isLoading}
                                className="shrink-0"
                                label={isActiveCategoryHidden ? "Show Cat" : "Hide Cat"}
                                onClick={() => handleToggleCategoryVisibility(selectedCategory)}
                            />
                        )}
                    </div>
                )}

                <div
                    ref={listContainerRef}
                    className="flex-1 min-h-0 h-full overflow-y-auto flex flex-col gap-1 pr-1"
                >
                    {showListLoading ? (
                        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-gray-300 text-xs py-10">
                            <LoadingSpinner className="h-7 w-7" />
                            <span>Scraping model objects...</span>
                        </div>
                    ) : paginatedObjects.length === 0 ? (
                        <div className="text-center text-gray-400 text-xs py-8">
                            No matching objects found.
                        </div>
                    ) : (
                        paginatedObjects.map((obj) => {
                            const isSelected =
                                selectedObject?.localId === obj.localId &&
                                selectedObject?.modelId === obj.modelId
                            const isHidden =
                                hiddenObjectKeys?.includes(`${obj.modelId}:${obj.localId}`) ||
                                hiddenCategories?.includes(obj.category)

                            return (
                                <button
                                    key={`${obj.modelId}-${obj.localId}`}
                                    type="button"
                                    onClick={() => handleSelectObject(obj)}
                                    className={cn(
                                        "w-full text-left px-2.5 py-1.5 rounded border transition-colors flex flex-col gap-0.5 cursor-pointer shrink-0",
                                        isSelected
                                            ? "bg-blue-900/60 border-blue-400 text-white"
                                            : "bg-gray-900/70 border-gray-700 hover:bg-gray-800 hover:border-gray-500 text-gray-200",
                                        isHidden && "opacity-50"
                                    )}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium text-xs truncate">
                                            {obj.name}
                                        </span>
                                        <span className="text-[10px] font-mono text-gray-400 shrink-0">
                                            #{obj.localId}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[11px] text-blue-300/80 truncate">
                                            {obj.category}
                                        </span>
                                        {isHidden && (
                                            <span className="text-[10px] text-amber-300 shrink-0">
                                                Hidden
                                            </span>
                                        )}
                                    </div>
                                </button>
                            )
                        })
                    )}
                </div>

                {!showListLoading && filteredObjects.length > 0 && (
                    <div className="flex items-center justify-between gap-2 border-t border-gray-700 pt-2 shrink-0">
                        <SmartButton
                            label="Prev"
                            disabled={currentPage <= 1}
                            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        />
                        <span className="text-[11px] font-mono text-gray-300">
                            Page {currentPage} of {totalPages}
                        </span>
                        <SmartButton
                            label="Next"
                            disabled={currentPage >= totalPages}
                            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        />
                    </div>
                )}
            </div>
        </SmartSidebar>
    )
}