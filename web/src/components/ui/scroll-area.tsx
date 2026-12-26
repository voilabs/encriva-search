import type { ReactNode, Ref } from "react";
import { ScrollArea as Primitive } from "@base-ui/react/scroll-area";
import { cn } from "@/lib/utils";

/**
 * shadcn's scroll area: the content scrolls natively, the bar is our own slim thumb over it, shown while the
 * pointer is on the area or it scrolls, so it takes no width. `className` sizes the box (a height or max-height,
 * or flex-1 with min-h-0); `viewportClassName` is for the padding and layout of what scrolls.
 */
export function ScrollArea({
    className,
    viewportClassName,
    viewportRef,
    barClassName,
    viewportProps,
    tabIndex,
    children,
    ...props
}: Primitive.Root.Props & {
    viewportClassName?: string;
    viewportProps?: Record<`data-${string}`, string>;
    viewportRef?: Ref<HTMLDivElement>;
    barClassName?: string;
    children?: ReactNode;
}) {
    return (
        <Primitive.Root
            data-slot="scroll-area"
            className={cn("group/scroll relative flex min-h-0 flex-col", className)}
            {...props}
        >
            <Primitive.Viewport
                ref={viewportRef}
                {...viewportProps}
                {...(tabIndex === undefined ? {} : { tabIndex })}
                className={cn(
                    "min-h-0 flex-auto !overflow-x-hidden overscroll-contain rounded-[inherit] outline-none",
                    tabIndex !== -1 &&
                        "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand",
                    viewportClassName,
                )}
            >
                {children}
            </Primitive.Viewport>
            <Primitive.Scrollbar
                orientation="vertical"
                className={cn(
                    "z-30 my-2 flex w-2.5 touch-none select-none justify-center px-[3px] opacity-0 transition-opacity duration-200 data-hovering:opacity-100 data-scrolling:opacity-100 data-scrolling:duration-75",
                    barClassName,
                )}
            >
                <Primitive.Thumb className="w-full rounded-full bg-foreground/20 transition-colors hover:bg-foreground/40 active:bg-foreground/50" />
            </Primitive.Scrollbar>
        </Primitive.Root>
    );
}
