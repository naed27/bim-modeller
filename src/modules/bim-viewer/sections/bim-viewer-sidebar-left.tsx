import { cn } from "@/lib/utils";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { BimViewerContext } from "../bim-viewer";
import SmartSidebar from "@/layouts/smart-sidebar/smart-sidebar";
import SmartButton from "@/components/ui/smart-button";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { Input } from "@/components/ui/input";
import { SpatialNode } from "@/lib/types";

const PAGE_SIZE = 25;

export default function BimViewerSidebarLeft() {
  const {
    isLoading,
    isExtractingObjects,
    modelObjects,
    spatialTree,
    categoryCounts,
    selectedObject,
    sidebarLeftLogic,
    hiddenObjectKeys,
    hiddenCategories,
    handleSelectObject,
    handleToggleCategoryVisibility,
    viewpoints,
    handleApplyViewpoint,
    handleDeleteViewpoint,
  } = useContext(BimViewerContext);

  const [tab, setTab] = useState<"list" | "tree" | "views">("list");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const listContainerRef = useRef<HTMLDivElement | null>(null);

  const categories = useMemo(() => {
    const unique = new Set<string>();
    modelObjects?.forEach((obj) => {
      if (obj?.category) unique.add(obj.category);
    });
    return ["ALL", ...Array.from(unique).sort()];
  }, [modelObjects]);

  const filteredObjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return (modelObjects ?? []).filter((obj) => {
      const matchesCategory =
        selectedCategory === "ALL" || obj.category === selectedCategory;
      const matchesQuery =
        !query ||
        obj.name.toLowerCase().includes(query) ||
        obj.category.toLowerCase().includes(query) ||
        String(obj.localId).includes(query);
      return matchesCategory && matchesQuery;
    });
  }, [modelObjects, searchQuery, selectedCategory]);

  const totalPages = Math.max(1, Math.ceil(filteredObjects.length / PAGE_SIZE));

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedCategory, modelObjects]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  useEffect(() => {
    if (listContainerRef.current) {
      listContainerRef.current.scrollTop = 0;
    }
  }, [currentPage, searchQuery, selectedCategory, tab]);

  const paginatedObjects = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredObjects.slice(start, start + PAGE_SIZE);
  }, [filteredObjects, currentPage]);

  const isActiveCategoryHidden =
    selectedCategory !== "ALL" && hiddenCategories?.includes(selectedCategory);

  const showListLoading =
    isExtractingObjects || (isLoading && (modelObjects?.length ?? 0) === 0);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  const renderTreeNode = (node: SpatialNode, depth = 0) => {
    const isExpanded = expandedIds[node.id] ?? depth < 3;
    const hasChildren = node.children.length > 0;

    if (node.kind === "ELEMENT" && node.objectItem) {
      const item = node.objectItem;
      const isSelected =
        selectedObject?.localId === item.localId &&
        selectedObject?.modelId === item.modelId;
      return (
        <button
          key={node.id}
          type="button"
          style={{ paddingLeft: `${depth * 10 + 8}px` }}
          onClick={() => handleSelectObject(item)}
          className={cn(
            "w-full text-left pr-2 py-1 rounded text-xs truncate cursor-pointer transition-colors",
            isSelected
              ? "bg-blue-900/70 text-white border border-blue-400"
              : "text-gray-300 hover:bg-gray-800/80"
          )}
        >
          {node.label}
        </button>
      );
    }

    return (
      <div key={node.id} className="flex flex-col gap-0.5">
        <div
          style={{ paddingLeft: `${depth * 10 + 4}px` }}
          className="flex items-center justify-between gap-1 pr-1 py-1 rounded hover:bg-gray-800/60 text-xs"
        >
          <button
            type="button"
            onClick={() => hasChildren && toggleExpand(node.id)}
            className="flex items-center gap-1 text-left truncate flex-1 text-gray-200 cursor-pointer"
          >
            <span className="font-mono text-[10px] text-gray-400 w-3">
              {hasChildren ? (isExpanded ? "▾" : "▸") : "•"}
            </span>
            <span className="truncate font-medium">{node.label}</span>
          </button>
          {node.kind === "CATEGORY" && node.category && (
            <button
              type="button"
              onClick={() => handleToggleCategoryVisibility(node.category!)}
              className="text-[10px] px-1.5 py-0.5 rounded border border-gray-700 bg-gray-900 text-gray-300 hover:bg-gray-700 cursor-pointer"
            >
              {hiddenCategories?.includes(node.category) ? "Show" : "Hide"}
            </button>
          )}
        </div>
        {hasChildren && isExpanded && (
          <div className="flex flex-col gap-0.5">
            {node.children.map((child) => renderTreeNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <SmartSidebar
      {...sidebarLeftLogic}
      className="self-start h-full max-h-[calc(100svh-5.5rem)]"
    >
      <div className="flex flex-col flex-1 min-h-0 h-full gap-2">
        <div className="flex items-center justify-between border-b border-gray-600 pb-2 shrink-0">
          <h3 className="font-semibold text-sm text-gray-100">Model Explorer</h3>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-800 border border-gray-600 text-gray-300">
            {filteredObjects.length} / {modelObjects?.length ?? 0}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1 shrink-0">
          {(
            [
              ["list", "List"],
              ["tree", "Spatial"],
              ["views", `Views (${viewpoints.length})`],
            ] as const
          ).map(([key, title]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`py-1 px-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                tab === key
                  ? "bg-blue-700/80 border-blue-400 text-white"
                  : "bg-gray-900 border-gray-700 text-gray-300 hover:bg-gray-800"
              }`}
            >
              {title}
            </button>
          ))}
        </div>

        {tab === "list" && (
          <>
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
                    selectedObject?.modelId === obj.modelId;
                  const isHidden =
                    hiddenObjectKeys?.includes(`${obj.modelId}:${obj.localId}`) ||
                    hiddenCategories?.includes(obj.category);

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
                  );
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
          </>
        )}

        {tab === "tree" && (
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 pr-1">
            {spatialTree.length === 0 ? (
              <div className="text-center text-gray-400 text-xs py-8">
                No spatial hierarchy available.
              </div>
            ) : (
              spatialTree.map((root) => renderTreeNode(root, 0))
            )}
          </div>
        )}

        {tab === "views" && (
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1.5 pr-1 text-xs">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Saved Viewpoints ({viewpoints.length})
            </span>
            {viewpoints.length === 0 ? (
              <p className="text-gray-500 text-[11px]">No viewpoints saved yet.</p>
            ) : (
              viewpoints.map((vp) => (
                <div
                  key={vp.id}
                  className="flex items-center justify-between gap-2 rounded border border-gray-700 bg-gray-900/70 px-2 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => handleApplyViewpoint(vp)}
                    className="text-left flex-1 truncate text-gray-200 hover:text-blue-300 cursor-pointer"
                  >
                    {vp.name}{" "}
                    <span className="text-[10px] text-gray-400">({vp.projection})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteViewpoint(vp.id)}
                    className="text-[10px] text-red-300 hover:text-red-200 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </SmartSidebar>
  );
}