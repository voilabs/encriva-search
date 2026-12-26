// News and social strips: on the web tab between the results, and the clips on top of the social tab.
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Clapperboard, Newspaper, Play } from "lucide-react";
import { favicon, type Result } from "@/lib/search";
import { newsMeta, platformOf, PLATFORMS } from "@/lib/strips";
import { isVideo } from "@/lib/media";
import { cn } from "@/lib/utils";
import { T, locale } from "@/lib/i18n";

type Common = {
    items: Result[];
    href: (u: string) => string;
    newTab: boolean;
    onOpen: (r: Result) => void;
    onAll?: () => void;
};
const link = (p: Common, r: Result) => ({
    href: p.href(r.url),
    target: p.newTab ? "_blank" : undefined,
    rel: "noopener noreferrer nofollow",
    onClick: () => p.onOpen(r),
    onAuxClick: () => p.onOpen(r),
});

function Head({
    icon,
    title,
    onAll,
    children,
}: {
    icon: React.ReactNode;
    title: string;
    onAll?: () => void;
    children?: React.ReactNode;
}) {
    return (
        <div className="flex min-h-8 items-center gap-2 pb-3 [&_svg]:size-4">
            <span className="text-muted-foreground">{icon}</span>
            <h2 className="text-[15px] font-medium">{title}</h2>
            {onAll && (
                <button
                    type="button"
                    onClick={onAll}
                    className="ml-1 flex items-center gap-0.5 text-[13px] text-link hover:underline pointer-coarse:py-2"
                >
                    {T("Tümü")}
                    <ChevronRight className="!size-3.5" />
                </button>
            )}
            {children}
        </div>
    );
}

/** Small site icon through our own proxy; takes no room when there is none. */
export function SiteIcon({ host, className }: { host: string; className?: string }) {
    const [bad, setBad] = useState<string>();
    return bad === host ? null : (
        <img
            src={favicon(host)}
            alt=""
            width={16}
            height={16}
            loading="lazy"
            decoding="async"
            onError={() => setBad(host)}
            className={cn("shrink-0 rounded", className)}
        />
    );
}

const ago = (d?: string) => {
    if (!d) return "";
    const days = Math.max(0, Math.floor((Date.now() - Date.parse(d)) / 864e5));
    return new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(-days, "day");
};

export function NewsStrip(p: Common) {
    return (
        <section aria-label={T("Haberler")}>
            <Head icon={<Newspaper />} title={T("Haberler")} onAll={p.onAll} />
            <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {p.items.map((r) => {
                    const m = newsMeta(r);
                    return (
                        <li key={r.url} className="min-w-0">
                            <a {...link(p, r)} className="group flex items-start gap-3.5">
                                <span className="min-w-0 flex-1">
                                    <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                                        <img
                                            src={favicon(r.host.replace(/^www\./, ""))}
                                            alt=""
                                            width={16}
                                            height={16}
                                            loading="lazy"
                                            onError={(e) => {
                                                e.currentTarget.style.display = "none";
                                            }}
                                            className="size-4 shrink-0 rounded"
                                        />
                                        <span className="truncate">{m.source}</span>
                                        {m.date && <span className="shrink-0">· {ago(m.date)}</span>}
                                    </span>
                                    <span className="mt-1 line-clamp-3 text-[15px] leading-snug text-link group-visited:text-link-visited group-hover:underline">
                                        {r.title}
                                    </span>
                                </span>
                                <Pic src={r.thumb} className="size-[76px] rounded-xl" />
                            </a>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

/** A picture that takes no room when it does not load. */
function Pic({ src, className }: { src?: string; className: string }) {
    const [ok, setOk] = useState(true);
    return src && ok ? (
        <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setOk(false)}
            className={cn("shrink-0 bg-muted object-cover", className)}
        />
    ) : null;
}

export function ClipStrip(p: Common & { title: string }) {
    const box = useRef<HTMLUListElement>(null);
    const [edge, setEdge] = useState({ l: false, r: false });
    const measure = () => {
        const b = box.current;
        if (b) setEdge({ l: b.scrollLeft > 4, r: b.scrollLeft + b.clientWidth < b.scrollWidth - 4 });
    };
    useEffect(() => {
        measure();
        const o = new ResizeObserver(measure);
        if (box.current) o.observe(box.current);
        return () => o.disconnect();
    }, [p.items.length]);
    const go = (d: number) =>
        box.current?.scrollBy({ left: d * box.current.clientWidth * 0.8, behavior: "smooth" });
    const arrow =
        "grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-30";
    return (
        <section aria-label={p.title}>
            <Head icon={<Clapperboard />} title={p.title} onAll={p.onAll}>
                {(edge.l || edge.r) && (
                    <span className="ml-auto hidden gap-1 sm:flex">
                        <button
                            type="button"
                            aria-label={T("Geri kaydır")}
                            disabled={!edge.l}
                            onClick={() => go(-1)}
                            className={arrow}
                        >
                            <ChevronLeft />
                        </button>
                        <button
                            type="button"
                            aria-label={T("İleri kaydır")}
                            disabled={!edge.r}
                            onClick={() => go(1)}
                            className={arrow}
                        >
                            <ChevronRight />
                        </button>
                    </span>
                )}
            </Head>
            <ul
                ref={box}
                onScroll={measure}
                className="flex snap-x gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
                {p.items.map((r) => (
                    <Clip key={r.url} r={r} p={p} />
                ))}
            </ul>
        </section>
    );
}

function Clip({ r, p }: { r: Result; p: Common }) {
    const [ok, setOk] = useState(true);
    const pf = PLATFORMS.find((x) => x.id === platformOf(r));
    if (!ok) return null; // a tile without its picture says nothing
    return (
        <li className="w-[148px] shrink-0 snap-start">
            <a {...link(p, r)} className="group block">
                <span className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-muted">
                    <img
                        src={r.thumb}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        onError={() => setOk(false)}
                        className="size-full object-cover"
                    />
                    {isVideo(r) && (
                        <span className="absolute left-2 top-2 grid size-6 place-items-center rounded-full bg-black/60">
                            <Play className="size-3 fill-white text-white" />
                        </span>
                    )}
                    {r.length && (
                        <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[11px] text-white">
                            {r.length}
                        </span>
                    )}
                </span>
                <span className="mt-2 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                    <img
                        src={favicon(pf?.host ?? r.host.replace(/^www\./, ""))}
                        alt=""
                        width={16}
                        height={16}
                        loading="lazy"
                        onError={(e) => {
                            e.currentTarget.style.display = "none";
                        }}
                        className="size-4 shrink-0 rounded"
                    />
                    <span className="truncate">{pf?.name ?? r.host}</span>
                </span>
                <span className="mt-0.5 line-clamp-2 text-[13.5px] leading-snug group-hover:underline">
                    {r.title}
                </span>
            </a>
        </li>
    );
}

/** Platform filter of the social tab. Only platforms that have results are offered. */
export function PlatformBar({
    results,
    value,
    onChange,
}: {
    results: Result[];
    value: string;
    onChange: (id: string) => void;
}) {
    const n = new Map<string, number>();
    for (const r of results) {
        const p = platformOf(r);
        n.set(p, (n.get(p) ?? 0) + 1);
    }
    const list = [
        { id: "", name: T("Tümü"), host: "" },
        ...PLATFORMS.filter((p) => n.has(p.id) || p.id === value),
        ...(n.has("other") ? [{ id: "other", name: T("Diğer"), host: "" }] : []),
    ];
    return (
        <div
            role="group"
            aria-label={T("Platform")}
            className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
            {list.map((p) => (
                <button
                    key={p.id}
                    type="button"
                    aria-pressed={value === p.id}
                    onClick={() => onChange(p.id)}
                    className={cn(
                        "flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13.5px] transition-colors",
                        value === p.id
                            ? "bg-brand/15 text-foreground ring-1 ring-inset ring-brand/40"
                            : "bg-foreground/[0.045] text-foreground/80 hover:bg-foreground/[0.08] dark:bg-white/[0.06] dark:hover:bg-white/[0.1]",
                    )}
                >
                    {p.host && (
                        <img
                            src={favicon(p.host)}
                            alt=""
                            width={16}
                            height={16}
                            onError={(e) => {
                                e.currentTarget.style.display = "none";
                            }}
                            className="size-4 rounded"
                        />
                    )}
                    {p.name}
                    {p.id && (
                        <span className="text-[12px] tabular-nums text-muted-foreground">
                            {n.get(p.id) ?? 0}
                        </span>
                    )}
                </button>
            ))}
        </div>
    );
}
