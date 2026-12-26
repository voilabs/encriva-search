// Sheets at the bottom edge of a phone, on Vaul: `Drawer` for a menu over the page (dragged down it closes) and
// `SnapSheet` for a panel that stays (the map's), which keeps whatever height it is dragged to.
import {
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent,
    type PointerEvent,
    type ReactNode,
} from "react";
import { Drawer as Vaul } from "vaul";
import { T } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const BAR = "block h-[5px] w-9 rounded-full bg-foreground/20";

export function Drawer({
    open,
    onClose,
    label,
    className,
    children,
}: {
    open: boolean;
    onClose: () => void;
    label: string;
    className?: string;
    children: ReactNode;
}) {
    return (
        <Vaul.Root
            open={open}
            onOpenChange={(o) => {
                if (!o) onClose();
            }}
        >
            <Vaul.Portal>
                <Vaul.Overlay className="fixed inset-0 z-[94] bg-black/40" />
                <Vaul.Content
                    aria-describedby={undefined}
                    className="fixed inset-x-0 bottom-0 z-[95] flex max-h-[92dvh] flex-col rounded-t-[28px] bg-popover text-popover-foreground outline-none"
                >
                    <Vaul.Title className="sr-only">{label}</Vaul.Title>
                    <span aria-hidden className="flex h-6 shrink-0 items-center justify-center">
                        <span className={BAR} />
                    </span>
                    <div
                        className={cn(
                            "min-h-0 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))]",
                            className,
                        )}
                    >
                        {children}
                    </div>
                </Vaul.Content>
            </Vaul.Portal>
        </Vaul.Root>
    );
}

/** A height of the sheet: one of its three stops, or the pixels the reader left it at. */
export type Snap = "peek" | "half" | "full" | number;
const MAGNET = 32,
    FLICK = 0.6; // px around a stop that pull to it; px per ms that send it on to the next stop

const safeBottom = () => {
    const el = document.createElement("i");
    el.style.cssText = "position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom)";
    document.body.append(el);
    const n = parseFloat(getComputedStyle(el).paddingBottom) || 0;
    el.remove();
    return n;
};

/**
 * A panel that never closes. Vaul moves it under the finger; where it stays is decided here: at the height it is let
 * go, at a stop when close to one, at the next stop after a flick. `head` is what the lowest stop still shows.
 * `bare`: only the head, as a floating card. What scrolls inside carries `data-sheet-scroll`: it scrolls at every
 * height, and pulling it down from its top moves the sheet. `--sheet-hidden` is the part below the screen, to pad it by.
 */
export function SnapSheet({
    snap,
    onSnap,
    onHeight,
    bare,
    label,
    head,
    children,
}: {
    snap: Snap;
    onSnap: (s: Snap) => void;
    onHeight: (px: number) => void;
    bare: boolean;
    label: string;
    head: ReactNode;
    children: ReactNode;
}) {
    const [vh, setVh] = useState(() => innerHeight),
        [headH, setHeadH] = useState(76),
        [turn, setTurn] = useState(0);
    const top = useRef<HTMLDivElement>(null),
        box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const f = () => setVh(innerHeight);
        addEventListener("resize", f);
        return () => removeEventListener("resize", f);
    }, []);
    useLayoutEffect(() => {
        const f = () => top.current && setHeadH(top.current.offsetHeight),
            ro = new ResizeObserver(f);
        f();
        ro.observe(top.current!);
        return () => ro.disconnect();
    }, []);
    const safe = useMemo(safeBottom, [vh]);
    const peek = Math.round(headH + (bare ? Math.max(12, safe) : safe)),
        half = Math.round(vh * 0.5),
        full = Math.round(vh * 0.92);
    const h = bare
        ? peek
        : snap === "peek"
          ? peek
          : snap === "half"
            ? half
            : snap === "full"
              ? full
              : Math.max(peek, Math.min(full, Math.round(snap)));
    // A fresh list after each release, so that Vaul moves the sheet to its place even when the height is the same.
    const points = useMemo(
        () => (bare ? [peek] : [...new Set([peek, h, full])]).map((n) => `${n}px`),
        [peek, h, full, bare, turn],
    );
    useEffect(() => {
        onHeight(h);
    }, [h]); // eslint-disable-line react-hooks/exhaustive-deps

    const drag = useRef<{ y: number; trail: { y: number; t: number }[] } | null>(null);
    const down = (e: PointerEvent) => {
        drag.current = { y: e.clientY, trail: [] };
    };
    const move = (e: PointerEvent) => {
        const d = drag.current;
        if (d) {
            d.trail.push({ y: e.clientY, t: e.timeStamp });
            if (d.trail.length > 5) d.trail.shift();
        }
    };
    const up = () => {
        const d = drag.current,
            el = box.current;
        drag.current = null;
        if (!d || !el || bare) return;
        const now = vh - new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
        if (Math.abs(now - h) < 3) return; // a tap, or a scroll of the list
        const a = d.trail[0],
            b = d.trail[d.trail.length - 1],
            v = a && b && b.t > a.t ? (a.y - b.y) / (b.t - a.t) : 0;
        const stops = [
            ["peek", peek],
            ["half", half],
            ["full", full],
        ] as const;
        const to =
            v > FLICK
                ? (stops.find(([, n]) => n > now) ?? stops[2])
                : v < -FLICK
                  ? (stops.findLast(([, n]) => n < now) ?? stops[0])
                  : stops.find(([, n]) => Math.abs(n - now) < MAGNET);
        setTurn((n) => n + 1);
        onSnap(to ? to[0] : now);
    };

    // The list: a pull down from its top is the sheet's, everything else scrolls it.
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        let at: { x: number; y: number; list: HTMLElement } | null = null;
        const start = (e: TouchEvent) => {
            const list = (e.target as Element).closest<HTMLElement>("[data-sheet-scroll]");
            at =
                list && e.touches.length === 1
                    ? { x: e.touches[0].clientX, y: e.touches[0].clientY, list }
                    : null;
        };
        const go = (e: TouchEvent) => {
            if (!at) return;
            const dx = e.touches[0].clientX - at.x,
                dy = e.touches[0].clientY - at.y;
            if (!at.list.hasAttribute("data-vaul-no-drag")) {
                if (e.cancelable) e.preventDefault();
                return;
            } // the sheet has it
            if (dy > 0 && dy > Math.abs(dx) && at.list.scrollTop <= 0 && e.cancelable) {
                e.preventDefault();
                at.list.removeAttribute("data-vaul-no-drag");
            } else if (Math.abs(dy) + Math.abs(dx) > 4) at = null;
        };
        const end = () => {
            at = null;
            el.querySelectorAll("[data-sheet-scroll]").forEach((x) =>
                x.setAttribute("data-vaul-no-drag", ""),
            );
        };
        end();
        el.addEventListener("touchstart", start, { passive: true });
        el.addEventListener("touchmove", go, { passive: false });
        el.addEventListener("touchend", end);
        el.addEventListener("touchcancel", end);
        return () => {
            el.removeEventListener("touchstart", start);
            el.removeEventListener("touchmove", go);
            el.removeEventListener("touchend", end);
            el.removeEventListener("touchcancel", end);
        };
    }, []);

    // The handle: a press goes between half and full, the arrow keys step through the stops.
    const pressed = useRef(0);
    const key = (e: KeyboardEvent) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        onSnap(e.key === "ArrowUp" ? (h < half ? "half" : "full") : h > half ? "half" : "peek");
    };
    return (
        // setActiveSnapPoint is ours alone: Vaul would step one stop at a time from where the drag began.
        <Vaul.Root
            open
            modal={false}
            dismissible={false}
            noBodyStyles
            repositionInputs={false}
            snapPoints={points}
            fadeFromIndex={0}
            activeSnapPoint={`${h}px`}
            setActiveSnapPoint={() => {}}
        >
            <Vaul.Content
                ref={box}
                data-panel
                role="region"
                aria-label={label}
                aria-describedby={undefined}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                style={{ height: vh, ["--sheet-hidden" as string]: `${vh - h}px` }}
                className={cn("fixed inset-x-0 bottom-0 z-10 outline-none", bare && "pointer-events-none")}
            >
                <Vaul.Title className="sr-only">{label}</Vaul.Title>
                <div
                    className={cn(
                        "flex min-w-0 flex-col overflow-hidden bg-card shadow-lg",
                        bare
                            ? "pointer-events-auto mx-3 rounded-[28px] border"
                            : "h-full rounded-t-[28px] border-t px-4",
                    )}
                >
                    <div ref={top} className="shrink-0">
                        {!bare && (
                            <button
                                type="button"
                                aria-label={T("Panel yüksekliği")}
                                aria-expanded={h > half}
                                onKeyDown={key}
                                onPointerDown={(e) => {
                                    pressed.current = e.clientY;
                                }}
                                onClick={(e) => {
                                    if (e.detail && Math.abs(e.clientY - pressed.current) > 6) return;
                                    onSnap(h >= half && h < full ? "full" : "half");
                                }}
                                className="-mx-4 flex h-5 w-[calc(100%+2rem)] items-end justify-center pb-1 outline-none focus-visible:[&>span]:bg-brand"
                            >
                                <span className={BAR} />
                            </button>
                        )}
                        {head}
                    </div>
                    {children}
                </div>
            </Vaul.Content>
        </Vaul.Root>
    );
}
