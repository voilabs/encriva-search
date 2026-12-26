import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ChevronDown, Globe, Search, Star } from "lucide-react";
import { favicon, wikiUrl, type Panel, type Sug, type WikiSummary } from "@/lib/search";
import { T, num, uiLang } from "@/lib/i18n";
import { ICON, ICON_IMG, ICON_ON, SEG, SEG_HOVER, STACK } from "@/lib/surface";
import { cn } from "@/lib/utils";
import { Thumb } from "@/components/Thumb";
export { Thumb };

const EASE = [0.23, 1, 0.32, 1] as const;
// Yahoo, and Brave for many topics, label facts in English; the common ones read naturally in a Turkish interface.
const FACT_TR: Record<string, string> = {
    "founder(s)": "Kurucu",
    founder: "Kurucu",
    founders: "Kurucular",
    founded: "Kuruluş",
    established: "Kuruluş",
    employees: "Çalışan sayısı",
    "number of employees": "Çalışan sayısı",
    "parent organization": "Bağlı olduğu şirket",
    parent: "Bağlı olduğu şirket",
    owner: "Sahibi",
    headquarters: "Genel merkez",
    industry: "Sektör",
    ceo: "CEO",
    "key people": "Önemli kişiler",
    products: "Ürünler",
    revenue: "Gelir",
    born: "Doğum",
    died: "Ölüm",
    age: "Yaş",
    height: "Boy",
    spouse: "Eşi",
    "spouse(s)": "Eşi",
    children: "Çocukları",
    parents: "Anne ve babası",
    education: "Eğitim",
    occupation: "Meslek",
    occupations: "Meslek",
    nationality: "Uyruk",
    citizenship: "Vatandaşlık",
    "years active": "Etkin yıllar",
    "net worth": "Serveti",
    country: "Ülke",
    region: "Bölge",
    province: "İl",
    capital: "Başkent",
    population: "Nüfus",
    area: "Yüzölçümü",
    mayor: "Belediye başkanı",
    governor: "Vali",
    currency: "Para birimi",
    "time zone": "Saat dilimi",
    elevation: "Rakım",
    languages: "Diller",
    "official languages": "Resmî diller",
    "release date": "Çıkış tarihi",
    released: "Çıkış",
    director: "Yönetmen",
    "directed by": "Yönetmen",
    starring: "Oyuncular",
    genre: "Tür",
    genres: "Tür",
    author: "Yazar",
    publisher: "Yayıncı",
    developer: "Geliştirici",
    "developer(s)": "Geliştirici",
    "running time": "Süre",
    license: "Lisans",
    "written in": "Yazıldığı dil",
    "stable release": "Kararlı sürüm",
};
const label = (k: string) => (uiLang() === "tr" && FACT_TR[k.toLowerCase()]) || k;

type Props = {
    p: Panel;
    wiki?: string;
    ready?: WikiSummary;
    related: Sug[];
    href: (u: string) => string;
    newTab: boolean;
    onSearch: (q: string) => void;
};
const SHORT = 4; // facts before "show more"

/** Everything beside the results: the entity card, similar things and related searches. */
export default function SidePanel({ p: found, wiki, ready, related, href, newTab, onSearch }: Props) {
    const [all, setAll] = useState(false);
    const [open, setOpen] = useState(false); // under lg the card sits above the results, folded to its head
    const fold = !open && "max-lg:hidden";
    const [imgOk, setImgOk] = useState(true);
    const [w, setW] = useState<{
        title: string;
        desc: string;
        extract: string;
        url: string;
        thumb?: string;
    } | null>(null);
    // Sometimes only a thin panel arrives; the Wikipedia article among the results fills what is missing.
    const thin = !found.img || found.extract.length < 120;
    // The search stream usually brings the summary already; only then is it asked for separately.
    useEffect(() => {
        if (!wiki || !thin || ready) return;
        const ac = new AbortController();
        fetch(wikiUrl(wiki), { signal: ac.signal })
            .then((r) => r.json())
            .then((j) => {
                if (!j.none) setW(j);
            })
            .catch(() => {});
        return () => ac.abort();
    }, [wiki, thin, ready]);
    const p = merge(found, thin ? (ready ?? w) : w);
    const link = { target: newTab ? "_blank" : undefined, rel: "noopener noreferrer nofollow" };
    const facts = all ? p.facts : p.facts.slice(0, SHORT);
    const site = (() => {
        try {
            return new URL(p.site!).hostname.replace(/^www\./, "");
        } catch {
            return "";
        }
    })();
    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="flex flex-col gap-9"
        >
            <div>
                <section
                    aria-label={T("Bilgi paneli")}
                    className={cn(STACK, !open && "max-lg:[&>*:first-child]:rounded-3xl")}
                >
                    <div
                        className={cn(SEG, "flex items-start gap-5 p-5", !open && "max-lg:gap-4 max-lg:p-4")}
                    >
                        <div className="min-w-0 flex-1 pt-0.5">
                            <h2 className="font-display text-[21px] font-semibold leading-[1.15] tracking-tight [overflow-wrap:anywhere] lg:text-[26px]">
                                {p.title}
                            </h2>
                            {p.desc && (
                                <p
                                    className={cn(
                                        "mt-1.5 text-[15px] leading-normal text-muted-foreground",
                                        !open && "max-lg:mt-1 max-lg:line-clamp-2 max-lg:text-[14px]",
                                    )}
                                >
                                    {p.desc.charAt(0).toLocaleUpperCase(uiLang()) + p.desc.slice(1)}
                                </p>
                            )}
                            {site && (
                                <a
                                    href={href(p.site!)}
                                    {...link}
                                    className={cn(
                                        "mt-2.5 flex w-fit max-w-full items-center gap-2 text-[15px] text-link hover:underline",
                                        fold,
                                    )}
                                >
                                    <Globe className="size-4 shrink-0 text-muted-foreground" />
                                    <span className="truncate">{site}</span>
                                </a>
                            )}
                            <button
                                type="button"
                                aria-expanded={open}
                                onClick={() => setOpen((v) => !v)}
                                className="-mb-2 flex h-10 items-center gap-1 text-[14px] text-link hover:underline lg:hidden"
                            >
                                {open ? T("Daha az göster") : T("Detaylar")}
                                <ChevronDown
                                    className={cn("size-4 transition-transform", open && "rotate-180")}
                                />
                            </button>
                        </div>
                        {p.img && imgOk && (
                            <span
                                className={cn(
                                    "grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl lg:size-16 xl:size-24",
                                    !open && "max-lg:size-[72px]",
                                    p.logo ? "bg-white p-2.5" : "bg-muted",
                                )}
                            >
                                <img
                                    src={p.img}
                                    alt=""
                                    onError={() => setImgOk(false)}
                                    className={cn(
                                        "size-full",
                                        p.logo ? "object-contain" : "object-cover object-top",
                                    )}
                                />
                            </span>
                        )}
                    </div>
                    {p.extract && (
                        <p className={cn(SEG, "p-5 text-[15px] leading-[1.7] text-foreground/85", fold)}>
                            {p.extract}{" "}
                            {p.url && (
                                <a
                                    href={href(p.url)}
                                    {...link}
                                    className="whitespace-nowrap text-link hover:underline"
                                >
                                    {p.source || T("Devamını oku")}
                                </a>
                            )}
                        </p>
                    )}
                    {facts.map((f, i) => (
                        <dl
                            key={f.k + i}
                            className={cn(
                                SEG,
                                "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 px-5 py-3.5 text-[14.5px] leading-normal lg:grid-cols-1 lg:gap-1 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:gap-4",
                                fold,
                            )}
                        >
                            <dt className="text-muted-foreground [overflow-wrap:anywhere]">{label(f.k)}</dt>
                            <dd className={cn("[overflow-wrap:anywhere]", !all && "line-clamp-2")}>
                                {f.v.map((x, k) =>
                                    x.q && x.t.length > 2 ? (
                                        <button
                                            key={k}
                                            type="button"
                                            onClick={() => onSearch(x.t)}
                                            className="inline text-left text-link hover:underline"
                                        >
                                            {x.t}
                                        </button>
                                    ) : (
                                        <span key={k}>{x.t}</span>
                                    ),
                                )}
                            </dd>
                        </dl>
                    ))}
                    {p.facts.length > SHORT && (
                        <button
                            type="button"
                            aria-expanded={all}
                            onClick={() => setAll((v) => !v)}
                            className={cn(
                                SEG,
                                SEG_HOVER,
                                "flex h-12 w-full items-center justify-center gap-1.5 text-sm text-muted-foreground hover:text-foreground",
                                fold,
                            )}
                        >
                            {all ? T("Daha az göster") : T("Daha fazla göster")}
                            <ChevronDown className={cn("size-4 transition-transform", all && "rotate-180")} />
                        </button>
                    )}
                    {p.ratings.length > 0 && (
                        <ul className={cn(SEG, "flex flex-col gap-3 px-5 py-4 text-[14.5px]", fold)}>
                            {p.ratings.map((r) => (
                                <li key={r.name} className="flex items-center gap-2.5">
                                    <Star className="size-4 fill-brand text-brand" />
                                    <span className="tabular-nums">
                                        {num(r.value)}
                                        <span className="text-muted-foreground"> / {r.best}</span>
                                    </span>
                                    {r.url ? (
                                        <a
                                            href={href(r.url)}
                                            {...link}
                                            className="truncate text-link hover:underline"
                                        >
                                            {r.name}
                                        </a>
                                    ) : (
                                        <span className="truncate">{r.name}</span>
                                    )}
                                    {r.count > 0 && (
                                        <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">
                                            {T("{n} oy", {
                                                n: num(r.count, {
                                                    notation: "compact",
                                                    maximumFractionDigits: 1,
                                                }),
                                            })}
                                        </span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                    {p.profiles.length > 0 && (
                        <ul
                            aria-label={T("Profiller")}
                            className={cn(SEG, "flex flex-wrap gap-2 px-5 py-4", fold)}
                        >
                            {p.profiles.slice(0, 7).map((x) => (
                                <li key={x.url}>
                                    <a
                                        href={href(x.url)}
                                        {...link}
                                        aria-label={x.name}
                                        title={x.name}
                                        className="block rounded-lg transition-opacity hover:opacity-80"
                                    >
                                        <Icon url={x.url} img={x.img} />
                                    </a>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            {p.related.length > 0 && (
                <section aria-label={T("Benzerleri")} className={cn(fold)}>
                    <h2 className="mb-4 text-[17px] font-medium">{T("Benzerleri")}</h2>
                    <ul className="grid grid-cols-4 gap-3">
                        {p.related.slice(0, 4).map((x) => (
                            <li key={x.title} className="min-w-0">
                                <button
                                    type="button"
                                    onClick={() => onSearch(x.title)}
                                    className="group/rel w-full text-left"
                                >
                                    <Thumb
                                        src={x.img}
                                        className={cn(
                                            "aspect-square w-full max-w-28 rounded-2xl",
                                            p.logo !== false && "p-2.5",
                                        )}
                                        logo={p.logo !== false}
                                    />
                                    <span className="mt-2 line-clamp-2 text-[13px] leading-snug group-hover/rel:underline">
                                        {x.title}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {related.length > 0 && (
                <nav aria-label={T("İlgili aramalar")} className="hidden lg:block">
                    <h2 className="mb-4 text-[17px] font-medium">{T("İlgili aramalar")}</h2>
                    <ul className={cn(STACK, "look-list")}>
                        {related.slice(0, 6).map((x) => (
                            <li key={x.q} className={cn(SEG, SEG_HOVER, "overflow-hidden")}>
                                <button
                                    type="button"
                                    onClick={() => onSearch(x.q)}
                                    className="flex h-12 w-full items-center gap-3 px-4 text-left text-[15px]"
                                >
                                    {x.img ? (
                                        <Thumb src={x.img} className="size-7 rounded-md" logo={x.logo} />
                                    ) : (
                                        <span className="grid size-7 shrink-0 place-items-center">
                                            <Search className="size-4 text-muted-foreground" />
                                        </span>
                                    )}
                                    <span className="truncate">{x.q}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </nav>
            )}
        </motion.div>
    );
}

/** The pill under the results, where there is no room for the side column. */
export function RelatedRow({ s, onClick }: { s: Sug; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex h-11 max-w-full items-center gap-2.5 rounded-full bg-foreground/[0.045] pl-3 pr-4 text-left text-[15px] transition-colors hover:bg-foreground/[0.08] dark:bg-white/[0.06] dark:hover:bg-white/[0.1]"
        >
            {s.img ? (
                <Thumb src={s.img} className="size-6 rounded-md" logo={s.logo} />
            ) : (
                <Search className="mx-1 size-3.5 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate">{s.q}</span>
        </button>
    );
}

/** A small picture from /img, with a quiet stand-in when it does not load. */

function Icon({ url, img }: { url: string; img?: string }) {
    const [n, setN] = useState(0); // which source is tried

    const host = (() => {
        try {
            return new URL(url).hostname.replace(/^www\./, "");
        } catch {
            return "";
        }
    })();
    const srcs = [...(img ? [img] : []), favicon(host)];
    return (
        <span className={cn(ICON, ICON_ON, "size-9 ring-1 ring-border dark:ring-0")}>
            {srcs[n] ? (
                <img
                    key={n}
                    src={srcs[n]}
                    alt=""
                    loading="lazy"
                    className={ICON_IMG}
                    onError={() => setN(n + 1)}
                />
            ) : (
                <Globe className="size-4 text-neutral-500" />
            )}
        </span>
    );
}

function merge(p: Panel, w: { desc: string; extract: string; url: string; thumb?: string } | null): Panel {
    if (!w) return p;
    const text = p.extract.length < 120 && !!w.extract;
    return {
        ...p,
        desc: text && w.desc ? w.desc : p.desc,
        ...(text && { extract: w.extract, url: w.url, source: "Wikipedia" }),
        ...(!p.img && w.thumb && { img: w.thumb, logo: false }),
        from: p.from.includes("Wikipedia") ? p.from : [...p.from, "Wikipedia"],
    };
}

/** No engine had a panel: the Wikipedia article among the results fills the same card. */
/** pending: the search stream is still open and may bring the summary; ask for it only after. */
export function WikiPanel({
    url,
    fallback,
    pending,
    ...rest
}: Omit<Props, "p" | "wiki"> & {
    url: string;
    fallback: { title: string; extract: string };
    pending?: boolean;
}) {
    const p: Panel = {
        title: fallback.title,
        desc: "",
        extract: fallback.extract.slice(0, 119),
        url,
        source: "Wikipedia",
        facts: [],
        profiles: [],
        ratings: [],
        related: [],
        from: ["Wikipedia"],
    };
    return <SidePanel p={p} wiki={pending ? undefined : url} {...rest} />;
}
