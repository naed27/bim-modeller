import { cn } from "@/lib/utils"
import { createContext, ReactNode } from "react"
import SmartButton from "@/components/ui/smart-button"
import useSmartSidebarLogic from "./use-smart-sidebar-logic"

export const SmartSidebarContext = createContext({} as ReturnType<typeof useSmartSidebarLogic>)

export default function SmartSidebar(
    props: { children?: ReactNode } & ReturnType<typeof useSmartSidebarLogic>
) {
    const {
        showMenu,
        children,
        className,
        toggleMenu,
    } = props

    if (!showMenu) return null

    return (
        <SmartSidebarContext.Provider value={props}>
            <div
                className={cn(
                    `
                    relative
                    p-2
                    text-sm
                    w-full
                    rounded-md
                    rounded-tr-none
                    h-full max-h-full max-w-[340px]
                    flex flex-col gap-2
                    overflow-hidden
                    border
                    border-gray-500
                    bg-black/85 text-white
                    pointer-events-auto
                    `,
                    className
                )}
            >
                <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
                    {children}
                </div>
                <SmartButton onClick={toggleMenu} className="w-full shrink-0" label="Hide"/>
            </div>
        </SmartSidebarContext.Provider>
    )
}