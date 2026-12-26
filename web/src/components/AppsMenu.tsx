// The apps: one round button in the header that grows into a panel. The panel is one stack of tinted pieces, like the
// rest of the interface: favourites as large tiles that fill their rows, the other apps as rows under them. While
// editing, a press moves an app between the two and favourites are put in order by dragging (or Shift + arrow keys).
// Tarayıcı goes to /browser (BrowserSoon.tsx) until the browser app is out.
import { ArrowLeft, ArrowRight, ArrowUpRight, Grip, Minus, Plus, X } from "lucide-react";
import { AnimatePresence, motion, type PanInfo } from "motion/react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { T, TX, uiLang } from "@/lib/i18n";
import { AppLogo } from "@/components/AppLogo";
import { APP_IDS, BROWSER_APP_URL, loadFavs, moved, passwordsUrl, saveFavs, type AppId } from "@/lib/apps";
import { ROUND } from "@/lib/surface";
import { useFocusTrap } from "@/lib/useFocusTrap";
import { cn } from "@/lib/utils";
export type { AppId };

const APP: Record<AppId, { name: string; about: string }> = {
    web: { name: TX("Arama"), about: TX("Web'de iz bırakmadan ara") },
    maps: { name: TX("Haritalar"), about: TX("Yerler ve yol tarifi") },
    ai: { name: "AI", about: TX("Sor, kaynaklarıyla yanıt al") },
    browser: { name: TX("Tarayıcı"), about: TX("Siteleri gizlice aç") },
    passwords: { name: TX("Şifreler"), about: "open-password.com" },
};
const SPRING = { type: "spring", stiffness: 420, damping: 38 } as const;
const END =
    "grid size-9 shrink-0 place-items-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand";
const QUIET =
    "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground dark:hover:bg-white/[0.08]";
const COLS = 3,
    WIDTH = 336,
    OUTER = 20,
    INNER = 6;

/**
 * `href`: the address of an app that is a page of its own (maps, the home page); the others go to `onApp`.
 * `onBrowse`: what was typed into the browser's address bar. `current`: the app the reader is in.
 */
export default function AppsMenu({
    onApp,
    onBrowse,
    href,
    current,
}: {
    onApp: (id: AppId) => void;
    onBrowse: (text: string) => void;
    href: (id: AppId) => string | null;
    current?: AppId;
}) {
    const [open, setOpen] = useState(false),
        [edit, setEdit] = useState(false);
    const [addr, setAddr] = useState<string | null>(null); // the browser's address bar, null while the apps are shown
    const [favs, setFavs] = useState<AppId[]>(loadFavs),
        [held, setHeld] = useState<AppId | null>(null);
    const [pos, setPos] = useState({ top: 0, right: 8, width: WIDTH });
    const btn = useRef<HTMLButtonElement>(null),
        panel = useRef<HTMLDivElement>(null),
        id = useId();
    // With every private view mode switched off by the operator there is nothing to browse with (the app's own link stays).
    const shown = APP_IDS;
    const top = favs.filter((a) => shown.includes(a)),
        rest = shown.filter((a) => !top.includes(a));

    useFocusTrap(open, panel); // gives the focus back to the button as well
    const close = () => setOpen(false);
    const show = () => {
        const r = btn.current!.getBoundingClientRect(),
            page = document.documentElement.clientWidth,
            width = Math.min(WIDTH, page - 16);
        // Under the button, its right edge with the button's; on a phone as far left as fits.
        setPos({ top: r.bottom + 8, right: Math.max(8, Math.min(page - r.right, page - width - 8)), width });
        btn.current!.focus({ preventScroll: true }); // closing gives the focus back here
        setEdit(false);
        setAddr(null);
        setOpen(true);
    };
    useEffect(() => {
        if (!open) return;
        const out = (e: PointerEvent) => {
            if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node))
                close();
        };
        const esc = (e: globalThis.KeyboardEvent) => {
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close();
            }
        };
        // Only a change of width: the keyboard of a phone changes the height while the address is typed.
        const w = innerWidth,
            gone = () => {
                if (innerWidth !== w) close();
            };
        document.addEventListener("pointerdown", out);
        addEventListener("keydown", esc, true);
        addEventListener("resize", gone);
        return () => {
            document.removeEventListener("pointerdown", out);
            removeEventListener("keydown", esc, true);
            removeEventListener("resize", gone);
        };
    }, [open]);
    const apps = () => [...(panel.current?.querySelectorAll<HTMLElement>("[data-app]") ?? [])];
    useEffect(() => {
        if (open && addr === null) apps()[0]?.focus({ preventScroll: true });
    }, [open, addr === null]); // eslint-disable-line react-hooks/exhaustive-deps

    const set = (next: AppId[], focus?: AppId) => {
        setFavs(next);
        saveFavs(next);
        if (focus)
            requestAnimationFrame(() =>
                apps()
                    .find((x) => x.dataset.app === focus)
                    ?.focus({ preventScroll: true }),
            );
    };

    // Dragging: the places of the tiles are read once when it starts; the app takes the place the pointer is nearest to.
    const slots = useRef<{ x: number; y: number }[]>([]),
        dragged = useRef(false);
    const dragStart = (a: AppId) => {
        dragged.current = true;
        slots.current = [...panel.current!.querySelectorAll<HTMLElement>("[data-fav]")].map((x) => {
            const r = x.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        setHeld(a);
    };
    const drag = (a: AppId, p: PanInfo) => {
        const x = p.point.x - scrollX,
            y = p.point.y - scrollY,
            far = slots.current.map((s) => Math.hypot(s.x - x, s.y - y));
        const to = top[far.indexOf(Math.min(...far))];
        if (to && to !== a) set(moved(favs, a, to));
    };
    const dragEnd = () => {
        setHeld(null);
        setTimeout(() => {
            dragged.current = false;
        }, 0);
    }; // after the click that ends it

    const arrows = (e: KeyboardEvent) => {
        const d = (
            { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<
                string,
                [number, number]
            >
        )[e.key];
        const el = document.activeElement as HTMLElement,
            a = el?.dataset.app as AppId | undefined;
        if (!d || addr !== null || !a) return;
        e.preventDefault();
        if (e.shiftKey && edit && top.includes(a)) {
            const to = top[top.indexOf(a) + (d[0] || d[1] * COLS)];
            if (to) set(moved(favs, a, to), a);
            return;
        }
        // The nearest app in that direction: tiles and rows are not of one size.
        const mid = (x: HTMLElement) => {
                const r = x.getBoundingClientRect();
                return [r.left + r.width / 2, r.top + r.height / 2];
            },
            [cx, cy] = mid(el);
        apps()
            .map((x) => {
                const [px, py] = mid(x),
                    on = (px - cx) * d[0] + (py - cy) * d[1],
                    off = Math.abs((px - cx) * d[1]) + Math.abs((py - cy) * d[0]);
                return { x, on, cost: on + off * 2 };
            })
            .filter((c) => c.on > 8)
            .sort((p, q) => p.cost - q.cost)[0]
            ?.x.focus();
    };

    const item = (a: AppId) => {
        const name = T(APP[a].name),
            about = T(APP[a].about),
            i = top.indexOf(a),
            fav = i >= 0,
            n = top.length;
        const ext =
                a === "passwords" ? passwordsUrl(uiLang()) : a === "browser" ? BROWSER_APP_URL || null : null,
            h = ext ?? href(a);
        // Large corners only where the piece is a corner of the whole stack. The last row of tiles is always filled.
        const lastRow = Math.floor((n - 1) / COLS) * COLS,
            left = n - lastRow,
            j = rest.indexOf(a);
        const span = fav ? (i < lastRow ? 2 : 6 / left) : 6;
        const r = fav
            ? [
                  i === 0,
                  i === Math.min(COLS, n) - 1,
                  !rest.length && i === lastRow,
                  !rest.length && i === n - 1,
              ]
            : [!n && j === 0, !n && j === 0, j === rest.length - 1, j === rest.length - 1];
        const [tl, tr, bl, br] = r.map((x) => (x ? OUTER : INNER));
        const badge = edit && (
            <span
                aria-hidden
                className={cn(
                    "grid size-[22px] shrink-0 place-items-center rounded-full",
                    fav
                        ? "absolute right-2 top-2 bg-foreground/[0.1] text-foreground/80 dark:bg-white/[0.14]"
                        : "bg-brand text-brand-ink",
                )}
            >
                {fav ? (
                    <Minus className="size-3" strokeWidth={3} />
                ) : (
                    <Plus className="size-3" strokeWidth={3} />
                )}
            </span>
        );
        const body = fav ? (
            <>
                <AppLogo app={a} className="size-[52px] rounded-[15px]" />
                <span
                    className={cn(
                        "max-w-full truncate text-[14px] leading-tight",
                        a === current && "font-medium text-brand-text",
                    )}
                >
                    {name}
                </span>
                {badge}
            </>
        ) : (
            <>
                <AppLogo app={a} className="size-10 rounded-[12px]" />
                <span className="min-w-0 flex-1 text-left">
                    <span
                        className={cn(
                            "block truncate text-[14.5px] leading-snug",
                            a === current && "font-medium text-brand-text",
                        )}
                    >
                        {name}
                    </span>
                    <span className="block truncate text-[12.5px] text-muted-foreground">{about}</span>
                </span>
                {badge ||
                    (ext && <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />)}
            </>
        );
        const on = {
            "data-app": a,
            "aria-current": a === current ? ("page" as const) : undefined,
            className: cn(
                "relative flex size-full rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand",
                fav
                    ? "flex-col items-center justify-center gap-2 px-2 py-4"
                    : "items-center gap-3 px-3 py-2.5",
            ),
        };
        const go = () => {
            close();
            onApp(a);
        };
        return (
            <motion.li
                key={a}
                data-fav={fav ? "" : undefined}
                layoutId={`${id}-${a}`}
                transition={SPRING}
                drag={edit && fav && n > 1}
                dragSnapToOrigin
                dragMomentum={false}
                dragElastic={1}
                onDragStart={() => dragStart(a)}
                onDrag={(_, p) => drag(a, p)}
                onDragEnd={dragEnd}
                style={{
                    gridColumn: `span ${span}`,
                    borderTopLeftRadius: tl,
                    borderTopRightRadius: tr,
                    borderBottomLeftRadius: bl,
                    borderBottomRightRadius: br,
                    zIndex: held === a ? 2 : undefined,
                }}
                className={cn(
                    "relative min-w-0 transition-colors",
                    edit && fav && n > 1 && "cursor-grab active:cursor-grabbing",
                    held === a
                        ? "bg-accent shadow-lg shadow-black/20"
                        : "bg-foreground/[0.045] hover:bg-foreground/[0.08] dark:bg-white/[0.055] dark:hover:bg-white/[0.09]",
                )}
            >
                {edit ? (
                    <button
                        type="button"
                        {...on}
                        aria-label={
                            fav
                                ? T("{name}: favorilerden çıkar", { name })
                                : T("{name}: favorilere ekle", { name })
                        }
                        onClick={() => {
                            if (!dragged.current) set(fav ? favs.filter((x) => x !== a) : [...favs, a], a);
                        }}
                    >
                        {body}
                    </button>
                ) : ext ? (
                    <a {...on} href={ext} target="_blank" rel="noopener noreferrer" onClick={close}>
                        {body}
                    </a>
                ) : a === "browser" ? (
                    <a {...on} href="/browser" onClick={close}>
                        {body}
                    </a>
                ) : h ? (
                    <a
                        {...on}
                        href={h}
                        onClick={(e) => {
                            if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
                            e.preventDefault();
                            go();
                        }}
                    >
                        {body}
                    </a>
                ) : (
                    <button type="button" {...on} onClick={go}>
                        {body}
                    </button>
                )}
            </motion.li>
        );
    };

    return (
        <>
            <button
                ref={btn}
                type="button"
                onClick={() => (open ? close() : show())}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-label={T("Uygulamalar")}
                title={T("Uygulamalar")}
                className={cn(
                    "relative grid size-10 shrink-0 place-items-center rounded-full text-foreground/80 hover:text-foreground",
                    ROUND,
                    "rounded-(--ctl-r)",
                    open && "text-foreground",
                )}
            >
                {/* What the panel grows out of and shrinks back into. */}
                {!open && (
                    <motion.span
                        aria-hidden
                        layoutId={id + "-panel"}
                        transition={SPRING}
                        style={{ borderRadius: 20 }}
                        className="absolute inset-0"
                    />
                )}
                <Grip className="size-[18px]" />
            </button>
            {typeof document !== "undefined" &&
                createPortal(
                    <AnimatePresence>
                        {open && (
                            <motion.div
                                ref={panel}
                                key="panel"
                                layoutId={id + "-panel"}
                                transition={SPRING}
                                role="dialog"
                                aria-label={T("Uygulamalar")}
                                data-apps-panel
                                onKeyDown={arrows}
                                style={{ ...pos, borderRadius: 28 }}
                                className="fixed z-[80] overflow-hidden border bg-popover text-popover-foreground shadow-xl shadow-black/20 dark:border-white/[0.1]"
                            >
                                <motion.div
                                    layout="position"
                                    transition={SPRING}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                                    className="max-h-[calc(100dvh-88px)] overflow-y-auto overflow-x-hidden overscroll-contain p-2"
                                >
                                    {addr !== null ? (
                                        <form
                                            onSubmit={(e) => {
                                                e.preventDefault();
                                                const t = addr.trim();
                                                if (!t) return;
                                                close();
                                                onBrowse(t);
                                            }}
                                            className="flex items-center gap-1"
                                        >
                                            <button
                                                type="button"
                                                onClick={() => setAddr(null)}
                                                aria-label={T("Geri")}
                                                title={T("Geri")}
                                                className={cn(END, QUIET)}
                                            >
                                                <ArrowLeft className="size-[18px]" />
                                            </button>
                                            <input
                                                autoFocus
                                                value={addr}
                                                onChange={(e) => setAddr(e.target.value)}
                                                aria-label={T("Adres")}
                                                placeholder={T("Adres yaz ya da ara")}
                                                inputMode="url"
                                                enterKeyHint="go"
                                                autoCapitalize="none"
                                                autoCorrect="off"
                                                autoComplete="off"
                                                spellCheck={false}
                                                className="h-11 min-w-0 flex-1 bg-transparent px-1 text-[16px] caret-brand outline-none placeholder:text-muted-foreground"
                                            />
                                            {addr && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        setAddr("");
                                                        e.currentTarget.form?.querySelector("input")?.focus();
                                                    }}
                                                    aria-label={T("Temizle")}
                                                    className={cn(END, QUIET)}
                                                >
                                                    <X className="size-4" />
                                                </button>
                                            )}
                                            <button
                                                type="submit"
                                                disabled={!addr.trim()}
                                                aria-label={T("Adresi aç")}
                                                title={T("Adresi aç")}
                                                className={cn(
                                                    END,
                                                    "bg-primary text-primary-foreground disabled:opacity-40",
                                                )}
                                            >
                                                <ArrowRight className="size-4" />
                                            </button>
                                        </form>
                                    ) : (
                                        <>
                                            <ul
                                                aria-label={T("Uygulamalar")}
                                                className="relative grid grid-cols-6 gap-1"
                                            >
                                                {[...top, ...rest].map(item)}
                                            </ul>
                                            <motion.div
                                                layout="position"
                                                transition={SPRING}
                                                className="flex items-center justify-between gap-3 pl-3 pt-2"
                                            >
                                                <p className="min-w-0 text-[12.5px] leading-snug text-muted-foreground">
                                                    {edit &&
                                                        (top.length > 1
                                                            ? T(
                                                                  "Sıralamak için sürükle, eklemek ya da çıkarmak için bas",
                                                              )
                                                            : T("Üste eklemek için bas"))}
                                                </p>
                                                <button
                                                    type="button"
                                                    onClick={() => setEdit((e) => !e)}
                                                    aria-pressed={edit}
                                                    data-edit
                                                    className={cn(
                                                        "h-9 shrink-0 rounded-full px-4 text-[13.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand",
                                                        edit
                                                            ? "bg-primary font-medium text-primary-foreground"
                                                            : QUIET,
                                                    )}
                                                >
                                                    {edit ? T("Bitti") : T("Düzenle")}
                                                </button>
                                            </motion.div>
                                        </>
                                    )}
                                </motion.div>
                            </motion.div>
                        )}
                    </AnimatePresence>,
                    document.body,
                )}
        </>
    );
}
