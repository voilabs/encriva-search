// /privacy (PrivacyPage.tsx) and /credits: two pages to read. Their text is written in Turkish and English (long prose is not
// run through the UI dictionaries): Turkish for a Turkish interface, English for every other language.
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, Heart } from "lucide-react";
import { Favicon } from "@/components/AppFrame";
import PrivacyBody from "@/components/PrivacyPage";
import { Wordmark } from "@/components/Logo";
import SiteFooter, { REPO } from "@/components/SiteFooter";
import { T, useUiLang } from "@/lib/i18n";
import { useSettings } from "@/lib/settings";

type Lang = "tr" | "en";
type Credit = [name: string, url: string, what: { tr: string; en: string }];

// ---- Credits ----

const CREDITS: { h: { tr: string; en: string }; items: Credit[] }[] = [
    {
        h: { tr: "Sunucu", en: "Server" },
        items: [
            ["Bun", "https://bun.sh", { tr: "JavaScript çalışma ortamı", en: "JavaScript runtime" }],
            ["Elysia", "https://elysiajs.com", { tr: "Web çatısı", en: "Web framework" }],
            [
                "TypeScript",
                "https://www.typescriptlang.org",
                { tr: "Dil ve tip denetimi", en: "Language and type checking" },
            ],
            [
                "htmlparser2",
                "https://github.com/fb55/htmlparser2",
                { tr: "HTML ayrıştırıcı", en: "HTML parser" },
            ],
            [
                "css-select, domutils, domhandler, dom-serializer",
                "https://github.com/fb55",
                { tr: "DOM seçiciler ve araçları", en: "DOM selectors and helpers" },
            ],
        ],
    },
    {
        h: { tr: "Arayüz", en: "Interface" },
        items: [
            ["Astro", "https://astro.build", { tr: "Site derleyici", en: "Site builder" }],
            ["React", "https://react.dev", { tr: "Arayüz kütüphanesi", en: "UI library" }],
            ["Tailwind CSS", "https://tailwindcss.com", { tr: "Stil sistemi", en: "Styling" }],
            ["shadcn/ui", "https://ui.shadcn.com", { tr: "Bileşen temelleri", en: "Component foundations" }],
            [
                "Base UI",
                "https://base-ui.com",
                { tr: "Erişilebilir bileşenler", en: "Accessible primitives" },
            ],
            ["Motion", "https://motion.dev", { tr: "Animasyonlar", en: "Animation" }],
            ["Lucide", "https://lucide.dev", { tr: "Simgeler", en: "Icons" }],
            ["Vaul", "https://vaul.emilkowal.ski", { tr: "Alttan açılan paneller", en: "Drawers" }],
        ],
    },
    {
        h: { tr: "Yazı tipleri", en: "Fonts" },
        items: [
            ["DM Sans", "https://fonts.google.com/specimen/DM+Sans", { tr: "Metin (OFL)", en: "Text (OFL)" }],
            [
                "Bricolage Grotesque",
                "https://fonts.google.com/specimen/Bricolage+Grotesque",
                { tr: "Başlıklar (OFL)", en: "Headings (OFL)" },
            ],
            [
                "JetBrains Mono",
                "https://www.jetbrains.com/lp/mono/",
                { tr: "Eş aralıklı (OFL)", en: "Monospace (OFL)" },
            ],
            [
                "Fontsource",
                "https://fontsource.org",
                { tr: "Yerel yazı tipi paketleri", en: "Self-hosted font packages" },
            ],
        ],
    },
    {
        h: { tr: "Haritalar", en: "Maps" },
        items: [
            [
                "OpenStreetMap",
                "https://www.openstreetmap.org/copyright",
                {
                    tr: "Harita verisi, katkıda bulunanlar (ODbL)",
                    en: "Map data, by its contributors (ODbL)",
                },
            ],
            [
                "MapLibre GL JS",
                "https://maplibre.org",
                { tr: "Vektör harita görüntüleyici", en: "Vector map renderer" },
            ],
            [
                "OpenFreeMap",
                "https://openfreemap.org",
                { tr: "Vektör kareler ve yazı tipleri", en: "Vector tiles and glyphs" },
            ],
            ["OSRM", "https://project-osrm.org", { tr: "Yol tarifi", en: "Routing" }],
            ["Transitous · MOTIS", "https://transitous.org", { tr: "Toplu taşıma", en: "Public transport" }],
            ["Overpass API", "https://overpass-api.de", { tr: "Yer ayrıntıları", en: "Place details" }],
            [
                "Sentinel-2 cloudless · EOX",
                "https://s2maps.eu",
                { tr: "Uydu görüntüsü", en: "Satellite imagery" },
            ],
        ],
    },
    {
        h: { tr: "Bilgi ve veri", en: "Knowledge and data" },
        items: [
            [
                "Wikipedia · Wikidata · Wikimedia Commons",
                "https://www.wikimedia.org",
                { tr: "Özetler, bilgiler ve fotoğraflar", en: "Summaries, facts and photos" },
            ],
            ["Open-Meteo", "https://open-meteo.com", { tr: "Hava durumu", en: "Weather" }],
            [
                "Openverse",
                "https://openverse.org",
                { tr: "Açık lisanslı görseller", en: "Openly licensed images" },
            ],
            ["Open Library", "https://openlibrary.org", { tr: "Kitaplar", en: "Books" }],
            ["arXiv · Crossref", "https://arxiv.org", { tr: "Bilimsel yayınlar", en: "Research papers" }],
        ],
    },
    {
        h: { tr: "Gizlilik", en: "Privacy" },
        items: [
            ["Tor Project", "https://www.torproject.org", { tr: "Anonim ağ", en: "Anonymity network" }],
            [
                "Chromium",
                "https://www.chromium.org",
                { tr: "Canlı görünümdeki yalıtılmış tarayıcı", en: "The isolated browser of the live view" },
            ],
        ],
    },
];

const CREDITS_TEXT: Record<
    Lang,
    {
        title: string;
        lead: string;
        count: (n: number) => string;
        enginesH: string;
        engines: string;
        more: (n: number) => string;
        youH: string;
        you: string;
        cta: string;
    }
> = {
    tr: {
        title: "Teşekkürler",
        lead: "Encriva, binlerce kişinin emeğiyle yapılmış açık kaynak projelerin ve açık verilerin üzerinde duruyor. Hepsine teşekkür ederiz.",
        count: (n) => `${n} proje ve veri kaynağı`,
        enginesH: "Arama motorları",
        engines: "Ve sonuçlarını bir araya getirdiğimiz tüm arama motorlarına ve topluluklara.",
        more: (n) => `+${n} tane daha`,
        youH: "Encriva da açık kaynak",
        you: "AGPL-3.0 lisansıyla yayımlanıyor. Bir hata bildirmek, bir motor eklemek ya da çeviri yapmak, hepsi katkı sayılır.",
        cta: "Katkıda bulun",
    },
    en: {
        title: "Credits",
        lead: "Encriva stands on open-source projects and open data built by thousands of people. Thank you, all of you.",
        count: (n) => `${n} projects and data sources`,
        enginesH: "Search engines",
        engines: "And to every search engine and community whose results we bring together.",
        more: (n) => `+${n} more`,
        youH: "Encriva is open source too",
        you: "It is released under AGPL-3.0. Reporting a bug, adding an engine or translating: all of it counts.",
        cta: "Contribute",
    },
};

const hostOf = (url: string) => {
    try {
        return new URL(url).hostname.replace(/^www\./, "");
    } catch {
        return "";
    }
};
const SHOWN = 40; // engine names before "+N more"

function CreditsBody({ lang }: { lang: Lang }) {
    const d = CREDITS_TEXT[lang];
    const [engines, setEngines] = useState<string[] | null>(null);
    useEffect(() => {
        fetch("/api/engines")
            .then((r) => (r.ok ? r.json() : []))
            .then(
                (list: { name: string }[]) =>
                    setEngines(
                        [...new Set(list.map((e) => e.name))].sort((a, b) => a.localeCompare(b, lang)),
                    ),
                () => setEngines([]),
            );
    }, [lang]);
    const total = CREDITS.reduce((n, g) => n + g.items.length, 0);

    return (
        <>
            <p className="mt-4 max-w-[60ch] text-[17px] leading-relaxed text-foreground/80">{d.lead}</p>
            <p className="mt-3 text-[13.5px] text-muted-foreground">{d.count(total)}</p>

            {CREDITS.map((g) => (
                <section key={g.h.en} className="mt-12" aria-labelledby={`c-${g.h.en}`}>
                    <h2
                        id={`c-${g.h.en}`}
                        className="flex items-baseline gap-2.5 text-[20px] font-semibold tracking-[-0.01em]"
                    >
                        {g.h[lang]}
                        <span className="text-[13.5px] font-normal tabular-nums text-muted-foreground">
                            {g.items.length}
                        </span>
                    </h2>
                    <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {g.items.map(([name, url, what]) => (
                            <li key={name} className="flex min-w-0">
                                <a
                                    href={url}
                                    target="_blank"
                                    rel="noreferrer noopener"
                                    className="group flex w-full items-center gap-3.5 rounded-2xl bg-foreground/[0.04] px-4 py-3.5 transition-colors hover:bg-foreground/[0.07] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
                                >
                                    <Favicon host={hostOf(url)} letter={name[0]!} className="size-9" />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[15px] font-medium transition-colors group-hover:text-brand-text">
                                            {name}
                                        </span>
                                        <span className="mt-0.5 line-clamp-2 block text-[13.5px] leading-snug text-muted-foreground">
                                            {what[lang]}
                                        </span>
                                    </span>
                                    <ArrowUpRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                                </a>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}

            <section className="mt-12" aria-labelledby="c-engines">
                <h2
                    id="c-engines"
                    className="flex items-baseline gap-2.5 text-[20px] font-semibold tracking-[-0.01em]"
                >
                    {d.enginesH}
                    {engines && engines.length > 0 && (
                        <span className="text-[13.5px] font-normal tabular-nums text-muted-foreground">
                            {engines.length}
                        </span>
                    )}
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-foreground/80">{d.engines}</p>
                {engines && engines.length > 0 && (
                    <ul className="mt-4 flex flex-wrap gap-1.5">
                        {engines.slice(0, SHOWN).map((n) => (
                            <li
                                key={n}
                                className="rounded-full bg-foreground/[0.05] px-3 py-1 text-[13px] text-foreground/80"
                            >
                                {n}
                            </li>
                        ))}
                        {engines.length > SHOWN && (
                            <li className="rounded-full px-3 py-1 text-[13px] text-muted-foreground">
                                {d.more(engines.length - SHOWN)}
                            </li>
                        )}
                    </ul>
                )}
            </section>

            <section
                className="mt-14 flex flex-col gap-5 rounded-3xl bg-brand/10 px-6 py-6 ring-1 ring-brand/20 sm:flex-row sm:items-center sm:px-7"
                aria-labelledby="c-you"
            >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand-text">
                    <Heart className="size-5" strokeWidth={1.75} />
                </span>
                <div className="min-w-0 flex-1">
                    <h2 id="c-you" className="text-[17px] font-semibold">
                        {d.youH}
                    </h2>
                    <p className="mt-1 text-[14.5px] leading-relaxed text-foreground/80">{d.you}</p>
                </div>
                <a
                    href={REPO}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 self-start rounded-full bg-primary px-5 text-[14px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 sm:self-center"
                >
                    {d.cta}
                    <ArrowUpRight className="size-4" />
                </a>
            </section>
        </>
    );
}

// ---- Page ----

export default function InfoPage({ page }: { page: "privacy" | "credits" }) {
    const [s, , , ready] = useSettings();
    useUiLang(s.ui, ready);
    const lang: Lang = (s.ui || "tr") === "tr" ? "tr" : "en";
    const shell = (title: string | null, body: ReactNode, wide = false) => (
        <div className="flex min-h-svh flex-col">
            <header className="flex h-16 items-center justify-between px-4 sm:px-6 lg:h-[76px]">
                <a href="/" aria-label={T("Ana sayfa")} className="text-[22px] leading-none">
                    <Wordmark />
                </a>
                <a
                    href="/"
                    className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                    <ArrowLeft className="size-4" />
                    {T("Aramaya dön")}
                </a>
            </header>
            <main
                lang={lang}
                className={`mx-auto w-full flex-1 px-5 pb-16 pt-6 sm:pt-10 ${wide ? "max-w-2xl lg:max-w-5xl" : "max-w-2xl"}`}
            >
                {title && (
                    <h1 className="font-display text-[34px] font-semibold leading-tight tracking-[-0.02em] sm:text-[40px]">
                        {title}
                    </h1>
                )}
                {body}
            </main>
            <SiteFooter
                className={`mx-auto w-full px-5 ${wide ? "max-w-2xl lg:max-w-5xl" : "max-w-2xl"} pb-[max(1.25rem,env(safe-area-inset-bottom))]`}
            />
        </div>
    );

    if (page === "privacy") return shell(null, <PrivacyBody lang={lang} />, true);

    return shell(CREDITS_TEXT[lang].title, <CreditsBody lang={lang} />, true);
}
