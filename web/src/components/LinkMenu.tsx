import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, Check, Copy, ExternalLink, EyeOff, MonitorPlay } from "lucide-react";
import { linkTarget, spyLinks } from "@/lib/search";
import { getSpy } from "@/lib/settings";
import { T, uiLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { part } from "@/lib/part";
// The phone sheet (vaul) loads only on a phone, not with every page that can open this menu.
const Drawer = part(() => import("@/components/ui/drawer").then((m) => ({ default: m.Drawer })));

const W = 296;
const EASE = [0.23, 1, 0.32, 1] as const;
export type MenuItem = {
    icon: ReactNode;
    label: string;
    short?: string;
    hint?: string;
    on?: boolean;
    danger?: boolean;
    keep?: boolean;
    run: () => void;
};
type Menu = {
    id: number;
    x: number;
    y: number;
    url: string;
    host: string;
    title: string;
    from?: HTMLElement;
};
/** What the page adds for links of its own results: who found it, and rows for the site. */
export type SiteRows = (url: string) => { sub?: string; rows: MenuItem[]; site: MenuItem[] } | null;

let opened = 0;
const hostOf = (url: string) => {
    try {
        return new URL(url).hostname.replace(/^www\./, "");
    } catch {
        return "";
    }
};

let show: ((m: Menu) => void) | null = null;
let closedBy: { el: Element; at: number } | null = null;
/** Opens the menu of a link from a button. A second click on the button closes it. */
export function openMenu(from: HTMLElement, url: string, title: string) {
    if (closedBy?.el === from && Date.now() - closedBy.at < 400) {
        closedBy = null;
        return;
    }
    const r = from.getBoundingClientRect();
    show?.({ id: ++opened, url, host: hostOf(url), title, x: r.right, y: r.bottom + 6, from });
}

/** One menu for a link, from a right click (or long press) and from the "…" button of a result: open it
 *  privately, live in the isolated browser or in reader mode, copy it, and act on its site. Shift + right click, and a right click
 *  on a picture, keep the browser's own menu. */
export default function LinkMenu({ site, icon }: { site?: SiteRows; icon?: (host: string) => ReactNode }) {
    const siteRef = useRef(site);
    siteRef.current = site;
    // `live`: the open menu; `m` is still the last one while the sheet slides away.
    const [live, setM] = useState<Menu | null>(null),
        last = useRef<Menu | null>(null);
    if (live) last.current = live;
    const m = live ?? last.current;
    const phone = typeof innerWidth === "number" && innerWidth < 640;
    const [hi, setHi] = useState(-1);
    const [copied, setCopied] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState({ left: 0, top: 0, transformOrigin: "top left" });
    useEffect(() => {
        show = (x) => {
            setHi(-1);
            setCopied(false);
            setM(x);
        };
        return () => {
            show = null;
        };
    }, []);
    useLayoutEffect(() => {
        if (!live || !m || !box.current || phone) return;
        const h = box.current.offsetHeight,
            up = m.from ? m.from.getBoundingClientRect().top - 6 - h : 0;
        const top =
            m.from && m.y + h > innerHeight - 8 && up > 8
                ? up
                : Math.max(8, Math.min(m.y, innerHeight - h - 8));
        const left = Math.max(8, Math.min(m.from ? m.x - W : m.x, innerWidth - W - 8));
        // It grows out of the pointer or the button (on a phone it is a drawer instead).
        setPos({
            left,
            top,
            transformOrigin: `${m.x - left - (m.from ? 14 : 0)}px ${m.from ? (top < m.y ? "100%" : "0%") : `${m.y - top}px`}`,
        });
    }, [live]);

    useEffect(() => {
        const onCtx = (e: MouseEvent) => {
            if (e.shiftKey) return;
            // On a picture the browser's own menu has what is wanted there: open or save the picture.
            if ((e.target as Element | null)?.closest?.("img, video")) return;
            const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
            if (!a || a.closest("[data-no-linkmenu]")) return;
            const url = linkTarget(a.getAttribute("href") || "");
            const a2 = getSpy();
            if (!url || !(a2.private || a2.reader || a2.live || siteRef.current?.(url))) return; // nothing to offer: the browser's own menu
            e.preventDefault();
            setHi(-1);
            setCopied(false);
            setM({
                id: ++opened,
                x: e.clientX,
                y: e.clientY,
                url,
                host: hostOf(url),
                title: (a.innerText || a.title || "").trim().split("\n")[0].slice(0, 100),
            });
        };
        document.addEventListener("contextmenu", onCtx);
        return () => document.removeEventListener("contextmenu", onCtx);
    }, []);

    useEffect(() => {
        if (!live || !m) return;
        if (phone) {
            const t = setTimeout(() => box.current?.focus({ preventScroll: true }), 50);
            return () => clearTimeout(t);
        } // the drawer closes itself
        const close = (e: Event) => {
            if (!(e.target instanceof Node && box.current?.contains(e.target))) {
                if (
                    m.from &&
                    e.type === "pointerdown" &&
                    e.target instanceof Node &&
                    m.from.contains(e.target)
                )
                    closedBy = { el: m.from, at: Date.now() };
                setM(null);
            }
        };
        const esc = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setM(null);
                m.from?.focus();
            } else if (e.key === "Tab") setM(null);
        };
        document.addEventListener("pointerdown", close, true);
        document.addEventListener("scroll", close, true);
        window.addEventListener("resize", close);
        document.addEventListener("keydown", esc);
        requestAnimationFrame(() => box.current?.focus());
        return () => {
            document.removeEventListener("pointerdown", close, true);
            document.removeEventListener("scroll", close, true);
            window.removeEventListener("resize", close);
            document.removeEventListener("keydown", esc);
        };
    }, [live]);

    if (typeof document === "undefined") return null;
    const extra = m ? site?.(m.url) : null;
    const L = m ? spyLinks(m.url, uiLang()) : null;
    const open = (u: string) => {
        window.open(u, "_blank", "noopener,noreferrer");
    };
    const can = getSpy();
    const copy: MenuItem = {
        icon: copied ? <Check /> : <Copy />,
        label: copied ? T("Kopyalandı") : T("Bağlantıyı kopyala"),
        keep: true,
        run: () => {
            navigator.clipboard?.writeText(m!.url).then(
                () => {
                    setCopied(true);
                    setTimeout(() => setM(null), 600);
                },
                () => setM(null),
            );
        },
    };
    const ways =
        m && L
            ? (
                  [
                      can.private && {
                          icon: <EyeOff />,
                          short: T("Gizli"),
                          label: T("Gizli görünümde aç"),
                          hint: T("Tor üzerinden, scriptsiz"),
                          run: () => open(L.private),
                      },
                      can.live && {
                          icon: <MonitorPlay />,
                          short: T("İzole"),
                          label: T("İzole canlı görünümde aç"),
                          hint: T("Scriptler ayrı bir kutuda çalışır"),
                          run: () => open(L.live),
                      },
                      can.reader && {
                          icon: <BookOpen />,
                          short: T("Okuyucu"),
                          label: T("Okuyucuda aç"),
                          run: () => open(L.reader),
                      },
                      can.direct && {
                          icon: <ExternalLink />,
                          short: T("Doğrudan"),
                          label: T("Siteye doğrudan git"),
                          hint: T("Site IP adresini görür"),
                          run: () => open(m.url),
                      },
                  ] as (MenuItem | false)[]
              ).filter((x): x is MenuItem => !!x)
            : [];
    // Rows of the keyboard: the arrows up and down change the row, left and right move inside it.
    const rows: MenuItem[][] = m
        ? [[copy], ways, ...(extra?.rows ?? []).map((x) => [x]), extra?.site ?? []].filter((x) => x.length)
        : [];
    const acts = rows.flat(),
        cur = acts[hi];

    const pick = (it?: MenuItem) => {
        if (!it) return;
        it.run();
        if (!it.keep) {
            setM(null);
            m?.from?.focus({ preventScroll: true });
        }
    };
    const onKey = (e: React.KeyboardEvent) => {
        const starts = rows.map((_, i) => rows.slice(0, i).reduce((n, r) => n + r.length, 0)),
            at = starts.findLastIndex((n) => n <= hi);
        if (e.key === "ArrowDown")
            setHi(hi < 0 ? Math.min(1, acts.length - 1) : starts[(at + 1) % rows.length]);
        else if (e.key === "ArrowUp") setHi(starts[(Math.max(at, 0) - 1 + rows.length) % rows.length]);
        else if (e.key === "ArrowRight") setHi((hi + 1) % acts.length);
        else if (e.key === "ArrowLeft") setHi((Math.max(hi, 0) - 1 + acts.length) % acts.length);
        else if (e.key === "Enter" || e.key === " ") pick(cur);
        else return;
        e.preventDefault();
    };
    // One quiet line at the bottom explains what is under the pointer; otherwise it names the engines.
    const note = cur?.hint ?? extra?.sub ?? (m?.from ? "" : T("Shift + sağ tık: tarayıcının menüsü"));
    const props = (it: MenuItem) => {
        const k = acts.indexOf(it);
        return {
            id: `lm-${k}`,
            role: it.on === undefined ? "menuitem" : "menuitemcheckbox",
            "aria-checked": it.on,
            "aria-label": it.label,
            "data-menu-item": true,
            type: "button" as const,
            tabIndex: -1,
            onClick: () => pick(it),
            onPointerEnter: () => setHi(k),
            onPointerLeave: () => setHi(-1),
        };
    };
    const lit = (it: MenuItem) => it === cur;
    const tile =
        "flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-1 text-[12px] leading-4 transition-colors [&_svg]:size-[18px]";

    const inner = m && (
        <>
            <div className="flex items-center gap-2.5 pl-1.5 pt-0.5">
                {icon?.(m.host)}
                <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-medium leading-[18px]">
                        {m.title || m.host}
                    </div>
                    <div className="truncate text-[12px] leading-4 text-muted-foreground">{m.host}</div>
                </div>
                <button
                    {...props(copy)}
                    className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-xl transition-colors max-sm:size-11 [&_svg]:size-4",
                        copied
                            ? "text-brand-text"
                            : lit(copy)
                              ? "bg-foreground/[0.08] text-foreground"
                              : "text-muted-foreground",
                    )}
                >
                    {copy.icon}
                </button>
            </div>
            {ways.length > 0 && (
                <div className="grid auto-cols-fr grid-flow-col gap-1.5">
                    {ways.map((it) => (
                        <button
                            key={it.label}
                            {...props(it)}
                            data-menu-tile
                            className={cn(
                                tile,
                                "h-[62px] max-sm:h-[72px]",
                                lit(it)
                                    ? "bg-foreground/[0.11] text-foreground"
                                    : "bg-foreground/[0.05] text-foreground/85 [&_svg]:text-muted-foreground",
                            )}
                        >
                            {it.icon}
                            <span className="max-w-full truncate">{it.short}</span>
                        </button>
                    ))}
                </div>
            )}
            {extra && (
                <div className="flex flex-col">
                    {extra.rows.map((it) => (
                        <button
                            key={it.label}
                            {...props(it)}
                            className={cn(
                                "flex h-9 items-center gap-3 rounded-xl px-3 text-left text-[13.5px] transition-colors max-sm:h-11 max-sm:text-[15px] [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
                                lit(it) ? "bg-foreground/[0.08] text-foreground" : "text-foreground/85",
                            )}
                        >
                            {it.icon}
                            <span className="truncate">{it.label}</span>
                        </button>
                    ))}
                </div>
            )}
            {extra && (
                <div className="grid grid-cols-3 gap-1.5">
                    {extra.site.map((it) => (
                        <button
                            key={it.label}
                            {...props(it)}
                            data-menu-tile
                            className={cn(
                                tile,
                                "h-[54px] max-sm:h-16 [&_svg]:!size-4",
                                it.on
                                    ? it.danger
                                        ? "bg-red-500/15 text-red-500"
                                        : "bg-brand/15 text-brand-text"
                                    : lit(it)
                                      ? cn(
                                            "bg-foreground/[0.11]",
                                            it.danger ? "text-red-500" : "text-foreground",
                                        )
                                      : "bg-foreground/[0.05] text-foreground/85 [&_svg]:text-muted-foreground",
                            )}
                        >
                            {it.icon}
                            <span className="max-w-full truncate">{it.short}</span>
                        </button>
                    ))}
                </div>
            )}
            {note && (
                <div
                    className="truncate px-1.5 pb-0.5 text-center text-[11.5px] leading-4 text-muted-foreground"
                    aria-live="polite"
                >
                    {note}
                </div>
            )}
        </>
    );
    const menu = {
        ref: (el: HTMLDivElement | null) => {
            if (el) box.current = el;
        },
        role: "menu",
        tabIndex: -1,
        "aria-label": m?.title || m?.host,
        "aria-activedescendant": cur ? `lm-${hi}` : undefined,
        onKeyDown: onKey,
        "data-menu": true,
    };

    // Drawn only once a menu has opened: on load there is nothing, as on the server (no hydration mismatch), and the code loads then.
    if (phone)
        return m ? (
            <Drawer open={!!live} onClose={() => setM(null)} label={m?.title || m?.host || ""}>
                <div {...menu} className="flex flex-col gap-2 outline-none">
                    {inner}
                </div>
            </Drawer>
        ) : null;
    return createPortal(
        <AnimatePresence>
            {live && m && (
                <motion.div
                    key={m.id}
                    {...menu}
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12, ease: EASE } }}
                    transition={{ type: "spring", stiffness: 460, damping: 32, opacity: { duration: 0.12 } }}
                    style={{ ...pos, width: W, maxHeight: "calc(100dvh - 16px)" }}
                    className="link-menu fixed z-[95] flex flex-col gap-2 overflow-y-auto overscroll-contain rounded-2xl border border-foreground/[0.08] bg-popover p-2 text-popover-foreground shadow-2xl shadow-black/25 outline-none"
                >
                    {inner}
                </motion.div>
            )}
        </AnimatePresence>,
        document.body,
    );
}
