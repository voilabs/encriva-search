import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    Check,
    ChevronLeft,
    ChevronRight,
    Download,
    ExternalLink,
    ImageOff,
    Link2,
    Maximize2,
    X,
} from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ENGINE_NAMES, type Result } from "@/lib/search";
import { clampRatio, justify } from "@/lib/justify";
import { useFocusTrap } from "@/lib/useFocusTrap";
import { SiteIcon } from "@/components/Feeds";
import { cn } from "@/lib/utils";
import { T } from "@/lib/i18n";

const GAP = 12,
    CAPTION = 44;
const site = (r: Result) => r.host.replace(/^www\./, "");

// Pictures come from our own server (/img, /img/full; signed URLs), so the browser never contacts
// the site they are on. On a wide screen the chosen picture opens beside the grid, which stays
// usable; on a narrow one it takes the whole screen.
export default function ImageGrid({
    results,
    newTab,
    href,
    onOpen,
}: {
    results: Result[];
    newTab: boolean;
    href: (u: string) => string;
    onOpen: (r: Result) => void;
}) {
    const [url, setUrl] = useState<string | null>(null);
    const [wide, setWide] = useState(false);
    const [width, setWidth] = useState(0);
    const [seen, setSeen] = useState<Record<string, number>>({}); // ratios learnt from loaded thumbnails
    const [bad, setBad] = useState<Set<string>>(new Set());
    const box = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        const m = matchMedia("(min-width: 1024px)"),
            on = () => setWide(m.matches);
        on();
        m.addEventListener("change", on);
        const o = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
        if (box.current) o.observe(box.current);
        return () => {
            m.removeEventListener("change", on);
            o.disconnect();
        };
    }, []);

    const list = useMemo(() => results.filter((r) => !bad.has(r.url)), [results, bad]);
    const i = url ? list.findIndex((r) => r.url === url) : -1;
    const open = i >= 0 ? list[i] : null;
    const rows = useMemo(
        () =>
            width
                ? justify(
                      list.map((r) => seen[r.url] ?? (r.w && r.h ? r.w / r.h : 1.4)),
                      width,
                      width < 560 ? 150 : 220,
                      GAP,
                  )
                : [],
        [list, seen, width],
    );

    // Ratios arrive one by one; they are applied together, so the rows settle once per batch.
    const learnt = useRef<Record<string, number>>({}),
        timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const learn = useCallback((u: string, r: number) => {
        learnt.current[u] = r;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
            const l = learnt.current;
            learnt.current = {};
            setSeen((s) => ({ ...s, ...l }));
        }, 120);
    }, []);
    useEffect(() => () => clearTimeout(timer.current), []);

    const step = useCallback(
        (d: number) => {
            const n = list[i + d];
            if (n) setUrl(n.url);
        },
        [list, i],
    );
    const close = useCallback(() => setUrl(null), []);
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (
                e.defaultPrevented ||
                e.ctrlKey ||
                e.metaKey ||
                e.altKey ||
                (e.target as HTMLElement).closest?.("input, textarea, select, [role=menu]")
            )
                return;
            if (e.key === "Escape") close();
            else if (e.key === "ArrowRight") step(1);
            else if (e.key === "ArrowLeft") step(-1);
            else return;
            e.preventDefault();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [!!open, step, close]);
    // Opening the panel narrows the grid: keep the chosen picture in sight.
    useEffect(() => {
        if (open && wide)
            box.current
                ?.querySelector(`[data-img="${CSS.escape(open.url)}"]`)
                ?.scrollIntoView({ block: "nearest" });
    }, [url, wide, width]);

    const viewer = open && (
        <Viewer
            key="viewer"
            r={open}
            list={list}
            modal={!wide}
            href={href}
            newTab={newTab}
            onOpen={onOpen}
            onPick={setUrl}
            onClose={close}
            prev={i > 0 ? () => step(-1) : undefined}
            next={i < list.length - 1 ? () => step(1) : undefined}
        />
    );

    return (
        <div className="flex items-start gap-6 pt-2">
            <div ref={box} className="min-w-0 flex-1">
                {rows.map((row) => (
                    <div key={row.from} className="flex" style={{ gap: GAP, marginBottom: 14 }}>
                        {list.slice(row.from, row.to).map((r) => {
                            const w = clampRatio(seen[r.url] ?? (r.w && r.h ? r.w / r.h : 1.4)) * row.h,
                                on = r.url === url;
                            return (
                                // A real link to the page: a plain click opens the viewer here, a middle or Ctrl click and the
                                // browser's own right-click menu (open in a new tab, open or save the picture) work as anywhere.
                                <a
                                    key={r.url}
                                    href={href(r.url)}
                                    target={newTab ? "_blank" : undefined}
                                    rel="noopener noreferrer nofollow"
                                    data-img={r.url}
                                    data-url={r.url}
                                    aria-label={r.title}
                                    aria-current={on || undefined}
                                    onClick={(e) => {
                                        if (
                                            e.button !== 0 ||
                                            e.ctrlKey ||
                                            e.metaKey ||
                                            e.shiftKey ||
                                            e.altKey
                                        ) {
                                            onOpen(r);
                                            return;
                                        }
                                        e.preventDefault();
                                        setUrl(on ? null : r.url);
                                    }}
                                    onAuxClick={() => onOpen(r)}
                                    className="group/i block min-w-0 scroll-mb-6 scroll-mt-40 text-left outline-none"
                                    style={{ width: w, flex: "0 1 auto" }}
                                >
                                    <span
                                        className={cn(
                                            "relative block overflow-hidden rounded-xl bg-muted outline-offset-2 group-focus-visible/i:outline-2 group-focus-visible/i:outline-brand",
                                            on && "outline-2 outline-brand",
                                        )}
                                        style={{ height: row.h }}
                                    >
                                        <img
                                            src={r.thumb}
                                            alt=""
                                            loading="lazy"
                                            decoding="async"
                                            className="size-full object-cover"
                                            onLoad={(e) => {
                                                if (!(r.w && r.h))
                                                    learn(
                                                        r.url,
                                                        e.currentTarget.naturalWidth /
                                                            e.currentTarget.naturalHeight,
                                                    );
                                            }}
                                            onError={() => setBad((b) => new Set(b).add(r.url))}
                                        />
                                        <span className="pointer-events-none absolute inset-0 bg-black/0 transition-colors group-hover/i:bg-black/15" />
                                        {!!(r.w && r.h && r.w > 1) && (
                                            <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[11px] text-white opacity-0 transition-opacity group-hover/i:opacity-100">
                                                {r.w}×{r.h}
                                            </span>
                                        )}
                                    </span>
                                    <span className="block pt-1.5" style={{ height: CAPTION }}>
                                        <span className="block truncate text-[13px] leading-[18px] group-hover/i:underline">
                                            {r.title}
                                        </span>
                                        <span className="flex items-center gap-1.5 text-[12px] leading-[18px] text-muted-foreground">
                                            <SiteIcon host={site(r)} className="size-3.5" />
                                            <span className="truncate">{site(r)}</span>
                                        </span>
                                    </span>
                                </a>
                            );
                        })}
                    </div>
                ))}
            </div>
            {wide ? viewer : viewer && createPortal(viewer, document.body)}
        </div>
    );
}

/** Pictures whose titles share the most words with this one; the same site counts a little. */
function similar(r: Result, list: Result[]): Result[] {
    const words = (s: string) => new Set(s.toLocaleLowerCase("tr").match(/[\p{L}\p{N}]{4,}/gu) ?? []);
    const own = words(r.title);
    return list
        .filter((x) => x.url !== r.url)
        .map((x, i) => ({
            x,
            s:
                [...words(x.title)].filter((w) => own.has(w)).length +
                (x.host === r.host ? 0.5 : 0) -
                i / 1000,
        }))
        .filter((x) => x.s >= 1)
        .sort((a, b) => b.s - a.s)
        .slice(0, 6)
        .map((x) => x.x);
}

const ICON_BTN =
    "grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-30 pointer-coarse:size-10 [&_svg]:size-[18px]";
const ACT =
    "flex h-10 items-center justify-center gap-2 rounded-xl px-3.5 text-sm transition-colors [&_svg]:size-4";
const ACT_SOFT = cn(
    ACT,
    "bg-foreground/[0.06] hover:bg-foreground/[0.1] dark:bg-white/[0.08] dark:hover:bg-white/[0.13]",
);

function Viewer({
    r,
    list,
    modal,
    href,
    newTab,
    onOpen,
    onPick,
    onClose,
    prev,
    next,
}: {
    r: Result;
    list: Result[];
    modal: boolean;
    href: (u: string) => string;
    newTab: boolean;
    onOpen: (r: Result) => void;
    onPick: (u: string) => void;
    onClose: () => void;
    prev?: () => void;
    next?: () => void;
}) {
    const root = useRef<HTMLElement>(null),
        body = useRef<HTMLDivElement>(null),
        touch = useRef<{ x: number; y: number } | null>(null);
    const [full, setFull] = useState<{ url: string; ok: boolean; w: number; h: number } | null>(null); // the original, once it arrived or failed
    const [copied, setCopied] = useState(false);
    const [top, setTop] = useState(0);
    useFocusTrap(true, root, modal);
    useEffect(() => {
        if (!modal) {
            setTop(document.querySelector("header")?.getBoundingClientRect().height ?? 0);
            return;
        }
        root.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
        const el = document.documentElement,
            was = el.style.overflow;
        el.style.overflow = "hidden";
        return () => {
            el.style.overflow = was;
        };
    }, [modal]);
    useEffect(() => {
        body.current?.scrollTo(0, 0);
        setCopied(false);
    }, [r.url]);

    const got = full?.url === r.url ? full : null;
    const w = got?.ok ? got.w : r.w && r.w > 1 ? r.w : 0,
        h = got?.ok ? got.h : (r.h ?? 0);
    const ratio = w && h ? w / h : undefined;
    const more = useMemo(() => similar(r, list), [r, list]);
    const go = {
        href: href(r.url),
        target: newTab ? "_blank" : undefined,
        rel: "noopener noreferrer nofollow",
        onClick: () => onOpen(r),
    };
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(r.url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
        } catch {
            /* clipboard refused */
        }
    };

    return (
        <section
            ref={root}
            role={modal ? "dialog" : "region"}
            aria-modal={modal || undefined}
            aria-label={r.title}
            className={cn(
                "flex flex-col bg-background",
                modal
                    ? "fixed inset-0 z-[80] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
                    : "sticky w-[42%] max-w-[560px] shrink-0 overflow-hidden rounded-3xl bg-card",
            )}
            style={modal ? undefined : { top: top + 16, height: `calc(100dvh - ${top + 32}px)` }}
        >
            <div className="flex shrink-0 items-center gap-1 px-3 py-2.5 sm:px-4">
                <SiteIcon host={site(r)} className="mr-1.5 size-5" />
                <span className="min-w-0 flex-1 truncate text-sm">{site(r)}</span>
                <button
                    type="button"
                    className={ICON_BTN}
                    disabled={!prev}
                    onClick={prev}
                    aria-label={T("Önceki görsel")}
                >
                    <ChevronLeft />
                </button>
                <button
                    type="button"
                    className={ICON_BTN}
                    disabled={!next}
                    onClick={next}
                    aria-label={T("Sonraki görsel")}
                >
                    <ChevronRight />
                </button>
                <button type="button" className={ICON_BTN} onClick={onClose} aria-label={T("Kapat")}>
                    <X />
                </button>
            </div>
            <ScrollArea
                viewportRef={body}
                className="flex-1"
                viewportClassName="px-3 pb-6 sm:px-4"
                barClassName="mb-6"
            >
                <a
                    {...go}
                    aria-label={T("Sayfaya git")}
                    className="grid place-items-center overflow-hidden rounded-2xl bg-muted"
                    onTouchStart={(e) => {
                        touch.current =
                            e.touches.length === 1
                                ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
                                : null;
                    }}
                    onTouchEnd={(e) => {
                        const t = touch.current,
                            c = e.changedTouches[0];
                        touch.current = null;
                        if (
                            !t ||
                            Math.abs(c.clientX - t.x) < 50 ||
                            Math.abs(c.clientX - t.x) < Math.abs(c.clientY - t.y) * 1.5
                        )
                            return;
                        e.preventDefault();
                        (c.clientX < t.x ? next : prev)?.();
                    }}
                >
                    <span
                        className="relative block max-h-[62dvh] max-w-full"
                        style={
                            ratio
                                ? { aspectRatio: ratio, width: `min(100%, calc(62dvh * ${ratio}))` }
                                : undefined
                        }
                    >
                        <Still
                            key={"t" + r.url}
                            src={r.thumb}
                            alt={r.title}
                            className={cn(
                                "object-contain",
                                ratio ? "size-full" : "max-h-[62dvh] min-w-[60%]",
                            )}
                        />
                        {r.full && (
                            <img
                                key={r.url}
                                src={r.full}
                                alt=""
                                decoding="async"
                                onLoad={(e) =>
                                    setFull({
                                        url: r.url,
                                        ok: true,
                                        w: e.currentTarget.naturalWidth,
                                        h: e.currentTarget.naturalHeight,
                                    })
                                }
                                onError={() => setFull({ url: r.url, ok: false, w: 0, h: 0 })}
                                className={cn(
                                    "absolute inset-0 size-full object-contain transition-opacity duration-200",
                                    got?.ok ? "opacity-100" : "opacity-0",
                                )}
                            />
                        )}
                        {r.full && !got && (
                            <span className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-white/20">
                                <span className="block h-full w-1/3 animate-pulse bg-brand" />
                            </span>
                        )}
                    </span>
                </a>
                <h2 className="mt-4 text-[17px] font-medium leading-snug [overflow-wrap:anywhere]">
                    <a {...go} className="hover:underline">
                        {r.title}
                    </a>
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                    {[
                        w && h ? `${w} × ${h}` : "",
                        r.content,
                        r.engines.map((e) => ENGINE_NAMES[e] ?? e).join(", "),
                    ]
                        .filter(Boolean)
                        .join(" · ")}
                </p>
                {got && !got.ok && (
                    <p className="mt-1.5 text-[13px] text-muted-foreground">
                        {T("Asıl görsel alınamadı, önizleme gösteriliyor")}
                    </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                    <a
                        {...go}
                        className={cn(ACT, "flex-1 bg-brand font-medium text-brand-ink hover:bg-brand/90")}
                    >
                        <ExternalLink />
                        {T("Sayfaya git")}
                    </a>
                    {got?.ok && (
                        <a href={r.full} download={fileName(r)} className={ACT_SOFT}>
                            <Download />
                            {T("İndir")}
                        </a>
                    )}
                    {got?.ok && (
                        <a
                            href={r.full}
                            target="_blank"
                            rel="noopener"
                            aria-label={T("Tam boyut görsel")}
                            title={T("Tam boyut görsel")}
                            className={cn(ACT_SOFT, "w-10 px-0")}
                        >
                            <Maximize2 />
                        </a>
                    )}
                    <button
                        type="button"
                        onClick={copy}
                        aria-label={copied ? T("Kopyalandı") : T("Bağlantıyı kopyala")}
                        title={copied ? T("Kopyalandı") : T("Bağlantıyı kopyala")}
                        className={cn(ACT_SOFT, "w-10 px-0")}
                    >
                        {copied ? <Check /> : <Link2 />}
                    </button>
                </div>
                {more.length >= 3 && (
                    <div className="mt-7">
                        <h3 className="mb-3 text-[15px] font-medium">{T("Benzer görseller")}</h3>
                        <ul className="grid grid-cols-3 gap-2">
                            {more.map((x) => (
                                <li key={x.url}>
                                    <button
                                        type="button"
                                        onClick={() => onPick(x.url)}
                                        aria-label={x.title}
                                        title={x.title}
                                        className="block aspect-square w-full overflow-hidden rounded-xl bg-muted"
                                    >
                                        <Still
                                            src={x.thumb}
                                            alt=""
                                            className="size-full object-cover transition-opacity hover:opacity-85"
                                        />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </ScrollArea>
        </section>
    );
}

const fileName = (r: Result) => {
    const ext = /\.(jpe?g|png|gif|webp|avif)(?:$|\?)/i.exec(r.img ?? "")?.[1] ?? "jpg";
    return `${
        r.title
            .replace(/[^\p{L}\p{N} _-]/gu, "")
            .trim()
            .slice(0, 60) || "gorsel"
    }.${ext.toLowerCase()}`;
};

function Still({ src, alt, className }: { src?: string; alt: string; className: string }) {
    const [err, setErr] = useState(false);
    if (!src || err)
        return (
            <span className="grid size-full min-h-24 place-items-center text-muted-foreground">
                <ImageOff className="size-6" />
            </span>
        );
    return <img src={src} alt={alt} decoding="async" onError={() => setErr(true)} className={className} />;
}

/** Placeholder rows while the first pictures are on their way. */
export function ImageSkeleton() {
    return (
        <div className="flex flex-col gap-3.5 pt-2" aria-hidden>
            {[
                [3, 4, 2, 4],
                [4, 2, 4, 3],
                [2, 4, 3, 4],
            ].map((row, i) => (
                <div key={i} className="flex gap-3">
                    {row.map((n, k) => (
                        <div
                            key={k}
                            className={cn(
                                "h-[150px] animate-pulse rounded-xl bg-muted sm:h-[220px]",
                                k === 3 && "hidden sm:block",
                            )}
                            style={{ flex: n }}
                        />
                    ))}
                </div>
            ))}
        </div>
    );
}
