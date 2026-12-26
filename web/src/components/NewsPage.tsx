// The news tab: one lead story, a few beside it, then the rest as a list, or everything by time.
import { useMemo, useState } from "react";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import type { Result } from "@/lib/search";
import {
    byFresh,
    canLead,
    newsInfo,
    periodOf,
    stories,
    type NewsInfo,
    type Period,
    type Story,
} from "@/lib/news";
import { SiteIcon } from "@/components/Feeds";
import { useBy } from "@/lib/layout";
import { PIECES, SEG } from "@/lib/surface";
import { cn } from "@/lib/utils";
import { T, TX, locale } from "@/lib/i18n";

interface Props {
    items: Result[];
    href: (u: string) => string;
    newTab: boolean;
    selected: string | null;
    onOpen: (r: Result) => void;
    onMenu: (r: Result, from: HTMLElement) => void;
}
const PERIODS: [Period, string][] = [
    ["today", TX("Bugün")],
    ["yesterday", TX("Dün")],
    ["week", TX("Bu hafta")],
    ["month", TX("Bu ay")],
    ["older", TX("Daha eski")],
];

function when(i: NewsInfo) {
    if (i.at === undefined) return "";
    const mins = Math.max(0, (Date.now() - i.at) / 6e4),
        f = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
    if (i.exact && mins < 60) return f.format(-Math.max(1, Math.round(mins)), "minute");
    if (i.exact && mins < 24 * 60) return f.format(-Math.round(mins / 60), "hour");
    const days = Math.floor(mins / 1440);
    return days < 7
        ? f.format(-days, "day")
        : new Date(i.at).toLocaleDateString(locale(), {
              day: "numeric",
              month: "short",
              ...(days > 300 && { year: "numeric" }),
          });
}

const BOX = cn(SEG, "mb-4 rounded-3xl p-4 sm:p-6"),
    TILES = cn(PIECES, "[&>li]:p-4 sm:[&>li]:px-6 sm:[&>li]:py-5");

export default function NewsPage(p: Props) {
    const by = useBy();
    const [sort, setSort] = useState<"top" | "new">("top");
    const all = useMemo(() => byFresh(stories(p.items)), [p.items]);
    const { lead, side, rest } = useMemo(() => {
        const at = all.slice(0, 8).findIndex((s) => canLead(s));
        if (at < 0 || all.length < 5) return { lead: null, side: [], rest: all };
        const others = all.filter((_, i) => i !== at),
            side = others.filter((s) => canLead(s)).slice(0, 3);
        return { lead: all[at], side, rest: others.filter((s) => !side.includes(s)) };
    }, [all]);
    const groups = useMemo(() => {
        const sorted = [...all].sort((a, b) => (b.info.at ?? 0) - (a.info.at ?? 0));
        return PERIODS.map(([id, label]) => ({
            id,
            label,
            list: sorted.filter((s) => periodOf(s.info.at) === id),
        })).filter((g) => g.list.length);
    }, [all]);

    return (
        <div className="@container pt-2">
            <div
                role="group"
                aria-label={T("Sıralama")}
                className="mb-5 flex w-fit gap-1 rounded-full bg-foreground/[0.045] p-1 dark:bg-white/[0.06]"
            >
                {(
                    [
                        ["top", T("Öne çıkanlar")],
                        ["new", T("En yeniler")],
                    ] as const
                ).map(([id, label]) => (
                    <button
                        key={id}
                        type="button"
                        aria-pressed={sort === id}
                        onClick={() => setSort(id)}
                        className={cn(
                            "h-8 rounded-full px-3.5 text-[13.5px] transition-colors pointer-coarse:h-9",
                            sort === id
                                ? "bg-background shadow-sm dark:bg-white/[0.13]"
                                : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {sort === "top" ? (
                <>
                    {lead && (
                        <div
                            className={cn(
                                "grid gap-x-10 gap-y-7 @3xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]",
                                by("mb-8 border-b border-border/70 pb-8", BOX),
                            )}
                        >
                            <Lead s={lead} p={p} />
                            {side.length > 0 && (
                                <ul className="flex flex-col divide-y divide-border/70 [&>li]:py-5 [&>li:first-child]:pt-0 [&>li:last-child]:pb-0">
                                    {side.map((s) => (
                                        <Item key={s.main.url} s={s} p={p} />
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                    <List list={rest} p={p} />
                </>
            ) : (
                groups.map((g) => (
                    <section key={g.id} aria-label={T(g.label)} className="mb-9">
                        <h2 className="mb-4 text-[17px] font-medium">{T(g.label)}</h2>
                        <List list={g.list} p={p} />
                    </section>
                ))
            )}
        </div>
    );
}

const List = ({ list, p }: { list: Story[]; p: Props }) => {
    const by = useBy();
    return (
        <ul
            className={cn(
                "max-w-[760px]",
                by("flex flex-col divide-y divide-border/70 [&>li]:py-5 [&>li:first-child]:pt-0", TILES),
            )}
        >
            {list.map((s) => (
                <Item key={s.main.url} s={s} p={p} row />
            ))}
        </ul>
    );
};

const anchor = (r: Result, p: Props) => ({
    href: p.href(r.url),
    target: p.newTab ? "_blank" : undefined,
    rel: "noopener noreferrer nofollow",
    onClick: () => p.onOpen(r),
    onAuxClick: () => p.onOpen(r),
});

function Meta({ s, p }: { s: Story; p: Props }) {
    return (
        <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-muted-foreground">
            <SiteIcon host={s.main.host.replace(/^www\./, "")} className="size-4" />
            <span className="truncate">{s.info.source}</span>
            {s.info.at !== undefined && (
                <time dateTime={new Date(s.info.at).toISOString()} className="shrink-0">
                    · {when(s.info)}
                </time>
            )}
            <button
                type="button"
                aria-label={T("Site işlemleri")}
                aria-haspopup="menu"
                onClick={(e) => p.onMenu(s.main, e.currentTarget)}
                className="-my-1.5 ml-auto grid size-7 shrink-0 place-items-center rounded-lg transition-colors hover:bg-foreground/[0.08] hover:text-foreground pointer-coarse:size-9"
            >
                <MoreHorizontal className="size-4" />
            </button>
        </span>
    );
}

function Pic({ src, className }: { src?: string; className: string }) {
    const [bad, setBad] = useState<string>();
    return src && bad !== src ? (
        <span className={cn("block shrink-0 overflow-hidden bg-muted", className)}>
            <img
                src={src}
                alt=""
                loading="lazy"
                decoding="async"
                onError={() => setBad(src)}
                className="size-full object-cover"
            />
        </span>
    ) : null;
}

function Lead({ s, p }: { s: Story; p: Props }) {
    return (
        <article
            data-url={s.main.url}
            className={cn(
                "min-w-0",
                p.selected === s.main.url && "rounded-lg outline-2 outline-offset-8 outline-brand/70",
            )}
        >
            <a {...anchor(s.main, p)} tabIndex={-1} aria-hidden>
                <Pic src={s.main.thumb} className="mb-4 aspect-[16/9] w-full rounded-2xl" />
            </a>
            <Meta s={s} p={p} />
            <h2 className="mt-2 text-[22px] font-medium leading-tight [overflow-wrap:anywhere] @lg:text-[27px]">
                <a {...anchor(s.main, p)} className="text-link visited:text-link-visited hover:underline">
                    {s.main.title}
                </a>
            </h2>
            {s.info.text && (
                <p className="mt-2 line-clamp-3 text-[15px] leading-relaxed text-foreground/75">
                    {s.info.text}
                </p>
            )}
            <Others s={s} p={p} />
        </article>
    );
}

/** A headline with a small picture: beside the lead, or as a full-width row of the list. */
function Item({ s, p, row }: { s: Story; p: Props; row?: boolean }) {
    return (
        <li
            data-url={s.main.url}
            className={cn(
                "min-w-0",
                p.selected === s.main.url && "rounded-lg outline-2 outline-offset-8 outline-brand/70",
            )}
        >
            <Meta s={s} p={p} />
            <div className={cn("mt-1.5 flex items-start gap-4", row && "@3xl:gap-8")}>
                <div className="min-w-0 flex-1">
                    <h3
                        className={cn(
                            "line-clamp-3 text-[16.5px] leading-snug [overflow-wrap:anywhere]",
                            row && "@3xl:text-[18.5px]",
                        )}
                    >
                        <a
                            {...anchor(s.main, p)}
                            className="text-link visited:text-link-visited hover:underline"
                        >
                            {s.main.title}
                        </a>
                    </h3>
                    {row && s.info.text && (
                        <p className="mt-1.5 line-clamp-2 max-w-[75ch] text-[13.5px] leading-relaxed text-muted-foreground @3xl:text-[14.5px]">
                            {s.info.text}
                        </p>
                    )}
                </div>
                <a {...anchor(s.main, p)} tabIndex={-1} aria-hidden className="contents">
                    <Pic
                        src={s.main.thumb}
                        className={cn(
                            "h-[76px] w-[104px] rounded-xl @lg:h-[84px] @lg:w-[124px]",
                            row && "@3xl:h-[100px] @3xl:w-[168px]",
                        )}
                    />
                </a>
            </div>
            <Others s={s} p={p} />
        </li>
    );
}

/** The same story elsewhere, folded. */
function Others({ s, p }: { s: Story; p: Props }) {
    const [open, setOpen] = useState(false);
    if (!s.others.length) return null;
    return (
        <div className="mt-2">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
                className="flex items-center gap-1 text-[13px] text-link hover:underline pointer-coarse:py-1.5"
            >
                {T("{n} kaynakta daha", { n: s.others.length })}
                <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
            </button>
            {open && (
                <ul className="mt-1.5 flex flex-col gap-2 border-l border-border pl-3">
                    {s.others.map((r) => {
                        const i = newsInfo(r);
                        return (
                            <li key={r.url} className="min-w-0">
                                <a
                                    {...anchor(r, p)}
                                    className="block truncate text-[14px] text-link visited:text-link-visited hover:underline"
                                >
                                    {r.title}
                                </a>
                                <span className="text-[12px] text-muted-foreground">
                                    {[i.source, when(i)].filter(Boolean).join(" · ")}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

export function NewsSkeleton() {
    const b = "animate-pulse rounded-lg bg-muted";
    return (
        <div className="@container pt-2" aria-hidden>
            <div className="grid gap-10 @3xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <div>
                    <div className={cn(b, "aspect-[16/9] !rounded-2xl")} />
                    <div className={cn(b, "mt-4 h-6 w-4/5")} />
                    <div className={cn(b, "mt-3 h-3 w-3/5")} />
                </div>
                <div className="flex flex-col gap-7">
                    {[0, 1, 2].map((i) => (
                        <div key={i} className="flex gap-4">
                            <div className="flex-1">
                                <div className={cn(b, "h-3 w-24")} />
                                <div className={cn(b, "mt-3 h-4")} />
                                <div className={cn(b, "mt-2 h-4 w-2/3")} />
                            </div>
                            <div className={cn(b, "h-[84px] w-[124px] !rounded-xl")} />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
