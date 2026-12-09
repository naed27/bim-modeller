import { useContext } from "react";
import { BimViewerContext } from "../bim-viewer";
import SmartButton from "@/components/ui/smart-button";
import SmartModal from "@/components/smart-modal/smart-modal";

export default function BimControlPanelBottom() {

    const {
        hasModel,
        sidebarLeftLogic,
        sidebarRightLogic,
        loadFileModalLogic,

        handleLoadIfcFile,
        handleLoadFragFile,
        handleClearFragments,
        handleDownloadFragFile,
        handleLoadSampleFragFile,
    } = useContext(BimViewerContext)

    return (
        <div className="flex flex-nowrap gap-2 justify-between w-full mt-auto">
            <div className="flex flex-wrap gap-2 justify-center">
                <SmartButton 
                    hide={!hasModel} 
                    label="Model Objects" 
                    onClick={() => sidebarLeftLogic?.toggleMenu?.()}
                />
            </div>
            
            <div className="flex flex-wrap gap-2 justify-center">
                <SmartButton hide={hasModel} label="Upload File" onClick={loadFileModalLogic?.openModal}/>
                <SmartButton hide={!hasModel} label="Upload New File" onClick={loadFileModalLogic?.openModal}/>
                <SmartButton hide={hasModel} label="View Demo File" onClick={handleLoadSampleFragFile}/>
                <SmartButton hide={!hasModel} label="Download Fragments" onClick={handleDownloadFragFile}/>
                <SmartButton hide={!hasModel} label="Clear Canvas" onClick={handleClearFragments}/>
            </div>

            <div className="flex flex-wrap gap-2 justify-center">
                <SmartButton 
                    hide={!hasModel} 
                    label="Object Inspector" 
                    onClick={() => sidebarRightLogic?.toggleMenu?.()}
                />
            </div>

            <SmartModal {...loadFileModalLogic}>
                <div className="flex gap-2 flex-wrap">
                    <SmartButton label="Upload .FRAG File" onClick={handleLoadFragFile}/>
                    <SmartButton label="Upload .IFC File" onClick={handleLoadIfcFile}/>
                </div>
            </SmartModal>
        </div>
    )
}