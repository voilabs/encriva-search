// Category tabs of the results page: line tabs for classic, round ones for kit (lib/layout.ts). Phones get one sideways-scrolling row in all of them.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { Check, ChevronDown, type LucideIcon } from "lucide-react";
import { Ripple } from "@/components/ui/ripple";
import { T } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Category } from "@/lib/search";

export type TabId = Category | "ai";
export interface Tab {
    id: TabId;
    label: string;
    icon: LucideIcon;
}
interface Props {
    tabs: Tab[];
    cat: string;
    onPick: (c: TabId) => void;
}
const SPRING = { type: "spring", stiffness: 520, damping: 40 } as const;

/** Fades at the right while more tabs wait there, and keeps the chosen tab in view. */
function Scroller({ cat, className, children }: { cat: string; className: string; children: ReactNode }) {
    const box = useRef<HTMLDivElement>(null);
    const [more, setMore] = useState(false);
    const check = () => {
        const b = box.current;
        if (b) setMore(b.scrollWidth - b.clientWidth - b.scrollLeft > 8);
    };
    useEffect(() => {
        const b = box.current,
            on = b?.querySelector<HTMLElement>('[aria-selected="true"]');
        if (b && on) b.scrollTo({ left: on.offsetLeft - (b.clientWidth - on.offsetWidth) / 2 });
        check();
        window.addEventListener("resize", check);
        return () => window.removeEventListener("resize", check);
    }, [cat]);
    return (
        <div
            ref={box}
            role="tablist"
            aria-label={T("Kategori")}
            onScroll={check}
            className={cn(
                "relative flex overflow-x-auto [scrollbar-width:none]",
                className,
                more && "[mask-image:linear-gradient(to_right,#000_calc(100%-3.5rem),transparent)]",
            )}
        >
            {children}
        </div>
    );
}

/** kit: an icon in a circle, the current one in the accent, like the sections of the settings page. */
function RoundTab({
    t: { id, label, icon: Icon },
    on,
    rail,
    onPick,
}: {
    t: Tab;
    on: boolean;
    rail: boolean;
    onPick: Props["onPick"];
}) {
    return (
        <button
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={T(label)}
            onClick={() => onPick(id)}
            className={cn(
                "relative flex w-fit max-w-full shrink-0 items-center rounded-full font-medium transition-colors",
                rail ? "h-12 gap-3 p-1 text-[14.5px] xl:pr-5" : "h-10 gap-2 p-1 text-[13.5px]",
                !rail && (on ? "pr-4" : "pr-3 sm:pr-1"),
                on
                    ? "bg-foreground/[0.08] dark:bg-white/[0.1]"
                    : "hover:bg-foreground/[0.04] dark:hover:bg-white/[0.05]",
            )}
        >
            <span
                className={cn(
                    "grid shrink-0 place-items-center rounded-full",
                    rail ? "size-10" : "size-8",
                    on
                        ? "bg-brand-vivid text-brand-ink"
                        : "bg-foreground/[0.07] text-foreground/80 dark:bg-white/[0.09]",
                )}
            >
                <Icon className={rail ? "size-[18px]" : "size-4"} strokeWidth={1.9} />
            </span>
            <span className={cn("truncate", rail ? "hidden xl:inline" : !on && "sm:hidden")}>{T(label)}</span>
            <Ripple />
        </button>
    );
}
// The rail is pulled left so its icons stand on one line with the logo mark above them (a 40px tile under a 29px mark).
export const RailTabs = ({ tabs, cat, onPick }: Props) => (
    <div
        role="tablist"
        aria-orientation="vertical"
        aria-label={T("Kategori")}
        className="sticky top-[76px] -ml-[14px] -mr-1 flex max-h-[calc(100svh-76px)] flex-col gap-1 overflow-y-auto px-1 py-3 [scrollbar-width:none]"
    >
        {tabs.map((t) => (
            <RoundTab key={t.id} t={t} on={cat === t.id} rail onPick={onPick} />
        ))}
    </div>
);
export const RowTabs = ({ tabs, cat, onPick }: Props) => (
    <Scroller cat={cat} className="gap-1">
        {tabs.map((t) => (
            <RoundTab key={t.id} t={t} on={cat === t.id} rail={false} onPick={onPick} />
        ))}
    </Scroller>
);

/** classic: line tabs whose mark lies on the header's bottom border; the less used ones wait under "Daha fazla". */
const PRIMARY = new Set<string>(["ai", "web", "images", "videos", "news", "maps"]);
const LINE = "absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-brand";
const lineCls = (on: boolean) =>
    cn(
        "relative flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap text-[14px] transition-colors",
        on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
    );
export function LineTabs({ tabs, cat, onPick, children }: Props & { children?: ReactNode }) {
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) return;
        const away = (e: Event) => {
            if (!box.current?.contains(e.target as Node)) setOpen(false);
        };
        const key = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(false);
        };
        document.addEventListener("pointerdown", away, true);
        document.addEventListener("keydown", key);
        return () => {
            document.removeEventListener("pointerdown", away, true);
            document.removeEventListener("keydown", key);
        };
    }, [open]);
    const pick = (c: TabId) => {
        setOpen(false);
        onPick(c);
    };
    const extra = tabs.filter((t) => !PRIMARY.has(t.id)),
        chosen = extra.find((t) => t.id === cat);
    const line = ({ id, label, icon: Icon }: Tab, group: string) => (
        <button
            key={id}
            type="button"
            role="tab"
            aria-selected={cat === id}
            aria-label={T(label)}
            onClick={() => pick(id)}
            className={lineCls(cat === id)}
        >
            {/* Words only: an icon on every tab made the row busy. The AI tab keeps its sparkle, it is not a category. */}
            {id === "ai" && <Icon className="size-4 text-brand" strokeWidth={1.75} />}
            <span>{T(label)}</span>
            {cat === id && <motion.span layoutId={group} className={LINE} transition={SPRING} />}
        </button>
    );
    return (
        <div className="flex items-center gap-4">
            <LayoutGroup id="seg-m">
                <div className="min-w-0 sm:hidden">
                    <Scroller cat={cat} className="gap-5">
                        {tabs.map((t) => line(t, "seg-m"))}
                    </Scroller>
                </div>
            </LayoutGroup>
            <LayoutGroup id="seg-d">
                <div
                    role="tablist"
                    aria-label={T("Kategori")}
                    className="hidden min-w-0 gap-5 sm:flex lg:gap-6"
                >
                    {tabs.filter((t) => PRIMARY.has(t.id)).map((t) => line(t, "seg-d"))}
                    {extra.length > 0 && (
                        <div ref={box} className="relative shrink-0">
                            <button
                                type="button"
                                onClick={() => setOpen((v) => !v)}
                                aria-haspopup="menu"
                                aria-expanded={open}
                                className={cn(lineCls(!!chosen), "gap-1.5", open && "text-foreground")}
                            >
                                {/* the chosen extra category takes this button's place, so the row never grows */}
                                {chosen && (
                                    <motion.span layoutId="seg-d" className={LINE} transition={SPRING} />
                                )}
                                <span className="relative">{chosen ? T(chosen.label) : T("Daha fazla")}</span>
                                <ChevronDown
                                    className={cn(
                                        "relative size-3.5 opacity-70 transition-transform",
                                        open && "rotate-180",
                                    )}
                                />
                            </button>
                            <AnimatePresence>
                                {open && (
                                    <motion.div
                                        role="menu"
                                        data-menu
                                        initial={{ opacity: 0, scale: 0.85 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12 } }}
                                        transition={{
                                            type: "spring",
                                            stiffness: 460,
                                            damping: 32,
                                            opacity: { duration: 0.12 },
                                        }}
                                        style={{ transformOrigin: "top left" }}
                                        className="absolute left-0 top-full z-40 mt-2 w-56 rounded-2xl border border-foreground/[0.08] bg-popover p-1.5 text-popover-foreground shadow-2xl shadow-black/20"
                                    >
                                        {extra.map(({ id, label, icon: Icon }) => (
                                            <button
                                                key={id}
                                                type="button"
                                                role="menuitem"
                                                data-menu-item
                                                onClick={() => pick(id)}
                                                className={cn(
                                                    "flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[13.5px] transition-colors hover:bg-muted dark:hover:bg-white/[0.07]",
                                                    cat === id && "bg-muted dark:bg-white/[0.07]",
                                                )}
                                            >
                                                <Icon
                                                    className={cn(
                                                        "size-4 text-muted-foreground",
                                                        cat === id && "text-brand",
                                                    )}
                                                    strokeWidth={1.75}
                                                />
                                                <span className="flex-1">{T(label)}</span>
                                                {cat === id && <Check className="size-4 text-brand" />}
                                            </button>
                                        ))}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    )}
                </div>
            </LayoutGroup>
            {children}
        </div>
    );
}
