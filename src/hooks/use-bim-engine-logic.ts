import { 
    useRef, 
    useMemo, 
    useState,
    useCallback, 
    useLayoutEffect, 
} from "react"
import { 
    flyToObject,
    loadFragFile, 
    clearFragments, 
    setIsolateObject,
    setGridsVisible,
    setBatchVisibility,
    setObjectHighlight,
    setObjectVisibility,
    showAllModelObjects,
    toggleCameraProjection,
    createSectionPlaneAtObject,
    clearSectionPlanes,
    downloadFragments, 
    loadSampleFragModel,
    extractModelObjects,
    getObjectDimensions,
    clearSelectionHighlight,
    ObjectBoundsSummary,
} from "@/lib/that-open/helpers/fragment-helpers"
import { BimObjectItem } from "@/lib/types"
import ENGINE from "@/lib/that-open/instance"
import { loadIfcFile } from "@/lib/that-open/helpers/ifc-helpers"
import { resetCamera } from "@/lib/that-open/helpers/camera-helpers"

export default function useBimEngineLogic({
    onLoadEndCallback,
    onLoadStartCallback,
    onSelectObjectCallback,
    onModelLoadedCallback,
}:{
    onLoadEndCallback?: (...args: any)=>any
    onLoadStartCallback?: (...args: any)=>any
    onSelectObjectCallback?: (item: BimObjectItem | null)=>any
    onModelLoadedCallback?: (...args: any)=>any
}={}) {

    const initialized = useRef(false)
    const [engine, setEngine] = useState<any>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const [isLoading, setIsLoading] = useState(false)
    const [isExtractingObjects, setIsExtractingObjects] = useState(false)
    const [modelObjects, setModelObjects] = useState<BimObjectItem[]>([])
    const [selectedObject, setSelectedObject] = useState<BimObjectItem | null>(null)
    const [selectedDimensions, setSelectedDimensions] = useState<ObjectBoundsSummary | null>(null)
    const [isHighlighted, setIsHighlighted] = useState(true)
    const [isIsolated, setIsIsolated] = useState(false)
    const [hiddenObjectKeys, setHiddenObjectKeys] = useState<string[]>([])
    const [hiddenCategories, setHiddenCategories] = useState<string[]>([])
    const [cameraProjection, setCameraProjection] = useState<string>("Perspective")
    const [showGrid, setShowGrid] = useState(true)
    const [sectionPlaneCount, setSectionPlaneCount] = useState(0)

    const runWithLoading = useCallback(async <T,>(action: () => Promise<T> | T): Promise<T | undefined> => {
        setIsLoading(true)
        try {
            return await action()
        } finally {
            setIsLoading(false)
        }
    }, [])

    const onLoadStart = () => {
        setIsLoading?.(true)
        onLoadStartCallback?.()
    }

    const onLoadEnd = () => {
        setIsLoading?.(false)
        onLoadEndCallback?.()
    }

    const onSuccessfulLoad = useCallback(async () => {
        setIsExtractingObjects(true)
        try {
            const objects = await extractModelObjects()
            setModelObjects(objects)
            setSelectedObject(null)
            setSelectedDimensions(null)
            setIsHighlighted(true)
            setIsIsolated(false)
            setHiddenObjectKeys([])
            setHiddenCategories([])
            setSectionPlaneCount(0)
            onModelLoadedCallback?.()
        } finally {
            setIsExtractingObjects(false)
        }
    }, [onModelLoadedCallback])

    const onClearCallback = useCallback(() => {
        setModelObjects([])
        setSelectedObject(null)
        setSelectedDimensions(null)
        setIsHighlighted(true)
        setIsIsolated(false)
        setHiddenObjectKeys([])
        setHiddenCategories([])
        setSectionPlaneCount(0)
    }, [])
    
    const initializeWorld = useCallback(async()=>{
        if (initialized.current) return
        initialized.current = true
        if (!containerRef.current) return
        const worldEngine = await ENGINE.generateEngine(containerRef.current)
        setEngine(worldEngine)
    },[])

    const hasModel = useMemo(()=>{
        return (engine?.fragments?.list?.size ?? 0) > 0 || modelObjects.length > 0 || isExtractingObjects
    },[engine?.fragments?.list?.size, modelObjects.length, isExtractingObjects])

    const categoryCounts = useMemo(() => {
        const counts: Record<string, number> = {}
        for (const obj of modelObjects) {
            counts[obj.category] = (counts[obj.category] ?? 0) + 1
        }
        return counts
    }, [modelObjects])
    
    useLayoutEffect(() => { 
        initializeWorld?.() 
    }, [initializeWorld])

    const handleSelectObject = useCallback(async (item: BimObjectItem) => {
        setSelectedObject(item)
        onSelectObjectCallback?.(item)

        await runWithLoading(async () => {
            const dims = await getObjectDimensions(item.modelId, item.localId)
            setSelectedDimensions(dims)

            if (isIsolated) {
                await setIsolateObject({ modelId: item.modelId, localId: item.localId }, modelObjects)
            } else {
                const key = `${item.modelId}:${item.localId}`
                if (hiddenObjectKeys.includes(key)) {
                    await setObjectVisibility(item.modelId, item.localId, true)
                    setHiddenObjectKeys((prev) => prev.filter((k) => k !== key))
                }
            }

            await flyToObject(item.modelId, item.localId, isHighlighted)
        })
    }, [onSelectObjectCallback, isIsolated, modelObjects, hiddenObjectKeys, isHighlighted, runWithLoading])

    const handleToggleHighlight = useCallback(async () => {
        if (!selectedObject) return
        await runWithLoading(async () => {
            const nextHighlighted = !isHighlighted
            setIsHighlighted(nextHighlighted)
            await setObjectHighlight(selectedObject.modelId, selectedObject.localId, nextHighlighted)
        })
    }, [selectedObject, isHighlighted, runWithLoading])

    const handleToggleIsolateSelected = useCallback(async () => {
        if (!selectedObject) return
        await runWithLoading(async () => {
            const nextIsolated = !isIsolated
            setIsIsolated(nextIsolated)
            await setIsolateObject(
                nextIsolated ? { modelId: selectedObject.modelId, localId: selectedObject.localId } : null,
                modelObjects
            )
            if (!nextIsolated) {
                setHiddenObjectKeys([])
                setHiddenCategories([])
            }
            await flyToObject(selectedObject.modelId, selectedObject.localId, isHighlighted)
        })
    }, [selectedObject, isIsolated, modelObjects, isHighlighted, runWithLoading])

    const handleToggleHideSelected = useCallback(async () => {
        if (!selectedObject) return
        await runWithLoading(async () => {
            const key = `${selectedObject.modelId}:${selectedObject.localId}`
            const currentlyHidden = hiddenObjectKeys.includes(key)
            const nextVisible = currentlyHidden

            await setObjectVisibility(selectedObject.modelId, selectedObject.localId, nextVisible)
            setHiddenObjectKeys((prev) =>
                currentlyHidden ? prev.filter((k) => k !== key) : [...prev, key]
            )
        })
    }, [selectedObject, hiddenObjectKeys, runWithLoading])

    const handleToggleCategoryVisibility = useCallback(async (category: string) => {
        if (!category || category === "ALL") return
        await runWithLoading(async () => {
            const isCurrentlyHidden = hiddenCategories.includes(category)
            const nextVisible = isCurrentlyHidden
            const matchingItems = modelObjects.filter((obj) => obj.category === category)

            await setBatchVisibility(matchingItems, nextVisible)
            setHiddenCategories((prev) =>
                isCurrentlyHidden ? prev.filter((c) => c !== category) : [...prev, category]
            )
        })
    }, [hiddenCategories, modelObjects, runWithLoading])

    const handleShowAllObjects = useCallback(async () => {
        await runWithLoading(async () => {
            await showAllModelObjects()
            setIsIsolated(false)
            setHiddenObjectKeys([])
            setHiddenCategories([])
        })
    }, [runWithLoading])

    const handleToggleProjection = useCallback(() => {
        const nextProj = toggleCameraProjection()
        setCameraProjection(nextProj)
    }, [])

    const handleToggleGrid = useCallback(() => {
        setShowGrid((prev) => {
            const next = !prev
            setGridsVisible(next)
            return next
        })
    }, [])

    const handleAddSectionPlane = useCallback(async () => {
        if (!selectedObject) return
        await runWithLoading(async () => {
            const count = await createSectionPlaneAtObject(selectedObject.modelId, selectedObject.localId)
            setSectionPlaneCount(count)
        })
    }, [selectedObject, runWithLoading])

    const handleClearSectionPlanes = useCallback(() => {
        const count = clearSectionPlanes()
        setSectionPlaneCount(count)
    }, [])

    const handleResetView = useCallback(async () => {
        await runWithLoading(async () => {
            await clearSelectionHighlight()
            setSelectedObject(null)
            setSelectedDimensions(null)
            onSelectObjectCallback?.(null)
            await resetCamera()
        })
    }, [onSelectObjectCallback, runWithLoading])

    const handleLoadIfcFile = async ()=> await loadIfcFile?.({ onLoadStart, onLoadEnd, onClearCallback, onSuccessfulLoad })
    
    const handleLoadFragFile = async ()=> await loadFragFile?.({ onLoadStart, onLoadEnd, onClearCallback, onSuccessfulLoad })

    const handleLoadSampleFragFile = async ()=> await loadSampleFragModel?.({ onLoadStart, onLoadEnd, onClearCallback, onSuccessfulLoad })

    const handleClearFragments = async ()=> {
        await clearFragments?.({ onLoadStart, onLoadEnd, onClearCallback })
    }

    const handleDownloadFragFile = ()=> runWithLoading(() => downloadFragments?.())

    return {
        hasModel,
        containerRef,
        modelObjects,
        categoryCounts,
        selectedObject,
        selectedDimensions,
        setSelectedObject,
        isHighlighted,
        isIsolated,
        hiddenObjectKeys,
        hiddenCategories,
        cameraProjection,
        showGrid,
        sectionPlaneCount,
        handleSelectObject,
        handleToggleHighlight,
        handleToggleIsolateSelected,
        handleToggleHideSelected,
        handleToggleCategoryVisibility,
        handleShowAllObjects,
        handleToggleProjection,
        handleToggleGrid,
        handleAddSectionPlane,
        handleClearSectionPlanes,
        handleResetView,
        handleLoadIfcFile,
        handleLoadFragFile,
        handleClearFragments,
        handleDownloadFragFile,
        isLoading, setIsLoading,
        isExtractingObjects,
        handleLoadSampleFragFile,
    }
}