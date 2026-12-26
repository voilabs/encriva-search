import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Search } from "lucide-react";
import { T, uiLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const EASE = [0.23, 1, 0.32, 1] as const;

/**
 * One tooltip for the whole page. Any element with `title` (or `data-tip`) gets a styled
 * tooltip instead of the browser's: the title is parked in data-tip while hovered so the
 * native one never shows. Icon-only buttons with just an aria-label get one too.
 */
export function GlobalTooltip() {
    const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
    const cur = useRef<HTMLElement | null>(null);
    const timer = useRef<number>(0);
    const warm = useRef(0); // after one tooltip, the next shows instantly

    useEffect(() => {
        const textOf = (el: HTMLElement) => {
            if (el.title) {
                el.dataset.tip = el.title;
                el.removeAttribute("title");
            }
            if (el.dataset.tip) return el.dataset.tip;
            // icon-only control: no visible text, has an accessible name
            const label = el.getAttribute("aria-label");
            if (label && el.matches("button, a") && !el.textContent?.trim()) return label;
            return "";
        };
        const find = (t: EventTarget | null) => {
            let el = t instanceof Element ? (t as HTMLElement) : null;
            while (el && el !== document.body) {
                if (el.title || el.dataset.tip || (el.matches("button, a") && el.getAttribute("aria-label")))
                    return el;
                el = el.parentElement;
            }
            return null;
        };
        const show = (el: HTMLElement) => {
            const text = textOf(el);
            if (!text || (el.ariaHasPopup && el.ariaExpanded === "true")) return; // its menu is open: the tip would lie on it
            const r = el.getBoundingClientRect();
            const below = r.top < 48;
            setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below });
        };
        const hide = () => {
            clearTimeout(timer.current);
            if (cur.current) {
                warm.current = Date.now();
                cur.current = null;
            }
            setTip(null);
        };
        const over = (e: PointerEvent | FocusEvent) => {
            if (e instanceof PointerEvent && e.pointerType === "touch") return;
            const el = find(e.target);
            if (el === cur.current) return;
            hide();
            if (!el || el.closest("[data-no-tip]")) return;
            if (e instanceof FocusEvent && !el.matches(":focus-visible")) return;
            textOf(el); // park the title right away so the native tooltip never starts
            cur.current = el;
            timer.current = window.setTimeout(
                () => cur.current === el && el.isConnected && show(el),
                Date.now() - warm.current < 400 ? 0 : 450,
            );
        };
        const out = (e: PointerEvent) => {
            if (cur.current && !cur.current.contains(e.relatedTarget as Node)) hide();
        };
        document.addEventListener("pointerover", over);
        document.addEventListener("pointerout", out);
        document.addEventListener("focusin", over);
        document.addEventListener("focusout", hide);
        document.addEventListener("pointerdown", hide, true);
        window.addEventListener("scroll", hide, true);
        return () => {
            document.removeEventListener("pointerover", over);
            document.removeEventListener("pointerout", out);
            document.removeEventListener("focusin", over);
            document.removeEventListener("focusout", hide);
            document.removeEventListener("pointerdown", hide, true);
            window.removeEventListener("scroll", hide, true);
        };
    }, []);

    const ref = useRef<HTMLDivElement>(null);
    const [dx, setDx] = useState(0);
    useLayoutEffect(() => {
        if (!tip || !ref.current) return;
        const w = ref.current.offsetWidth;
        const left = tip.x - w / 2;
        setDx(left < 8 ? 8 - left : left + w > innerWidth - 8 ? innerWidth - 8 - (left + w) : 0);
    }, [tip]);

    if (typeof document === "undefined") return null;
    return createPortal(
        <AnimatePresence>
            {tip && (
                <motion.div
                    key={tip.text + tip.x}
                    ref={ref}
                    role="tooltip"
                    initial={{ opacity: 0, y: tip.below ? -3 : 3, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.08 } }}
                    transition={{ duration: 0.14, ease: EASE }}
                    style={{
                        left: tip.x + dx,
                        top: tip.y,
                        translateX: "-50%",
                        translateY: tip.below ? 0 : "-100%",
                    }}
                    className="pointer-events-none fixed z-[100] max-w-[260px] rounded-lg bg-foreground px-2.5 py-1.5 text-[12px] font-medium leading-snug text-background shadow-lg shadow-black/20"
                >
                    {tip.text}
                </motion.div>
            )}
        </AnimatePresence>,
        document.body,
    );
}

export type Option<T extends string | number> = { value: T; label: string; icon?: ReactNode; hint?: string };

const MENU_MAX = 372;
const fold = (x: string) =>
    x.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
/** What a search in the menu looks at: the label, and for a language also its name in the interface language. */
function wordsOf(o: Option<string | number>) {
    let name = "";
    if (/^[a-z]{2}(-[A-Z]{2})?$/.test(String(o.value)))
        try {
            name =
                new Intl.DisplayNames([uiLang()], { type: "language", languageDisplay: "standard" }).of(
                    String(o.value),
                ) ?? "";
        } catch {}
    return fold(`${o.label} ${o.hint ?? ""} ${name} ${o.value}`);
}

/** Accessible dropdown replacing native <select>: button + animated listbox with keyboard support. Long lists get a search box. */
export function Dropdown<T extends string | number>({
    value,
    options,
    onChange,
    label,
    icon,
    className,
    menuClassName,
    align = "start",
    active,
}: {
    value: T;
    options: Option<T>[];
    onChange: (v: T) => void;
    label: string;
    icon?: ReactNode;
    className?: string;
    menuClassName?: string;
    align?: "start" | "end";
    active?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [hi, setHi] = useState(0);
    const btn = useRef<HTMLButtonElement>(null);
    const list = useRef<HTMLUListElement>(null);
    const box = useRef<HTMLDivElement>(null);
    const field = useRef<HTMLInputElement>(null);
    const id = useId();
    const [find, setFind] = useState("");
    const long = options.length > 10;
    const shown = useMemo(() => {
        const t = fold(find.trim());
        return open && t ? options.filter((o) => wordsOf(o).includes(t)) : options;
    }, [options, find, open]);
    const cur = options.find((o) => o.value === value) ?? options[0];
    const [pos, setPos] = useState<{ top: number; left: number; right: number; minW: number; up: boolean }>({
        top: 0,
        left: 0,
        right: 0,
        minW: 0,
        up: false,
    });

    const place = () => {
        const r = btn.current!.getBoundingClientRect();
        const up =
            r.bottom + Math.min(MENU_MAX, options.length * 42 + 12 + (long ? 52 : 0)) > innerHeight - 8 &&
            r.top > innerHeight / 2;
        // keep the whole menu on screen: a chip near the right edge (or scrolled sideways) opens leftwards
        const w = Math.min(Math.max(long ? 288 : 208, r.width), innerWidth - 16);
        setPos({
            top: up ? r.top - 6 : r.bottom + 6,
            left: Math.max(8, Math.min(r.left, innerWidth - w - 8)),
            right: Math.max(8, Math.min(innerWidth - r.right, innerWidth - w - 8)),
            minW: Math.min(r.width, innerWidth - 16),
            up,
        });
    };
    const openMenu = () => {
        place();
        setFind("");
        setHi(
            Math.max(
                0,
                options.findIndex((o) => o.value === value),
            ),
        );
        setOpen(true);
    };
    const pick = (o: Option<T>) => {
        onChange(o.value);
        setOpen(false);
        btn.current?.focus();
    };

    useEffect(() => {
        if (!open) return;
        const close = (e: Event) => {
            if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node))
                setOpen(false);
        };
        const re = () => place();
        document.addEventListener("pointerdown", close, true);
        window.addEventListener("resize", re);
        window.addEventListener("scroll", re, true);
        requestAnimationFrame(() => {
            if (!box.current) return;
            box.current.style.width = box.current.offsetWidth + "px"; // filtering must not make it narrower
            // A phone would open its keyboard over the list, so there the field waits for a tap.
            (field.current && matchMedia("(pointer: fine)").matches ? field.current : list.current)?.focus({
                preventScroll: true,
            });
        });
        return () => {
            document.removeEventListener("pointerdown", close, true);
            window.removeEventListener("resize", re);
            window.removeEventListener("scroll", re, true);
        };
    }, [open]);
    useEffect(() => {
        if (open) list.current?.children[hi]?.scrollIntoView({ block: "nearest" });
    }, [hi, open, shown]);

    /** Marks the edges that hide more options: they fade (global.css). */
    const edges = () => {
        const l = list.current;
        if (!l) return;
        l.toggleAttribute("data-up", l.scrollTop > 4);
        l.toggleAttribute("data-down", l.scrollHeight - l.clientHeight - l.scrollTop > 4);
    };
    useLayoutEffect(() => {
        if (open) edges();
    }, [open, shown, pos]);

    const onKey = (e: React.KeyboardEvent) => {
        if (!open) {
            if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
                e.preventDefault();
                openMenu();
            }
            return;
        }
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setHi((i) => (i + 1) % Math.max(1, shown.length));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHi((i) => (i - 1 + shown.length) % Math.max(1, shown.length));
        } else if (e.target === field.current && (e.key === "Home" || e.key === "End" || e.key === " "))
            return; // these edit the text
        else if (e.key === "Home") {
            e.preventDefault();
            setHi(0);
        } else if (e.key === "End") {
            e.preventDefault();
            setHi(shown.length - 1);
        } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (shown[hi]) pick(shown[hi]);
        } else if (e.key === "Escape" || e.key === "Tab") {
            setOpen(false);
            if (e.key === "Escape") btn.current?.focus();
        } else if (e.key.length === 1 && long) {
            if (e.target !== field.current) field.current?.focus();
        } // typing searches
        else if (e.key.length === 1) {
            const i = options.findIndex(
                (o, j) => j > hi && o.label.toLocaleLowerCase("tr").startsWith(e.key.toLocaleLowerCase("tr")),
            );
            const k =
                i >= 0
                    ? i
                    : options.findIndex((o) =>
                          o.label.toLocaleLowerCase("tr").startsWith(e.key.toLocaleLowerCase("tr")),
                      );
            if (k >= 0) setHi(k);
        }
    };

    return (
        <>
            <button
                ref={btn}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-label={`${label}: ${cur.label}`}
                data-no-tip
                onClick={() => (open ? setOpen(false) : openMenu())}
                onKeyDown={onKey}
                data-pill
                className={cn(
                    "inline-flex items-center gap-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
                    open && "bg-muted text-foreground dark:bg-white/[0.08]",
                    active && "text-brand-text",
                    className,
                )}
            >
                {icon}
                {cur.icon}
                <span className="truncate">{cur.label}</span>
                <ChevronDown
                    className={cn(
                        "size-3.5 shrink-0 opacity-60 transition-transform duration-200",
                        open && "rotate-180",
                    )}
                />
            </button>
            {typeof document !== "undefined" &&
                createPortal(
                    <AnimatePresence>
                        {open && (
                            <motion.div
                                ref={box}
                                data-menu
                                onKeyDown={onKey}
                                initial={{ opacity: 0, y: pos.up ? 4 : -4, scale: 0.98 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: pos.up ? 2 : -2, transition: { duration: 0.1 } }}
                                transition={{ duration: 0.16, ease: EASE }}
                                style={{
                                    top: pos.top,
                                    minWidth: Math.min(Math.max(long ? 288 : 208, pos.minW), innerWidth - 16),
                                    maxWidth: innerWidth - 16,
                                    maxHeight: Math.min(
                                        MENU_MAX,
                                        Math.max(160, (pos.up ? pos.top : innerHeight - pos.top) - 12),
                                    ),
                                    ...(align === "end" ? { right: pos.right } : { left: pos.left }),
                                    translateY: pos.up ? "-100%" : 0,
                                    transformOrigin: pos.up ? "bottom" : "top",
                                }}
                                className={cn(
                                    "fixed z-[90] flex flex-col select-menu overflow-hidden rounded-[22px] text-popover-foreground shadow-[0_1px_2px_rgb(0_0_0/0.06),0_20px_48px_-12px_rgb(0_0_0/0.4)] ring-1 ring-foreground/[0.06] dark:ring-white/[0.06]",
                                    menuClassName,
                                )}
                            >
                                {long && (
                                    <label
                                        className="m-1.5 mb-0 flex h-10 shrink-0 items-center gap-2.5 rounded-2xl bg-foreground/[0.05] px-3.5 dark:bg-black/20"
                                        data-menu-item
                                    >
                                        <Search className="size-4 shrink-0 text-muted-foreground" />
                                        <input
                                            ref={field}
                                            value={find}
                                            onChange={(e) => {
                                                setFind(e.target.value);
                                                setHi(0);
                                            }}
                                            placeholder={T("Ara")}
                                            spellCheck={false}
                                            autoComplete="off"
                                            role="combobox"
                                            aria-expanded
                                            aria-controls={id}
                                            aria-activedescendant={shown[hi] ? `${id}-${hi}` : undefined}
                                            aria-label={`${label}: ${T("Ara")}`}
                                            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted-foreground pointer-coarse:text-base"
                                        />
                                    </label>
                                )}
                                <ul
                                    ref={list}
                                    id={id}
                                    role="listbox"
                                    tabIndex={-1}
                                    aria-label={label}
                                    aria-activedescendant={shown[hi] ? `${id}-${hi}` : undefined}
                                    onScroll={edges}
                                    className="select-list flex min-h-0 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5 outline-none"
                                >
                                    {shown.map((o, i) => {
                                        const on = o.value === value,
                                            [, main, more] = /^(.+?) \((.+)\)$/.exec(o.label) ?? [
                                                null,
                                                o.label,
                                                "",
                                            ]; // "English (UK)": the region is secondary
                                        return (
                                            <li
                                                key={String(o.value)}
                                                id={`${id}-${i}`}
                                                role="option"
                                                aria-selected={on}
                                                aria-label={o.label}
                                                onPointerMove={() => setHi(i)}
                                                onClick={() => pick(o)}
                                                data-menu-item
                                                className={cn(
                                                    "flex min-h-10 shrink-0 scroll-my-9 cursor-pointer items-center gap-2.5 rounded-2xl px-3.5 py-1.5 text-[14px] transition-colors duration-100 pointer-coarse:min-h-11",
                                                    on
                                                        ? "bg-foreground/[0.09] dark:bg-white/[0.12]"
                                                        : i === hi &&
                                                              "bg-foreground/[0.05] dark:bg-white/[0.06]",
                                                )}
                                            >
                                                {o.icon && (
                                                    <span className="grid size-4 shrink-0 place-items-center text-muted-foreground">
                                                        {o.icon}
                                                    </span>
                                                )}
                                                <span className="min-w-0 flex-1">
                                                    <span
                                                        className={cn("block truncate", on && "font-medium")}
                                                    >
                                                        {main}
                                                    </span>
                                                    {o.hint && (
                                                        <span className="block truncate text-[12px] text-muted-foreground">
                                                            {o.hint}
                                                        </span>
                                                    )}
                                                </span>
                                                {more && (
                                                    <span className="max-w-[55%] shrink-0 truncate text-[13px] text-muted-foreground">
                                                        {more}
                                                    </span>
                                                )}
                                                {on && (
                                                    <Check className="size-4 shrink-0" strokeWidth={2.25} />
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                                {!shown.length && (
                                    <p
                                        role="status"
                                        className="px-4 pb-4 pt-2 text-[13.5px] text-muted-foreground"
                                    >
                                        {T("Sonuç bulunamadı")}
                                    </p>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>,
                    document.body,
                )}
        </>
    );
}

export type ToolGroup = {
    id: string;
    label: string;
    value: string;
    options: { value: string; label: string }[];
    onChange: (v: string) => void;
};

/** Google-style "Tools" menu: rows that fly out a submenu, plain action rows, and a footer note. */
export function ToolsMenu({
    label,
    icon,
    groups,
    actions = [],
    footer,
    className,
}: {
    label: string;
    icon?: ReactNode;
    groups: ToolGroup[];
    actions?: { label: string; onClick: () => void }[];
    footer?: ReactNode;
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    const [sub, setSub] = useState<string | null>(null);
    const btn = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState({ top: 0, right: 0 });
    const place = () => {
        const r = btn.current!.getBoundingClientRect();
        setPos({ top: r.bottom + 6, right: Math.max(8, innerWidth - r.right) });
    };
    const active = groups.some((g) => g.value !== g.options[0]?.value);

    useEffect(() => {
        if (!open) {
            setSub(null);
            return;
        }
        const close = (e: Event) => {
            if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node))
                setOpen(false);
        };
        const key = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                if (sub) setSub(null);
                else {
                    setOpen(false);
                    btn.current?.focus();
                }
            }
        };
        document.addEventListener("pointerdown", close, true);
        document.addEventListener("keydown", key);
        window.addEventListener("resize", place);
        return () => {
            document.removeEventListener("pointerdown", close, true);
            document.removeEventListener("keydown", key);
            window.removeEventListener("resize", place);
        };
    }, [open, sub]);

    const row =
        "flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-[13.5px] transition-colors hover:bg-muted focus-visible:bg-muted outline-none dark:hover:bg-white/[0.08] dark:focus-visible:bg-white/[0.08]";
    return (
        <>
            <button
                ref={btn}
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                data-pill
                data-no-tip
                onClick={() => {
                    if (!open) place();
                    setOpen((v) => !v);
                }}
                className={cn(
                    "inline-flex items-center gap-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
                    open && "bg-muted text-foreground dark:bg-white/[0.08]",
                    active && "text-brand-text",
                    className,
                )}
            >
                {icon}
                <span>{label}</span>
                <ChevronDown
                    className={cn(
                        "size-3.5 opacity-60 transition-transform duration-200",
                        open && "rotate-180",
                    )}
                />
            </button>
            {typeof document !== "undefined" &&
                createPortal(
                    <AnimatePresence>
                        {open && (
                            <motion.div
                                ref={panel}
                                role="menu"
                                data-menu
                                initial={{ opacity: 0, scale: 0.85 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12, ease: EASE } }}
                                transition={{
                                    type: "spring",
                                    stiffness: 460,
                                    damping: 32,
                                    opacity: { duration: 0.12 },
                                }}
                                style={{ top: pos.top, right: pos.right, transformOrigin: "top right" }}
                                className="fixed z-[90] w-[260px] rounded-2xl border border-foreground/[0.08] bg-popover p-1.5 text-popover-foreground shadow-2xl shadow-black/25"
                            >
                                {groups.map((g) => {
                                    const cur = g.options.find((o) => o.value === g.value) ?? g.options[0];
                                    return (
                                        <div
                                            key={g.id}
                                            className="relative"
                                            onPointerEnter={() => setSub(g.id)}
                                            onPointerLeave={() => setSub((s) => (s === g.id ? null : s))}
                                        >
                                            <button
                                                role="menuitem"
                                                aria-haspopup="menu"
                                                aria-expanded={sub === g.id}
                                                data-menu-item
                                                onClick={() => setSub((s) => (s === g.id ? null : g.id))}
                                                onKeyDown={(e) => {
                                                    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                                                        e.preventDefault();
                                                        setSub(g.id);
                                                    }
                                                }}
                                                className={cn(
                                                    row,
                                                    sub === g.id && "bg-muted dark:bg-white/[0.08]",
                                                    g.value !== g.options[0]?.value && "text-brand-text",
                                                )}
                                            >
                                                <span className="flex-1 truncate">{cur.label}</span>
                                                <ChevronDown className="size-3.5 -rotate-90 opacity-60" />
                                            </button>
                                            <AnimatePresence>
                                                {sub === g.id && (
                                                    // flies out to the left: the menu sits at the right edge of the page
                                                    <motion.div
                                                        role="menu"
                                                        aria-label={g.label}
                                                        data-menu
                                                        initial={{ opacity: 0, x: 6 }}
                                                        animate={{ opacity: 1, x: 0 }}
                                                        exit={{ opacity: 0, transition: { duration: 0.08 } }}
                                                        transition={{ duration: 0.14, ease: EASE }}
                                                        className="absolute right-full top-[-6px] mr-1.5 max-h-[60vh] w-[220px] overflow-y-auto rounded-2xl border border-foreground/[0.08] bg-popover p-1.5 shadow-2xl shadow-black/25"
                                                    >
                                                        <p className="px-3 pb-1 pt-1.5 text-[11.5px] font-medium text-muted-foreground">
                                                            {g.label}
                                                        </p>
                                                        {g.options.map((o) => (
                                                            <button
                                                                key={o.value}
                                                                role="menuitemradio"
                                                                aria-checked={o.value === g.value}
                                                                data-menu-item
                                                                onClick={() => {
                                                                    g.onChange(o.value);
                                                                    setOpen(false);
                                                                }}
                                                                className={cn(
                                                                    row,
                                                                    o.value === g.value && "font-medium",
                                                                )}
                                                            >
                                                                <span className="flex-1 truncate">
                                                                    {o.label}
                                                                </span>
                                                                <Check
                                                                    className={cn(
                                                                        "size-3.5 text-brand",
                                                                        o.value !== g.value && "invisible",
                                                                    )}
                                                                />
                                                            </button>
                                                        ))}
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                    );
                                })}
                                {actions.map((a) => (
                                    <button
                                        key={a.label}
                                        role="menuitem"
                                        data-menu-item
                                        onPointerEnter={() => setSub(null)}
                                        onClick={() => {
                                            setOpen(false);
                                            a.onClick();
                                        }}
                                        className={row}
                                    >
                                        {a.label}
                                    </button>
                                ))}
                                {footer && (
                                    <div className="mx-1.5 mt-1.5 border-t border-foreground/[0.08] px-1.5 pb-1.5 pt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                                        {footer}
                                    </div>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>,
                    document.body,
                )}
        </>
    );
}
