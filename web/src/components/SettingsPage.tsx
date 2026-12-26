import { ScrollArea } from "@/components/ui/scroll-area";
import {
    DEFAULT_ACCENT,
    THEMES,
    THEME_VARS,
    accentOf,
    makeTheme,
    pickTheme,
    readyTheme,
    setThemeVar,
    themeCss,
    type ThemeId,
} from "@/lib/themes";
import { validEdit, type BangEdit } from "@/lib/bangs";
import { ACTIONS, actionFor, keyLabel, keyOf, normKey, usableKey, type ActionId } from "@/lib/shortcuts";
import {
    Server,
    TrendingUp,
    ALargeSmall,
    Activity,
    Archive,
    BookOpen,
    Calculator,
    CheckCheck,
    CircleDollarSign,
    EyeOff,
    FileDown,
    Filter,
    HatGlasses,
    History,
    Image as ImageIcon,
    KeyRound,
    Languages,
    Link2Off,
    ListTree,
    Map as MapIcon,
    MapPin,
    MessagesSquare,
    MonitorSmartphone,
    Newspaper,
    PanelRight,
    RotateCcw,
    Rows3,
    ShieldCheck,
    Shuffle,
    Sparkle,
    Sparkles,
    Sprout,
    SquareArrowOutUpRight,
    SquareRoundCorner,
    TextCursorInput,
    Users,
    Waypoints,
    ChevronDown,
    Info,
    Database,
    Lock,
    SlidersHorizontal,
    Focus,
    ArrowDown,
    ArrowLeft,
    ArrowUp,
    Check,
    Cpu,
    Globe,
    LayoutPanelLeft,
    Link2,
    Monitor,
    Moon,
    MoreHorizontal,
    Rows2,
    Rows4,
    Palette,
    Plus,
    Search,
    Shield,
    Sun,
    Trash2,
    X,
    CornerDownLeft,
    Terminal,
    Code2,
    Pencil,
    Zap,
    ArrowUpRight,
    Layers,
    Play,
    Loader2,
    Download,
    Upload,
    Menu,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
    useEffect,
    useMemo,
    useRef,
    useState,
    type ComponentType,
    type CSSProperties,
    type KeyboardEvent as KeyEvent,
    type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { Dropdown, GlobalTooltip } from "@/components/ui/tips";
import { Ripple } from "@/components/ui/ripple";
import { FRONTEND_INFO } from "@/lib/frontends";
import { parseRuleFile } from "@/lib/blockrules";
import { LENS_EXAMPLES } from "@/lib/lens";
import { backPage } from "@/lib/back";
import { clearChats, loadChats } from "@/lib/chats";
import {
    getSpy,
    type SpyMode,
    FRONTENDS,
    LANGS,
    SUGGEST_FROM,
    isLocked,
    lockName,
    validBang,
    clearVisited,
    shareLink,
    exportFile,
    importFile,
    useSettings,
    type Settings,
    type SiteList,
    type Lens,
} from "@/lib/settings";
import { LogoMark, Wordmark } from "@/components/Logo";
import { Copyright } from "@/components/SiteFooter";
import type { CustomBang, CustomEngine, CustomCat, EngineCat } from "@/lib/settings";
import { favicon, loadBangs, type BangInfo } from "@/lib/search";
import { T, TX, UI_LANGS, uiLang, useUiLang } from "@/lib/i18n";
import { LAYOUTS, pickBy, type Layout } from "@/lib/layout";
import { onRadioKey } from "@/lib/radio";
import { Toggle } from "@/components/ui/toggle";
import { AREA, FIELD, ICON, ICON_IMG, ICON_ON, PIECES, SEG, STACK } from "@/lib/surface";
import { aiUse, GCSE, isSealed, isStale, seal } from "@/lib/secret";
import { resetAiVault } from "@/lib/vault";
import { useFocusTrap } from "@/lib/useFocusTrap";

const EASE = [0.23, 1, 0.32, 1] as const;
type Upd = (p: Partial<Settings> | ((prev: Settings) => Partial<Settings>)) => void;

const NAV = [
    {
        group: TX("Genel"),
        items: [
            {
                id: "general",
                label: TX("Genel"),
                icon: SlidersHorizontal,
                title: TX("Genel"),
                desc: TX("Dil, öneriler ve anlık cevaplar"),
            },
            {
                id: "look",
                label: TX("Görünüm"),
                icon: Palette,
                title: TX("Görünüm"),
                desc: TX("Renk teması, vurgu rengi, köşeler ve yazı boyutu"),
            },
        ],
    },
    {
        group: TX("Arama"),
        items: [
            {
                id: "results",
                label: TX("Sonuç sayfası"),
                icon: LayoutPanelLeft,
                title: TX("Sonuç sayfası"),
                desc: TX("Sonuçların sırası ve sayfada görünen parçalar"),
            },
            {
                id: "engines",
                label: TX("Motorlar"),
                icon: Cpu,
                title: TX("Motorlar"),
                desc: TX("Hangi arama motorlarına sorulacağını seç"),
                tabs: [
                    ["list", TX("Motorlar")],
                    ["status", TX("Durum")],
                    ["custom", TX("Özel motorlar")],
                    ["tabs", TX("Kendi sekmelerin")],
                ],
            },
            {
                id: "sites",
                label: TX("Siteler"),
                icon: Globe,
                title: TX("Siteler"),
                desc: TX("Öne çıkar, aşağı çek ya da tamamen gizle"),
                tabs: [
                    ["boosted", TX("Öne çıkarılanlar")],
                    ["lowered", TX("Aşağı çekilenler")],
                    ["blocked", TX("Engellenenler")],
                    ["rules", TX("Engel kuralları")],
                ],
            },
            {
                id: "bangs",
                label: TX("Bang'ler ve lensler"),
                icon: Zap,
                title: TX("Bang'ler ve lensler"),
                desc: TX("“!g kedi” gibi kısayollar ve hazır filtreler"),
                tabs: [
                    ["own", TX("Kendi bang'lerin")],
                    ["ready", TX("Hazır bang'ler")],
                    ["lenses", TX("Lensler")],
                ],
            },
        ],
    },
    {
        group: TX("Sistem"),
        items: [
            {
                id: "privacy",
                label: TX("Gizlilik"),
                icon: Shield,
                title: TX("Gizlilik"),
                desc: TX("Sitelerin ve bu tarayıcının senden ne gördüğü"),
                tabs: [
                    ["main", TX("Gizlilik")],
                    ["frontends", TX("Gizlilik ön yüzleri")],
                ],
            },
            {
                id: "data",
                label: TX("Veri ve yedek"),
                icon: Database,
                title: TX("Veri ve yedek"),
                desc: TX("Taşı, temizle, sıfırla"),
            },
            {
                id: "advanced",
                label: TX("Gelişmiş"),
                icon: Terminal,
                title: TX("Gelişmiş"),
                desc: TX("Yapay zekâ özeti, Google CSE, arama günlüğü ve klavye"),
            },
        ],
    },
] as const;
type SecId = (typeof NAV)[number]["items"][number]["id"];
/** "engines" or, for a tab inside a page, "engines/status". */
type Place = SecId | `${SecId}/${string}`;
type Sec = {
    id: SecId;
    label: string;
    icon: typeof Cpu;
    title: string;
    desc: string;
    tabs?: readonly (readonly [string, string])[];
};
const ALL = NAV.flatMap((g) => g.items as readonly Sec[]);
/** Addresses of the old pages, still found in bookmarks. */
const MOVED: Record<string, Place> = {
    overview: "general",
    search: "general",
    custom: "engines/custom",
    status: "engines/status",
    layout: "results",
    network: "privacy",
    keys: "advanced",
};
/** The address of a place: /settings/engines/status. */
const pathOf = (at: [SecId, string]) => "/settings/" + at.filter(Boolean).join("/");
/** The place in the address: the path, or an old #hash from a bookmark. */
const placeHere = () =>
    placeOf(location.pathname.replace(/^\/settings\/?/, "").replace(/\/$/, "")) ??
    placeOf(location.hash.slice(1));
const placeOf = (hash: string): [SecId, string] | null => {
    const [id, tab] = (MOVED[hash] ?? hash).split("/"),
        sec = ALL.find((x) => x.id === id);
    return sec ? [sec.id, sec.tabs ? (sec.tabs.some(([t]) => t === tab) ? tab : sec.tabs[0][0]) : ""] : null;
};

const CAT_LABEL: Record<string, string> = {
    web: "Web",
    images: TX("Görseller"),
    news: TX("Haberler"),
    code: TX("Kod"),
    science: TX("Bilim & Kitap"),
    videos: TX("Videolar"),
    music: TX("Müzik"),
    maps: TX("Haritalar"),
    social: TX("Sosyal"),
    files: TX("Dosyalar"),
};
type Engine = { id: string; name: string; category: string };

export default function SettingsPage() {
    const [s, update, reset, ready] = useSettings();
    useUiLang(s.ui, ready);
    useEffect(() => {
        if (ready) document.title = `${T("Ayarlar")} — Encriva`;
    });
    // The place comes from the address, which only the browser knows: until it is read nothing is shown,
    // so the prerendered page never flashes "Genel" before the page asked for.
    const [at, setAt] = useState<[SecId, string] | null>(null);
    const [sec, tab] = at ?? (["general", ""] as [SecId, string]);
    const [find, setFind] = useState(""); // an engine picked in the settings search
    const [engines, setEngines] = useState<Engine[]>([]);
    const [tor, setTor] = useState<{ on: boolean; mode?: string } | null>(null);

    useEffect(() => {
        // Old #hash addresses turn into paths, so bookmarks keep working.
        const fromUrl = () => {
            const at = placeHere() ?? (["general", ""] as [SecId, string]);
            setAt(at);
            if (location.hash) history.replaceState(null, "", pathOf(at));
        };
        fromUrl();
        window.addEventListener("popstate", fromUrl);
        fetch("/api/health")
            .then((r) => r.json())
            .then((j) => {
                setEngines(
                    (j.engines ?? []).map(({ id, name, category }: Engine) => ({ id, name, category })),
                );
                setTor({ on: !!j.tor, mode: j.torMode });
            })
            .catch(() => {});
        return () => window.removeEventListener("popstate", fromUrl);
    }, []);
    // From sm up the rounded panel scrolls, not the page. Focus it so Space and Page Down work right away.
    const panel = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (document.activeElement === document.body) panel.current?.focus({ preventScroll: true });
    }, []);
    const go = (to: Place, target?: string) => {
        const at = placeOf(to)!;
        setAt(at);
        if (location.pathname !== pathOf(at)) history.pushState(null, "", pathOf(at));
        setFind(at[0] === "engines" && at[1] === "list" && target ? target : "");
        if (!target) {
            window.scrollTo({ top: 0 });
            panel.current?.scrollTo({ top: 0 });
            return;
        }
        // Wait for the section to swap in, then bring the setting into view and flash it.
        setTimeout(() => {
            const el = [...document.querySelectorAll<HTMLElement>("[data-setting]")].find(
                (x) => x.dataset.setting === target,
            );
            if (!el) return;
            el.scrollIntoView({ block: "center", behavior: "smooth" });
            el.classList.add("setting-flash");
            setTimeout(() => el.classList.remove("setting-flash"), 1600);
        }, 380);
    };
    const cur = ALL.find((x) => x.id === sec)!;
    /** How many entries a tab holds, where that says something. */
    const count = (t: string) =>
        (
            ({
                boosted: s.boosted,
                lowered: s.lowered,
                blocked: s.blocked,
                rules: s.blockRules ?? [],
                custom: s.customEngines,
                tabs: s.customCats,
                own: s.customBangs,
                lenses: s.lenses ?? [],
            }) as Record<string, unknown[]>
        )[t]?.length;
    // Phones: the section list lives in a drawer opened from the bar under the logo.
    const [navOpen, setNavOpen] = useState(false);
    const drawer = useRef<HTMLDivElement>(null);
    useFocusTrap(navOpen, drawer);
    useEffect(() => {
        if (!navOpen) return;
        const k = (e: KeyboardEvent) => {
            if (e.key === "Escape") setNavOpen(false);
        };
        const prev = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", k);
        setTimeout(() => drawer.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus(), 60);
        return () => {
            window.removeEventListener("keydown", k);
            document.body.style.overflow = prev;
        };
    }, [navOpen]);
    const navItems = (pick: (id: SecId) => void) =>
        NAV.map((g) => (
            <div key={g.group} role="group" aria-label={T(g.group)} className="contents">
                {g.items.map(({ id, label, icon: Icon }) => {
                    const on = at?.[0] === id;
                    return (
                        <a
                            key={id}
                            href={pathOf(placeOf(id)!)}
                            aria-current={on ? "page" : undefined}
                            onClick={(e) => {
                                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
                                    return;
                                e.preventDefault();
                                pick(id);
                            }}
                            className={cn(
                                "group/n relative flex h-[52px] w-fit max-w-full shrink-0 items-center gap-3 rounded-full pl-1.5 pr-5 text-left text-[14.5px] font-medium",
                                on
                                    ? "bg-foreground/[0.08] dark:bg-white/[0.1]"
                                    : "hover:bg-foreground/[0.04] dark:hover:bg-white/[0.05]",
                            )}
                        >
                            <span
                                className={cn(
                                    "relative grid size-10 shrink-0 place-items-center rounded-full",
                                    on
                                        ? "bg-brand-vivid text-brand-ink"
                                        : "bg-foreground/[0.07] text-foreground/80 dark:bg-white/[0.09]",
                                )}
                            >
                                <Icon className="size-[18px]" strokeWidth={1.9} />
                            </span>
                            <span className="relative truncate">{T(label)}</span>
                            <Ripple />
                        </a>
                    );
                })}
            </div>
        ));

    const [back, setBack] = useState<string | null>(null);
    useEffect(() => setBack(backPage()), []);

    return (
        <MotionConfig reducedMotion={s.motion === "reduced" ? "always" : "user"}>
            <GlobalTooltip />
            <div className="min-h-svh bg-background sm:flex sm:h-svh sm:flex-col sm:overflow-hidden">
                <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 bg-background px-3 sm:gap-4 sm:px-5 lg:h-[76px] lg:gap-0 lg:px-6">
                    <button
                        onClick={() => setNavOpen(true)}
                        aria-haspopup="dialog"
                        aria-expanded={navOpen}
                        aria-label={T("Bölümler")}
                        className="relative grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-foreground/[0.07] lg:hidden"
                    >
                        <Menu className="size-5" />
                        <Ripple />
                    </button>
                    {/* "Encriva Ayarlar" is set as one wordmark, like "Encriva Maps": the mark, the name, then the page in a quieter tone. */}
                    <a
                        href="/"
                        aria-label={T("Ana sayfa")}
                        className="inline-flex shrink-0 items-center gap-[0.26em] font-display text-[21px] font-semibold leading-none tracking-[-0.02em] lg:w-[248px]"
                    >
                        <LogoMark className="size-[1.3em] shrink-0" />
                        <span aria-hidden className="text-[0.82em]">
                            Encriva
                        </span>
                        <span className="hidden text-[0.82em] font-medium text-muted-foreground sm:inline">
                            {T("Ayarlar")}
                        </span>
                    </a>
                    <div className="min-w-0 flex-1 lg:mr-4 lg:max-w-[720px]">
                        <SettingsSearch slash={keyOf(s.shortcuts, "focus")} engines={engines} go={go} />
                    </div>
                    <a
                        href={back ?? "/"}
                        aria-label={T("Aramaya dön")}
                        className="relative ml-auto flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-foreground/[0.06] px-3 text-sm font-medium transition-colors hover:bg-foreground/[0.1] dark:bg-white/[0.09] dark:hover:bg-white/[0.14] sm:px-5"
                    >
                        <ArrowLeft className="size-4" />{" "}
                        <span className="hidden sm:inline">{T("Aramaya dön")}</span>
                        <Ripple />
                    </a>
                </header>
                <div className="sm:flex sm:min-h-0 sm:flex-1">
                    <aside className="hidden w-[272px] shrink-0 flex-col lg:flex">
                        <nav
                            aria-label={T("Ayar bölümleri")}
                            className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-[18px] py-3 [scrollbar-width:none]"
                        >
                            {navItems(go)}
                        </nav>
                        <Copyright className="px-6 py-5" />
                    </aside>
                    <AnimatePresence>
                        {navOpen && (
                            <motion.div
                                className="fixed inset-0 z-[80] lg:hidden"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                            >
                                <div
                                    className="absolute inset-0 bg-black/40"
                                    onClick={() => setNavOpen(false)}
                                />
                                <motion.div
                                    ref={drawer}
                                    role="dialog"
                                    aria-modal
                                    aria-label={T("Ayar bölümleri")}
                                    initial={{ x: "-100%" }}
                                    animate={{ x: 0 }}
                                    exit={{ x: "-100%" }}
                                    transition={{ type: "spring", stiffness: 420, damping: 40 }}
                                    className="absolute inset-y-0 left-0 flex w-[min(86vw,320px)] flex-col bg-background pt-[env(safe-area-inset-top)] shadow-2xl shadow-black/30"
                                >
                                    <div className="flex h-14 shrink-0 items-center gap-2.5 px-4">
                                        <span className="text-[20px] leading-none">
                                            <Wordmark />
                                        </span>
                                        <button
                                            onClick={() => setNavOpen(false)}
                                            aria-label={T("Kapat")}
                                            className="ml-auto grid size-10 place-items-center rounded-xl text-muted-foreground hover:bg-muted"
                                        >
                                            <X className="size-5" />
                                        </button>
                                    </div>
                                    <ScrollArea
                                        render={<nav />}
                                        className="flex-1"
                                        viewportClassName="flex flex-col gap-1 px-3 pt-2"
                                    >
                                        {navItems((id) => {
                                            setNavOpen(false);
                                            go(id);
                                        })}
                                    </ScrollArea>
                                    <Copyright className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3" />
                                </motion.div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    <main className="min-w-0 flex-1 sm:min-h-0">
                        <ScrollArea
                            viewportRef={panel}
                            tabIndex={-1}
                            className="page-scroll sm:h-full"
                            viewportClassName="max-sm:!overflow-visible"
                        >
                            <div className="px-4 pb-[max(4rem,env(safe-area-inset-bottom))] pt-4 sm:px-8 sm:pt-3">
                                <AnimatePresence mode="wait" initial={false}>
                                    {/* The width belongs to the page, so the one fading out keeps its own and does not reflow. */}
                                    {at && (
                                        <motion.div
                                            key={sec}
                                            className={cn(
                                                "mx-auto",
                                                sec === "look" ? "max-w-[1116px]" : "max-w-[680px]",
                                            )}
                                            initial={{ opacity: 0, y: 8 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -4 }}
                                            transition={{ duration: 0.2, ease: EASE }}
                                        >
                                            <h1 className="px-1 text-[26px] font-medium leading-tight tracking-[-0.015em] sm:text-[29px]">
                                                {T(cur.title)}
                                            </h1>
                                            <p className="mt-1 px-1 text-[14.5px] text-muted-foreground">
                                                {T(cur.desc)}
                                            </p>
                                            {cur.tabs && (
                                                <div className="mt-6">
                                                    <Segmented
                                                        plain
                                                        id={"tab-" + sec}
                                                        value={tab}
                                                        onChange={(t) => go(`${sec}/${t}`)}
                                                        options={cur.tabs.map(([id, label]) => ({
                                                            id,
                                                            label: T(label),
                                                            count: count(id),
                                                        }))}
                                                    />
                                                </div>
                                            )}
                                            <div key={tab} className="mt-7 flex flex-col gap-8">
                                                {sec === "general" && <General s={s} update={update} />}
                                                {sec === "look" && <Look s={s} update={update} />}
                                                {sec === "results" && <ResultsSec s={s} update={update} />}
                                                {sec === "engines" &&
                                                    (tab === "status" ? (
                                                        <EngineStatus />
                                                    ) : tab === "list" ? (
                                                        <Engines
                                                            key={find}
                                                            s={s}
                                                            update={update}
                                                            engines={engines}
                                                            find={find}
                                                        />
                                                    ) : (
                                                        <CustomSec
                                                            part={tab}
                                                            s={s}
                                                            update={update}
                                                            engines={engines}
                                                        />
                                                    ))}
                                                {sec === "sites" &&
                                                    (tab === "rules" ? (
                                                        <RulesPanel s={s} update={update} />
                                                    ) : (
                                                        <Sites
                                                            key={tab}
                                                            list={tab as SiteList}
                                                            s={s}
                                                            update={update}
                                                        />
                                                    ))}
                                                {sec === "bangs" &&
                                                    (tab === "lenses" ? (
                                                        <LensPanel s={s} update={update} />
                                                    ) : (
                                                        <BangsSec part={tab} s={s} update={update} />
                                                    ))}
                                                {sec === "privacy" &&
                                                    (tab === "frontends" ? (
                                                        <Frontends s={s} update={update} />
                                                    ) : (
                                                        <PrivacySec s={s} update={update} tor={tor} />
                                                    ))}
                                                {sec === "data" && (
                                                    <DataSec s={s} reset={reset} update={update} />
                                                )}
                                                {sec === "advanced" && (
                                                    <>
                                                        <AiPanel s={s} update={update} />
                                                        <AdvancedSec s={s} update={update} />
                                                        <Keys s={s} update={update} />
                                                    </>
                                                )}
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </ScrollArea>
                    </main>
                </div>
            </div>
        </MotionConfig>
    );
}

/* ---------- settings search ---------- */

const INDEX: [Place, string, string][] = [
    [
        "general",
        TX("Arayüz dili"),
        "language interface ui dil arayüz görünüm english deutsch français español русский 日本語 中文",
    ],
    ["general", TX("Dil ve bölge"), "language region ülke"],
    ["general", TX("Otomatik tamamlama"), "öneri suggest autocomplete"],
    [
        "general",
        TX("Öneri kaynağı"),
        "suggest autocomplete servis sağlayıcı google bing duckduckgo brave yandex",
    ],
    ["general", TX("Trend aramalar"), "popüler trends trending gündem"],
    ["general", TX("Anlık cevaplar"), "hesap makinesi döviz hava durumu kripto bilgi kartı"],
    ["general", TX("Sonuçları yeni sekmede aç"), "new tab sekme"],
    ["general", TX("Güvenli arama"), "safe search yetişkin filtre"],
    ["look", TX("Kendi teman"), "css kod custom theme özel tema renk"],
    [
        "look",
        TX("Tema"),
        "dark light koyu açık karanlık theme siyah beyaz tokyo night dracula nord catppuccin gruvbox rose pine solarized",
    ],
    ["look", TX("Vurgu rengi"), "renk accent color turuncu mavi"],
    ["look", TX("Arama görünümü"), "layout düzen yerleşim tasarım klasik modern classic"],
    ["look", TX("Köşeler"), "radius yuvarlak köşe hap pill keskin"],
    ["look", TX("Yazı boyutu"), "font büyük küçük scale"],
    ["look", TX("Sonuç yoğunluğu"), "compact sıkı rahat density"],
    ["look", TX("Animasyonlar"), "motion hareket azalt reduced"],
    ["results", TX("Site çeşitliliği"), "aynı site diversity"],
    ["results", TX("İçerik çiftliği filtresi"), "ai slop seo yapay zeka"],
    ["results", TX("Küçük web modu"), "small web bağımsız blog"],
    ["results", TX("Ücretli içerik rozeti"), "paywall abonelik"],
    ["results", TX("Açtığım sonuçları işaretle"), "visited ziyaret geçmiş"],
    ["results", TX("Arşiv bağlantısı"), "wayback archive"],
    ["results", TX("Bilgi paneli"), "wikipedia özet info panel"],
    ["results", TX("Motor durumu kutusu"), "engine status"],
    ["results", TX("Site bağlantıları"), "sitelinks alt sayfa"],
    ["results", TX("Site simgeleri"), "favicon ikon icon"],
    ["results", TX("İlgili aramalar"), "related benzer"],
    ["results", TX("Haber şeridi"), "news haberler"],
    ["results", TX("Sosyal akış"), "social instagram tiktok youtube reels twitter"],
    ["results", TX("Tartışmalar"), "reddit forum"],
    ["results", TX("Medya oynatıcı"), "video youtube player"],
    ["results", TX("Harita"), "map"],
    ["engines", TX("Motorlar"), "motor engine kapat aç"],
    ["engines/status", TX("Durum"), "health engine status motor gecikme"],
    ["engines/custom", TX("Özel motorlar"), "custom engine json html api"],
    ["engines/tabs", TX("Kendi sekmelerin"), "custom tab kategori"],
    ["sites/boosted", TX("Öne çıkarılanlar"), "boost site öne çıkar"],
    ["sites/lowered", TX("Aşağı çekilenler"), "lower site"],
    ["sites/blocked", TX("Engellenenler"), "block engelle site gizle"],
    ["sites/rules", TX("Engel kuralları"), "ublacklist rules liste"],
    ["bangs/own", TX("Kendi bang'lerin"), "bang kısayol"],
    ["bangs/ready", TX("Hazır bang'ler"), "bang !g !w"],
    ["bangs/lenses", TX("Lensler"), "lens filtre ön ayar"],
    ["privacy", TX("Gizli görünüm"), "private view spy proxy anonim"],
    ["privacy", TX("Takip parametrelerini temizle"), "utm fbclid gclid tracking izleme"],
    ["privacy", TX("Aramaları tarayıcı geçmişine yazma"), "history geçmiş"],
    ["privacy", TX("Son aramaları hatırla"), "recent history geçmiş"],
    ["privacy", TX("Sohbet geçmişini tut"), "chat history geçmiş ai sohbet sil"],
    ["privacy", TX("Tüm motorlar Tor üzerinden"), "tor zorla force onion proxy anonim ip"],
    ["privacy", TX("Açılan sonuç geçmişi"), "geçmiş sil history"],
    [
        "privacy/frontends",
        TX("Gizlilik ön yüzleri"),
        "invidious nitter redlib frontend youtube twitter reddit",
    ],
    ["data", TX("Ayarları başka cihaza taşı"), "paylaş share export bağlantı"],
    ["data", TX("Yedek dosyası"), "yedek backup json dışa aktar içe aktar export import"],
    ["data", TX("Tüm ayarları sıfırla"), "reset varsayılan"],
    ["advanced", TX("AI Modu ve özet"), "ai llm openai ollama özet yapay zekâ sohbet chat model"],
    ["advanced", "Google CSE", "google programmable search cx"],
    ["advanced", TX("Arama günlüğünü göster"), "log terminal hata debug motor neden"],
    ["advanced", TX("Klavye kısayolları"), "keyboard shortcut kısayol tuş"],
];
const norm = (x: string) =>
    x
        .toLocaleLowerCase("tr")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/ı/g, "i");

function SettingsSearch({
    engines,
    go,
    slash,
}: {
    slash: string;
    engines: Engine[];
    go: (id: Place, target?: string) => void;
}) {
    const [q, setQ] = useState("");
    const [open, setOpen] = useState(false);
    const [sel, setSel] = useState(0);
    const ref = useRef<HTMLInputElement>(null);
    const all = useMemo(
        () => [
            ...INDEX,
            ...engines.map(
                (e) => ["engines", e.name, "motor engine " + e.category] as [Place, string, string],
            ),
        ],
        [engines],
    );
    const hits = useMemo(() => {
        const t = norm(q.trim());
        if (!t) return [];
        return all
            .filter(([, title, kw]) => norm(T(title) + " " + title + " " + kw).includes(t))
            .sort((a, b) => Number(!norm(T(a[1])).startsWith(t)) - Number(!norm(T(b[1])).startsWith(t)))
            .slice(0, 8);
    }, [q, all, uiLang()]);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const t = e.target as HTMLElement;
            if (
                slash.length === 1 &&
                normKey(e.key) === slash &&
                !e.ctrlKey &&
                !e.metaKey &&
                !e.altKey &&
                !t.closest("input, textarea, select")
            ) {
                e.preventDefault();
                ref.current?.focus();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [slash]);
    const pick = (h: [Place, string, string]) => {
        go(h[0], T(h[1]));
        setQ("");
        setOpen(false);
        ref.current?.blur();
    };
    return (
        <div className="relative w-full">
            <div className="flex h-12 items-center gap-3 rounded-full bg-foreground/[0.05] pl-5 pr-3 ring-inset ring-brand/45 transition-[background-color,box-shadow] hover:bg-foreground/[0.07] focus-within:ring-2 dark:bg-white/[0.07] dark:hover:bg-white/[0.09]">
                <Search className="size-4 shrink-0 text-muted-foreground" />
                <input
                    ref={ref}
                    value={q}
                    placeholder={T("Ayarlarda ara…")}
                    aria-label={T("Ayarlarda ara")}
                    role="combobox"
                    aria-expanded={open && hits.length > 0}
                    aria-controls="set-hits"
                    onChange={(e) => {
                        setQ(e.target.value);
                        setSel(0);
                        setOpen(true);
                    }}
                    onFocus={() => setOpen(true)}
                    onBlur={() => setTimeout(() => setOpen(false), 120)}
                    onKeyDown={(e) => {
                        if (e.key === "ArrowDown") {
                            e.preventDefault();
                            setSel((i) => Math.min(i + 1, hits.length - 1));
                        } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            setSel((i) => Math.max(i - 1, 0));
                        } else if (e.key === "Enter" && hits[sel]) {
                            e.preventDefault();
                            pick(hits[sel]);
                        } else if (e.key === "Escape") {
                            setQ("");
                            ref.current?.blur();
                        }
                    }}
                    className="min-w-0 flex-1 peer bg-transparent outline-none text-[15px] placeholder:text-muted-foreground"
                />
                {slash.length === 1 && (
                    <kbd
                        aria-hidden
                        className="pointer-events-none hidden size-7 shrink-0 place-items-center rounded-full bg-foreground/[0.06] font-sans text-[13px] text-muted-foreground peer-focus:hidden sm:grid"
                    >
                        {slash}
                    </kbd>
                )}
            </div>
            <AnimatePresence>
                {open && q.trim() && (
                    <motion.ul
                        id="set-hits"
                        role="listbox"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4, transition: { duration: 0.1 } }}
                        transition={{ duration: 0.16, ease: EASE }}
                        className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl bg-popover p-1.5 shadow-xl shadow-black/15 ring-1 ring-foreground/5"
                    >
                        {hits.length ? (
                            hits.map((h, i) => {
                                const secLabel = ALL.find((x) => x.id === h[0].split("/")[0])!;
                                return (
                                    <li
                                        key={h[0] + h[1]}
                                        role="option"
                                        aria-selected={i === sel}
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            pick(h);
                                        }}
                                        onMouseEnter={() => setSel(i)}
                                        className={cn(
                                            "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm",
                                            i === sel && "bg-muted",
                                        )}
                                    >
                                        <secLabel.icon
                                            className="size-4 shrink-0 text-muted-foreground"
                                            strokeWidth={1.75}
                                        />
                                        <span className="flex-1 truncate">{T(h[1])}</span>
                                        <span className="text-xs text-muted-foreground">
                                            {T(secLabel.label)}
                                        </span>
                                        {i === sel && (
                                            <CornerDownLeft className="size-3.5 text-muted-foreground" />
                                        )}
                                    </li>
                                );
                            })
                        ) : (
                            <li className="px-3 py-3 text-sm text-muted-foreground">
                                {T("“{q}” için ayar bulunamadı", { q })}
                            </li>
                        )}
                    </motion.ul>
                )}
            </AnimatePresence>
        </div>
    );
}

/* ---------- building blocks ---------- */

/** A titled stack of tinted pieces: one surface, small gaps, no boxes inside boxes. Every child is a piece. */
function Panel({
    title,
    desc,
    action,
    children,
    className,
    tag,
    lock,
}: {
    lock?: keyof Settings;
    title?: string;
    desc?: ReactNode;
    action?: ReactNode;
    children: ReactNode;
    className?: string;
    tag?: string;
}) {
    const pinned = !!lock && isLocked(lock);
    return (
        <section data-setting={tag ?? title}>
            {(title || action || pinned) && (
                <div className="mb-3.5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 px-1">
                    <div className="min-w-[min(100%,13rem)] flex-1">
                        <h2 className="text-[16px] font-medium">{title}</h2>
                        {desc && (
                            <div className="mt-0.5 text-[13.5px] leading-snug text-muted-foreground">
                                {typeof desc === "string" ? <Hint text={desc} /> : desc}
                            </div>
                        )}
                        {pinned && (
                            <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                                <Lock className="size-3.5" />
                                {T("Sunucu yöneticisi sabitledi")}{" "}
                                <code className="font-mono text-[11.5px]">{lockName(lock!)}</code>
                            </p>
                        )}
                    </div>
                    {!pinned && action}
                </div>
            )}
            <div
                className={cn(
                    "flex flex-col gap-0.5 [&>*]:rounded-[5px] [&>*]:bg-foreground/[0.05] dark:[&>*]:bg-white/[0.085] [&>*:first-child]:rounded-t-[22px] [&>*:last-child]:rounded-b-[22px]",
                    className,
                    pinned && "opacity-50",
                )}
                inert={pinned || undefined}
            >
                {children}
            </div>
        </section>
    );
}

/** Only the first sentence of a long explanation; the rest opens in place. */
function Hint({ text }: { text: string }) {
    const [open, setOpen] = useState(false);
    const m = /^(.{18,}?(?:[^\s.]{2}[.!?](?=\s)|。))\s*(.+)$/s.exec(text);
    if (!m) return <>{text}</>;
    return (
        <>
            {open ? text : m[1]}{" "}
            <button
                type="button"
                aria-expanded={open}
                aria-label={open ? T("Daha az göster") : T("Daha fazla göster")}
                onClick={() => setOpen(!open)}
                className={cn(
                    "relative inline-grid size-4 translate-y-[3px] place-items-center rounded-full transition-colors after:absolute after:-inset-2 after:content-[''] hover:text-foreground",
                    open && "text-foreground",
                )}
            >
                <Info className="size-3.5" />
            </button>
        </>
    );
}

function Row({
    title,
    hint,
    children,
    lock,
    icon,
}: {
    icon?: ComponentType<{ className?: string; strokeWidth?: number }>;
    title: string;
    hint?: ReactNode;
    children: ReactNode;
    lock?: keyof Settings;
}) {
    const pinned = lock && isLocked(lock),
        Icon = icon ?? (lock && ROW_ICON[lock]);
    return (
        <div
            data-setting={title}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-6"
        >
            <div className="flex min-w-[min(100%,15rem)] flex-1 items-center gap-4 sm:gap-5">
                {Icon && <Icon className="size-[21px] shrink-0 text-foreground/80" strokeWidth={1.75} />}
                <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium">{title}</p>
                    {hint && (
                        <div className="mt-0.5 max-w-[58ch] text-[13.5px] leading-snug text-muted-foreground">
                            {typeof hint === "string" ? <Hint text={hint} /> : hint}
                        </div>
                    )}
                    {pinned && (
                        <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                            <Lock className="size-3.5" />
                            {T("Sunucu yöneticisi sabitledi")}{" "}
                            <code className="font-mono text-[11.5px]">{lockName(lock!)}</code>
                        </p>
                    )}
                </div>
            </div>
            <div
                className={cn("max-w-full shrink-0", pinned && "pointer-events-none opacity-50")}
                aria-disabled={pinned || undefined}
                inert={pinned || undefined}
            >
                {children}
            </div>
        </div>
    );
}

/** The picture in front of a row, by the setting it changes. */
const ROW_ICON: Partial<Record<keyof Settings, ComponentType<{ className?: string; strokeWidth?: number }>>> =
    {
        ui: Languages,
        lang: MapPin,
        autocomplete: TextCursorInput,
        suggestFrom: Server,
        trends: TrendingUp,
        instant: Calculator,
        newTab: SquareArrowOutUpRight,
        safe: ShieldCheck,
        diversity: Shuffle,
        slopFilter: Filter,
        smallWeb: Sprout,
        favicons: ImageIcon,
        sitelinks: ListTree,
        markVisited: CheckCheck,
        paywall: CircleDollarSign,
        archiveLink: Archive,
        infoPanel: PanelRight,
        related: Search,
        webNews: Newspaper,
        webSocial: Users,
        discussions: MessagesSquare,
        media: Play,
        mapView: MapIcon,
        enginePanel: Activity,
        spyView: HatGlasses,
        spyMode: Layers,
        cleanLinks: Link2Off,
        noHistory: EyeOff,
        keepHistory: History,
        keepChats: MessagesSquare,
        torOnly: Waypoints,
        devLog: Terminal,
        radius: SquareRoundCorner,
        scale: ALargeSmall,
        density: Rows3,
        motion: Sparkle,
        bangs: Zap,
    };

/** Name, sentence and a switch: the most common row. */
/** Plain http to anything but this machine or an onion service: the internet provider can read every request. */
const insecure = () =>
    typeof location !== "undefined" &&
    location.protocol === "http:" &&
    !/^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$|\.onion$/i.test(location.hostname);

function Switch({ k, title, hint, s, update }: SP & { k: keyof Settings; title: string; hint?: ReactNode }) {
    return (
        <Row lock={k} title={title} hint={hint}>
            <Toggle
                label={title}
                on={s[k] as boolean}
                onChange={(v) => update({ [k]: v } as Partial<Settings>)}
            />
        </Row>
    );
}

function Segmented<T extends string>({
    value,
    options,
    onChange,
    id,
    plain,
}: {
    plain?: boolean;
    value: T;
    options: { id: T; label: string; icon?: ComponentType<{ className?: string }>; count?: number }[];
    onChange: (v: T) => void;
    id: string;
}) {
    return (
        <div
            role="radiogroup"
            onKeyDown={(e) =>
                onRadioKey(
                    e,
                    options.map((o) => o.id),
                    value,
                    onChange,
                )
            }
            className={cn(
                "inline-flex max-w-full flex-wrap rounded-[22px] p-1 dark:bg-white/[0.06]",
                plain ? "bg-muted" : "bg-background",
            )}
        >
            {options.map((o) => (
                <button
                    key={o.id}
                    role="radio"
                    aria-checked={value === o.id}
                    tabIndex={value === o.id ? 0 : -1}
                    onClick={() => onChange(o.id)}
                    className={cn(
                        "relative flex items-center gap-1.5 rounded-full px-3.5 text-sm transition-colors pointer-coarse:h-10",
                        plain ? "h-9" : "h-8",
                        value === o.id ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                >
                    {value === o.id && (
                        <motion.span
                            layoutId={"seg-" + id}
                            className={cn(
                                "absolute inset-0 rounded-full shadow-sm dark:bg-white/[0.14]",
                                plain ? "bg-background" : "bg-muted",
                            )}
                            transition={{ type: "spring", stiffness: 520, damping: 38 }}
                        />
                    )}
                    {o.icon && <o.icon className="relative size-3.5" />}
                    <span className="relative">{o.label}</span>
                    {!!o.count && (
                        <span className="relative font-mono text-[11.5px] tabular-nums text-muted-foreground">
                            {o.count}
                        </span>
                    )}
                    <Ripple />
                </button>
            ))}
        </div>
    );
}

const main =
    "flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 text-sm text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50";
const tool =
    "grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground pointer-coarse:size-10";
const btn =
    "flex h-9 items-center gap-2 rounded-full bg-background px-4 dark:bg-white/[0.09] text-sm transition-colors hover:bg-accent dark:hover:bg-white/[0.14]";
const dot = (route?: string) =>
    !route
        ? "bg-muted-foreground/40"
        : route === "suspended"
          ? "bg-red-500"
          : route === "tor"
            ? "bg-violet-500"
            : "bg-emerald-500";

/* ---------- sections ---------- */

type SP = { s: Settings; update: Upd };

const pick = "h-9 max-w-full rounded-full bg-background px-4 text-sm dark:bg-white/[0.09]";

function General({ s, update }: SP) {
    return (
        <>
            <Panel title={T("Dil")}>
                <Row
                    lock="ui"
                    title={T("Arayüz dili")}
                    hint={
                        isLocked("ui")
                            ? T("Menüler, düğmeler ve açıklamalar bu dilde görünür")
                            : T(
                                  "Dil seçimini hatırlamak için yalnızca dil kodunu 180 gün boyunca bir çerezde saklarız.",
                              )
                    }
                >
                    <Dropdown
                        label={T("Arayüz dili")}
                        align="end"
                        value={s.ui}
                        onChange={(ui) => update({ ui })}
                        options={UI_LANGS.map(([value, label]) => ({ value, label }))}
                        className={pick}
                    />
                </Row>
                <Row
                    lock="lang"
                    title={T("Dil ve bölge")}
                    hint={T(
                        "Motorlara hangi dilde ve hangi ülke için sonuç istediğimizi söyler. Örneğin Türkçe seçiliyken “banka” araması Türkiye’deki bankaları öne alır. Konumun hiçbir zaman kullanılmaz.",
                    )}
                >
                    <Dropdown
                        label={T("Dil ve bölge")}
                        align="end"
                        value={s.lang}
                        onChange={(lang) => update({ lang })}
                        options={LANGS.map(([value, label]) => ({ value, label }))}
                        className={pick}
                    />
                </Row>
            </Panel>
            <Panel title={T("Arama")}>
                <Switch
                    s={s}
                    update={update}
                    k="autocomplete"
                    title={T("Otomatik tamamlama")}
                    hint={T(
                        "Yazarken arama kutusunun altında tahminler çıkar. Öneriler sunucumuz üzerinden alınır; tarayıcın hiçbir öneri sağlayıcısına bağlanmaz.",
                    )}
                />
                {s.autocomplete && (
                    <Row
                        lock="suggestFrom"
                        title={T("Öneri kaynağı")}
                        hint={T(
                            "Tahminlerin hangi servisten geleceği. İsteği sunucumuz gönderir, servis seni görmez. Otomatik: Bing, resimli öneriler ve yedekte DuckDuckGo.",
                        )}
                    >
                        <Dropdown
                            label={T("Öneri kaynağı")}
                            align="end"
                            value={s.suggestFrom ?? ""}
                            onChange={(suggestFrom) => update({ suggestFrom })}
                            options={[
                                { value: "", label: T("Otomatik") },
                                ...SUGGEST_FROM.map(([value, label]) => ({ value, label })),
                            ]}
                            className={pick}
                        />
                    </Row>
                )}
                <Switch
                    s={s}
                    update={update}
                    k="trends"
                    title={T("Trend aramalar")}
                    hint={T(
                        "Arama kutusuna basınca ülkendeki popüler aramalar çıkar. Listeyi Google’dan sunucumuz alır, tarayıcın Google’a bağlanmaz.",
                    )}
                />
                <Switch
                    s={s}
                    update={update}
                    k="instant"
                    title={T("Anlık cevaplar")}
                    hint={T("Hesap makinesi, döviz, hava durumu, bilgi kartları")}
                />
                <Switch s={s} update={update} k="newTab" title={T("Sonuçları yeni sekmede aç")} />
                <Row
                    lock="safe"
                    title={T("Güvenli arama")}
                    hint={T(
                        "Yetişkin içeriği süzer. Seçim her motora kendi filtre ayarı olarak iletilir. Sıkı modda görsel ve video aramalarına filtresi olmayan motorlar katılmaz; ikon, stok fotoğraf ve film veritabanları gibi zaten güvenli olanlar kalır.",
                    )}
                >
                    <Segmented
                        id="safe"
                        value={String(s.safe ?? 1) as "0" | "1" | "2"}
                        onChange={(v) => update({ safe: Number(v) as 0 | 1 | 2 })}
                        options={[
                            { id: "0", label: T("Kapalı") },
                            { id: "1", label: T("Orta") },
                            { id: "2", label: T("Sıkı") },
                        ]}
                    />
                </Row>
            </Panel>
        </>
    );
}

/** One line per category with a switch for all of it; its engines open underneath. */
function Engines({ s, update, engines, find }: SP & { engines: Engine[]; find: string }) {
    const [q, setQ] = useState(find);
    const [open, setOpen] = useState<string | null>(null);
    const groups = useMemo(() => {
        const m = new Map<string, Engine[]>();
        for (const e of engines) m.set(e.category, [...(m.get(e.category) ?? []), e]);
        return [...m];
    }, [engines]);
    const setOff = (ids: string[], off: boolean) =>
        update((prev) => ({
            disabled: off
                ? [...new Set([...prev.disabled, ...ids])]
                : prev.disabled.filter((x) => !ids.includes(x)),
        }));
    const t = norm(q.trim());
    const shown = groups
        .map(([cat, all]) => [cat, all, t ? all.filter((e) => norm(e.name).includes(t)) : all] as const)
        .filter(([, , hit]) => hit.length);
    const pinned = isLocked("disabled");
    if (!engines.length)
        return (
            <Panel>
                <p className="px-5 py-6 text-sm text-muted-foreground">{T("Motor listesi yükleniyor…")}</p>
            </Panel>
        );
    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-center gap-4">
                <SearchField value={q} onChange={setQ} label={T("Motor ara…")} />
                {s.disabled.length > 0 && !pinned && (
                    <button
                        type="button"
                        onClick={() => update({ disabled: [] })}
                        className="shrink-0 text-sm text-brand-text hover:underline"
                    >
                        {T("Hepsini aç")}
                    </button>
                )}
            </div>
            {pinned && (
                <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                    <Lock className="size-3.5" />
                    {T("Sunucu yöneticisi sabitledi")}{" "}
                    <code className="font-mono text-[12px]">{lockName("disabled")}</code>
                </p>
            )}
            <Panel>
                {shown.map(([cat, all, hit]) => {
                    const on = all.filter((e) => !s.disabled.includes(e.id)).length,
                        isOpen = !!t || open === cat,
                        name = CAT_LABEL[cat] ? T(CAT_LABEL[cat]) : cat;
                    return (
                        <div key={cat}>
                            <div className="flex items-center gap-4 pr-4 sm:pr-5">
                                <button
                                    type="button"
                                    aria-expanded={isOpen}
                                    onClick={() => setOpen(isOpen ? null : cat)}
                                    className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-4 text-left sm:pl-5"
                                >
                                    <ChevronDown
                                        className={cn(
                                            "size-4 shrink-0 text-muted-foreground transition-transform",
                                            !isOpen && "-rotate-90",
                                        )}
                                    />
                                    <span className="min-w-0">
                                        <span className="block text-[15px]">{name}</span>
                                        <span
                                            className={cn(
                                                "block text-[13.5px]",
                                                on ? "text-muted-foreground" : "text-red-500",
                                            )}
                                        >
                                            {on
                                                ? T("{a}/{b} motor açık", { a: on, b: all.length })
                                                : T("Hepsi kapalı: bu sekmede sonuç çıkmaz")}
                                        </span>
                                    </span>
                                </button>
                                <span inert={pinned || undefined} className={cn(pinned && "opacity-50")}>
                                    <Toggle
                                        label={name}
                                        on={on > 0}
                                        onChange={(v) =>
                                            setOff(
                                                all.map((e) => e.id),
                                                !v,
                                            )
                                        }
                                    />
                                </span>
                            </div>
                            {isOpen && (
                                <ul
                                    inert={pinned || undefined}
                                    className="grid gap-x-8 px-4 pb-3 sm:grid-cols-2 sm:pl-12 sm:pr-5"
                                >
                                    {hit.map((e) => {
                                        const off = s.disabled.includes(e.id);
                                        return (
                                            <li
                                                key={e.id}
                                                data-setting={e.name}
                                                className="flex items-center gap-3 border-t border-border/70 py-2"
                                            >
                                                <span
                                                    className={cn(
                                                        "min-w-0 flex-1 truncate text-sm",
                                                        off && "text-muted-foreground",
                                                    )}
                                                >
                                                    {e.name}
                                                </span>
                                                <Toggle
                                                    small
                                                    label={T("{name} motoru", { name: e.name })}
                                                    on={!off}
                                                    onChange={(v) => setOff([e.id], !v)}
                                                />
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    );
                })}
                {!shown.length && (
                    <p className="px-5 py-5 text-sm text-muted-foreground">
                        {T("Bu filtreye uyan motor yok")}
                    </p>
                )}
            </Panel>
        </div>
    );
}

function SearchField({
    value,
    onChange,
    label,
}: {
    value: string;
    onChange: (v: string) => void;
    label: string;
}) {
    return (
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-foreground/[0.05] px-4 ring-inset ring-brand/45 transition-[background-color,box-shadow] hover:bg-foreground/[0.07] focus-within:ring-2 dark:bg-white/[0.07] dark:hover:bg-white/[0.09]">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={label}
                aria-label={label}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
        </label>
    );
}

function ResultsSec({ s, update }: SP) {
    const p = { s, update };
    return (
        <>
            <Panel title={T("Sıralama")}>
                <Switch
                    {...p}
                    k="diversity"
                    title={T("Site çeşitliliği")}
                    hint={T("Aynı siteden en fazla 2 sonuç")}
                />
                <Switch
                    {...p}
                    k="slopFilter"
                    title={T("İçerik çiftliği filtresi")}
                    hint={T(
                        "Yapay zekâyla üretilmiş içerik siteleri ve reklam dolu SEO sayfaları geriye alınır",
                    )}
                />
                <Switch
                    {...p}
                    k="smallWeb"
                    title={T("Küçük web modu")}
                    hint={T(
                        "Kişisel ve bağımsız siteler öne, büyük platformlar ve içerik çiftlikleri geriye alınır",
                    )}
                />
            </Panel>
            <Panel title={T("Sonuç satırı")}>
                <Switch
                    {...p}
                    k="favicons"
                    title={T("Site simgeleri")}
                    hint={T(
                        "Her sonucun solundaki sitenin logosu. Kapalıyken sadece baş harf görünür. Simgeler sunucumuz üzerinden gelir; siteler seni görmez.",
                    )}
                />
                <Switch
                    {...p}
                    k="sitelinks"
                    title={T("Site bağlantıları")}
                    hint={T(
                        "Bir sitenin adını arayınca (örneğin “github”) ilk sonucun altında Hakkında, Blog gibi sayfaları.",
                    )}
                />
                <Switch
                    {...p}
                    k="markVisited"
                    title={T("Açtığım sonuçları işaretle")}
                    hint={T("Daha önce açtığın sonuçlar mor görünür. Liste yalnızca bu tarayıcıda tutulur")}
                />
                <Switch
                    {...p}
                    k="paywall"
                    title={T("Ücretli içerik rozeti")}
                    hint={T("Makaleleri genelde abonelikle açan sitelerde küçük bir rozet gösterir")}
                />
                <Switch
                    {...p}
                    k="archiveLink"
                    title={T("Arşiv bağlantısı")}
                    hint={T(
                        "Her sonucun işlemlerine Wayback Machine kopyası eklenir. Silinmiş ya da değişmiş sayfalar için",
                    )}
                />
            </Panel>
            <Panel
                title={T("Sonuç sayfasındaki parçalar")}
                desc={T("Kapattığın parça hiç yüklenmez, sayfa daha sade ve hızlı olur")}
            >
                <Switch
                    {...p}
                    k="infoPanel"
                    title={T("Bilgi paneli")}
                    hint={T(
                        "Sağ tarafta konunun resmi, kısa tanımı ve özeti. Resim sunucumuz üzerinden gelir.",
                    )}
                />
                <Switch {...p} k="related" title={T("İlgili aramalar")} />
                <Switch
                    {...p}
                    k="webNews"
                    title={T("Haber şeridi")}
                    hint={T(
                        "Web aramalarında konuyla ilgili son bir ayın haberleri. Uygun haber yoksa görünmez.",
                    )}
                />
                <Switch
                    {...p}
                    k="webSocial"
                    title={T("Sosyal akış")}
                    hint={T(
                        "Web aramalarında Instagram, TikTok, X ve YouTube videoları. Küçük resimler sunucumuz üzerinden gelir.",
                    )}
                />
                <Switch
                    {...p}
                    k="discussions"
                    title={T("Tartışmalar")}
                    hint={T(
                        "Reddit, Hacker News, Stack Overflow ve forum sonuçları ayrı bir kutuda toplanır.",
                    )}
                />
                <Switch
                    {...p}
                    k="media"
                    title={T("Medya oynatıcı")}
                    hint={T(
                        "Video ve müzik sonuçlarını sayfadan ayrılmadan oynat. Oynatıcı ancak tıklayınca yüklenir.",
                    )}
                />
                <Switch
                    {...p}
                    k="mapView"
                    title={T("Harita")}
                    hint={T(
                        "Haritalar sekmesinde sonuçlar haritada gösterilir. Harita parçaları sunucumuz üzerinden gelir.",
                    )}
                />
                <Switch
                    {...p}
                    k="enginePanel"
                    title={T("Motor durumu kutusu")}
                    hint={T("Hangi motorun kaç sonuç bulduğu ve ne kadar sürede yanıt verdiği.")}
                />
            </Panel>
            {s.mapView && <PlaceSources {...p} />}
        </>
    );
}

/** Where the maps tab looks up more about a place: one switch per source the server offers. */
function PlaceSources({ s, update }: SP) {
    const [list, setList] = useState<{ id: string; name: string; desc: string }[] | null>(null);
    useEffect(() => {
        fetch("/api/placesources")
            .then((x) => (x.ok ? x.json() : null))
            .then(
                (j) => Array.isArray(j) && setList(j),
                () => {},
            );
    }, []);
    if (!list?.length) return null;
    const off = s.placeOff ?? [];
    return (
        <Panel
            title={T("Yer ayrıntısı kaynakları")}
            desc={T(
                "Haritada bir yeri açınca saatleri, iletişim bilgisini ve fotoğrafları bunlardan toplarız. İstekleri sunucumuz gönderir, servisler seni görmez",
            )}
        >
            {list.map((x) => (
                <Row key={x.id} lock="placeOff" icon={Globe} title={x.name} hint={T(x.desc)}>
                    <Toggle
                        label={x.name}
                        on={!off.includes(x.id)}
                        onChange={(v) =>
                            update({ placeOff: v ? off.filter((y) => y !== x.id) : [...off, x.id] })
                        }
                    />
                </Row>
            ))}
        </Panel>
    );
}

function Frontends({ s, update }: SP) {
    return (
        <Panel desc="">
            {FRONTENDS.map((k) => (
                <Row
                    key={k}
                    icon={ArrowUpRight}
                    title={FRONTEND_INFO[k].site}
                    hint={T("{alt} adresi, örneğin {ex}", {
                        alt: FRONTEND_INFO[k].alt,
                        ex: FRONTEND_INFO[k].example,
                    })}
                >
                    <input
                        value={s.frontends?.[k] ?? ""}
                        placeholder={FRONTEND_INFO[k].example}
                        aria-label={T("{site} ön yüz adresi", { site: FRONTEND_INFO[k].site })}
                        spellCheck={false}
                        onChange={(e) =>
                            update({
                                frontends: { ...s.frontends, [k]: e.target.value.trim().replace(/\/+$/, "") },
                            })
                        }
                        className={cn(field, "w-72 max-w-full")}
                    />
                </Row>
            ))}
        </Panel>
    );
}

function PrivacySec({ s, update, tor }: SP & { tor: { on: boolean; mode?: string } | null }) {
    const p = { s, update };
    const [cleared, setCleared] = useState(false);
    const [nChats, setNChats] = useState(0);
    const [sure, setSure] = useState(false);
    useEffect(() => setNChats(loadChats().length), []);
    const modes: Record<string, string> = {
        fallback: T("doğrudan, engellenince Tor"),
        prefer: T("önce Tor, olmazsa doğrudan"),
        always: T("her zaman Tor"),
    };
    const spyModes = (
        [
            { id: "private", label: T("Gizli") },
            { id: "live", label: T("Canlı") },
            { id: "reader", label: T("Okuyucu") },
        ] as { id: SpyMode; label: string }[]
    ).filter((m) => getSpy()[m.id]);
    return (
        <>
            <Panel title={T("Siteler")}>
                <Switch
                    {...p}
                    k="spyView"
                    title={T("Gizli görünüm")}
                    hint={T(
                        "Sonuçlar, görseller ve videolar Encriva içinde Tor üzerinden, scriptler kaldırılarak açılır. Site IP adresini, tarayıcını ve çerezlerini görmez. Kapalıysa bağlantılar doğrudan siteye gider.",
                    )}
                />
                {s.spyView && spyModes.length > 0 && (
                    <Row
                        lock="spyMode"
                        title={T("Sonuçların açılacağı görünüm")}
                        hint={T(
                            "Gizli: scriptler kaldırılır, hızlıdır. Okuyucu: sadece makale metni. Canlı: scriptler ayrı bir kutudaki tarayıcıda çalışır, daha yavaştır.",
                        )}
                    >
                        <Segmented
                            id="spy-mode"
                            value={spyModes.some((m) => m.id === s.spyMode) ? s.spyMode : spyModes[0].id}
                            onChange={(spyMode) => update({ spyMode })}
                            options={spyModes}
                        />
                    </Row>
                )}
                <Switch
                    {...p}
                    k="cleanLinks"
                    title={T("Takip parametrelerini temizle")}
                    hint={T(
                        "Sitelerin seni izlemek için adrese eklediği etiketleri ({a}, {b}, {c}) sonucu açmadan önce siler. Sayfa aynı açılır, site nereden geldiğini öğrenemez.",
                        { a: "utm_", b: "fbclid", c: "gclid" },
                    )}
                />
            </Panel>
            <Panel title={T("Bu tarayıcıda tutulanlar")}>
                <Switch
                    {...p}
                    k="noHistory"
                    title={T("Aramaları tarayıcı geçmişine yazma")}
                    hint={T(
                        "Aranan kelimeler adres çubuğunda ve sekme başlığında görünmez, bu yüzden tarayıcı geçmişine de düşmez. Sayfayı yenileyince arama kaybolur. Adres çubuğundan yapılan aramaları tarayıcı yine kaydeder.",
                    )}
                />
                <Switch
                    {...p}
                    k="keepHistory"
                    title={T("Son aramaları hatırla")}
                    hint={T(
                        "Aradıkların, arama kutusuna tıklayınca listelenir. Sadece bu tarayıcıda saklanır",
                    )}
                />
                <Switch
                    {...p}
                    k="keepChats"
                    title={T("Sohbet geçmişini tut")}
                    hint={T(
                        "AI Modu'ndaki son 50 sohbet kenar çubuğunda listelenir. Sadece bu tarayıcıda saklanır",
                    )}
                />
                <Row
                    icon={Trash2}
                    title={T("Kayıtlı sohbetler")}
                    hint={T("AI Modu'nda bu tarayıcıya kaydedilen sohbetler. Silince geri gelmez")}
                >
                    <button
                        className={btn}
                        disabled={!nChats}
                        onClick={() => {
                            if (!sure) {
                                setSure(true);
                                setTimeout(() => setSure(false), 4000);
                                return;
                            }
                            clearChats();
                            setNChats(0);
                            setSure(false);
                        }}
                    >
                        <Trash2 className="size-4" />
                        {!nChats
                            ? T("Kayıt yok")
                            : sure
                              ? T("Emin misin? Yeniden bas")
                              : T("Tümünü sil ({n})", { n: nChats })}
                    </button>
                </Row>
                <Row
                    icon={Trash2}
                    title={T("Açılan sonuç geçmişi")}
                    hint={T("“Açtığım sonuçları işaretle” için tutulan adresler.")}
                >
                    <button
                        className={btn}
                        onClick={() => {
                            clearVisited();
                            setCleared(true);
                            setTimeout(() => setCleared(false), 2000);
                        }}
                    >
                        {cleared ? <Check className="size-4 text-brand" /> : <Trash2 className="size-4" />}
                        {cleared ? T("Silindi") : T("Geçmişi sil")}
                    </button>
                </Row>
            </Panel>
            <Panel
                title="Tor"
                desc={
                    tor == null
                        ? T("Sunucu durumu okunuyor…")
                        : tor.on
                          ? T("Bu sunucuda Tor çalışıyor · varsayılan: {mode}", {
                                mode: modes[tor.mode ?? ""] ?? tor.mode ?? "",
                            })
                          : T("Bu sunucuda Tor yapılandırılmamış")
                }
            >
                <Row
                    lock="torOnly"
                    title={T("Tüm motorlar Tor üzerinden")}
                    hint={
                        <>
                            <Hint
                                text={T(
                                    "Açıkken bu tarayıcıdan yapılan her aramada motorlara istekler yalnızca Tor ile gider, doğrudan bağlantıya hiç düşmez. Motorlar sunucunun IP'sini görmez; karşılığında aramalar 1-3 sn yavaşlar ve bazı motorlar Tor'u engelleyebilir. Site bağlantıları (alt sayfalar) bu modda alınmaz.",
                                )}
                            />
                            {tor && !tor.on && (
                                <span className="mt-1 block text-red-600 dark:text-red-400">
                                    {T(
                                        "Bu sunucuda Tor yok: açarsan arama hiçbir motora gitmez ve boş döner.",
                                    )}
                                </span>
                            )}
                        </>
                    }
                >
                    <Toggle
                        on={s.torOnly}
                        onChange={(torOnly) => update({ torOnly })}
                        label={T("Tor zorunlu")}
                    />
                </Row>
                {insecure() && (
                    <p role="note" className="px-4 pb-4 text-[13px] text-red-600 sm:px-6 dark:text-red-400">
                        {T(
                            "Bu sayfa HTTPS ile açılmamış: internet sağlayıcın aradıklarını görebilir. Sunucuyu https:// adresinden aç",
                        )}
                    </p>
                )}
            </Panel>
        </>
    );
}

function AdvancedSec({ s, update }: SP) {
    return (
        <>
            <Panel title={T("Motorlar")}>
                <Row
                    lock="gcse"
                    icon={Search}
                    title="Google CSE"
                    hint={T(
                        "Yerleşik Google Programmable Search motoru. programmablesearchengine.google.com'da “Tüm web'de ara” açık bir motor oluştur, kimliğini (cx) buraya yaz. API anahtarı verirsen resmi API kullanılır (günde 100 ücretsiz sorgu); vermezsen Google'ın gömme yolu denenir, Google bunu bazen engeller. Boşsa sunucudaki GOOGLE_CSE_CX kullanılır; o da yoksa Google CSE kapalı kalır. Bilgiler sadece bu tarayıcıda durur.",
                    )}
                >
                    <div className="flex w-72 max-w-full flex-col gap-2">
                        <input
                            value={s.gcse?.cx || ""}
                            onChange={(e) => update({ gcse: { ...s.gcse, cx: e.target.value.trim() } })}
                            placeholder={T("Arama motoru kimliği (cx)")}
                            aria-label={T("Google CSE kimliği")}
                            className={field}
                        />
                        <SecretField
                            value={s.gcse?.key || ""}
                            use={GCSE}
                            onChange={(key) => update((p) => ({ gcse: { ...p.gcse, key } }))}
                            label={T("Google CSE API anahtarı")}
                            placeholder={T("API anahtarı (isteğe bağlı)")}
                        />
                    </div>
                </Row>
                <Switch
                    s={s}
                    update={update}
                    k="devLog"
                    title={T("Arama günlüğünü göster")}
                    hint={T("Sorun ararken motorların ne yaptığını gör")}
                />
            </Panel>
        </>
    );
}

const ACCENTS: [string, string][] = [
    ["#12A594", TX("Camgöbeği")],
    ["#F15A27", TX("Turuncu")],
    ["#E5484D", TX("Kırmızı")],
    ["#D6409F", TX("Pembe")],
    ["#8E4EC6", TX("Mor")],
    ["#3E63DD", TX("Çivit")],
    ["#0090FF", TX("Mavi")],
    ["#30A46C", TX("Yeşil")],
    ["#E8890C", TX("Kehribar")],
    ["#6F6F6F", TX("Gri")],
];
const RADII = [
    { id: "sharp", label: TX("Keskin") },
    { id: "medium", label: TX("Orta") },
    { id: "soft", label: TX("Yumuşak") },
    { id: "pill", label: TX("Hap") },
] as const;

/** A corner drawn at the radius it stands for. */
const corner = (r: string) =>
    function Corner({ className }: { className?: string }) {
        return (
            <span
                aria-hidden
                className={cn("border-l-[1.5px] border-t-[1.5px] border-current", className)}
                style={{ borderTopLeftRadius: r }}
            />
        );
    };
const CORNERS = { sharp: corner("1px"), medium: corner("5px"), soft: corner("9px"), pill: corner("14px") };
const glyph = (px: number) =>
    function Glyph() {
        return (
            <span aria-hidden className="relative leading-none" style={{ fontSize: px }}>
                A
            </span>
        );
    };
const SIZE_ICONS = { s: glyph(11), m: glyph(14), l: glyph(18) };

/** A theme shown as itself: the tile is painted with the theme's own tokens, so it cannot drift from the real thing. */
function ThemeTile({
    id,
    label,
    dark,
    on,
    accent,
    icon: Icon,
    onClick,
    vars,
}: {
    vars?: Record<string, string>;
    id?: string;
    label: string;
    dark: boolean;
    on: boolean;
    accent: string;
    icon?: ComponentType<{ className?: string }>;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={onClick}
            data-theme={id}
            style={
                {
                    ...Object.fromEntries(Object.entries(vars ?? {}).map(([k, v]) => ["--" + k, v])),
                    "--user-accent": accent,
                } as CSSProperties
            }
            className={cn(
                "flex h-[104px] min-w-0 flex-col justify-between rounded-2xl bg-background p-3.5 text-left text-foreground outline-offset-2 transition-shadow",
                dark ? "dark" : "force-light",
                on ? "ring-2 ring-brand" : "ring-1 ring-foreground/10 hover:ring-foreground/30",
            )}
        >
            <span className="flex items-center">
                <span className="font-display text-[22px] font-semibold leading-none">Aa</span>
                <span className="ml-auto flex items-center gap-1" aria-hidden>
                    {["bg-brand", "bg-link", "bg-link-visited"].map((c) => (
                        <i key={c} className={cn("size-2.5 rounded-full", c)} />
                    ))}
                </span>
            </span>
            <span className="flex min-w-0 items-center gap-1.5 text-[13px] leading-tight">
                {Icon && <Icon className="size-3.5 shrink-0 text-muted-foreground" />}
                <span className="min-w-0">{label}</span>
                {on && <Check className="ml-auto size-4 shrink-0 text-brand" />}
            </span>
        </button>
    );
}

const VAR_NAMES: [(typeof THEME_VARS)[number], string][] = [
    ["background", TX("Arka plan")],
    ["foreground", TX("Yazı")],
    ["muted-foreground", TX("Soluk yazı")],
    ["card", TX("Kart")],
    ["popover", TX("Menü")],
    ["muted", TX("Kutu ve düğme")],
    ["link", TX("Bağlantı")],
    ["link-visited", TX("Açılmış bağlantı")],
];
/** Any CSS colour as #rrggbb, for the colour picker. */
function toHex(color: string) {
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    c.fillStyle = color;
    c.fillRect(0, 0, 1, 1);
    return (
        "#" +
        [...c.getImageData(0, 0, 1, 1).data]
            .slice(0, 3)
            .map((n) => n.toString(16).padStart(2, "0"))
            .join("")
    );
}
/** The colours of a theme as CSS to start from. */
function copyTheme(id: string, dark: boolean) {
    const el = document.createElement("div");
    el.className = dark ? "dark" : "force-light";
    if (readyTheme(id)) el.dataset.theme = id;
    document.body.append(el);
    const cs = getComputedStyle(el),
        vars = Object.fromEntries(THEME_VARS.map((k) => [k, toHex(cs.getPropertyValue("--" + k).trim())]));
    el.remove();
    return themeCss(vars);
}
function ThemeEditor({ s, update }: SP) {
    const { css, vars } = s.customTheme;
    const put = (next: string) => update({ customTheme: makeTheme(next) });
    return (
        <div className="mt-4 flex flex-col gap-5 rounded-2xl bg-foreground/[0.04] p-4 dark:bg-white/[0.045] sm:p-5">
            <div className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4 sm:gap-x-4">
                {VAR_NAMES.map(([k, label]) => (
                    <label
                        key={k}
                        className="relative flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg text-[13px] outline-offset-2 outline-brand focus-within:outline-2"
                    >
                        <span
                            className="size-6 shrink-0 rounded-full ring-1 ring-foreground/20"
                            style={{ background: vars[k] ?? `var(--${k})` }}
                        />
                        <span className="min-w-0 leading-tight">{T(label)}</span>
                        <input
                            type="color"
                            value={/^#[0-9a-f]{6}$/i.test(vars[k] ?? "") ? vars[k] : "#808080"}
                            onChange={(e) => put(setThemeVar(css, k, e.target.value))}
                            className="sr-only"
                        />
                    </label>
                ))}
            </div>
            <div>
                <textarea
                    value={css}
                    spellCheck={false}
                    aria-label={T("Tema kodu")}
                    onChange={(e) => put(e.target.value)}
                    className={cn(AREA, "h-64")}
                />
                <p className="mt-2 text-[13px] leading-snug text-muted-foreground">
                    <Hint
                        text={T(
                            "İstediğin CSS'i yazabilirsin. Bu sayfaya yalnızca renkler uygulanır, kodun tamamı arama sayfalarında çalışır. Dış adresten resim ya da yazı tipi yüklenmez.",
                        )}
                    />
                </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                <span className="mr-1 text-muted-foreground">{T("Hazır temadan başla")}</span>
                {[
                    { id: "light", label: TX("Açık"), dark: false },
                    { id: "dark", label: TX("Koyu"), dark: true },
                    ...THEMES,
                ].map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        onClick={() => put(copyTheme(t.id, t.dark))}
                        className="h-8 rounded-lg bg-background px-2.5 transition-colors hover:bg-accent dark:bg-white/[0.07]"
                    >
                        {T(t.label)}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** The results page in small, drawn with the live tokens: every choice beside it shows here at once. */
function LookPreview({ s }: { s: Settings }) {
    const compact = s.density === "compact",
        pill = s.radius === "pill";
    // Corners and text size stay off this page itself, so the preview carries them.
    const ready = s.theme === "custom" || readyTheme(s.theme) ? s.theme : undefined;
    const skin = {
        "--radius": { sharp: "0.3rem", medium: "0.625rem", soft: "0.9rem", pill: "0.9rem" }[s.radius],
    } as CSSProperties;
    const shape = { zoom: { s: 0.9375, m: 1, l: 1.0625 }[s.scale] };
    const rows = [
        ["W", "Wikipedia", "en.wikipedia.org", "Open-source software"],
        ["G", "GitHub", "github.com", "Explore open source"],
        ["M", "Mozilla", "mozilla.org", "Firefox Browser"],
        ["D", "Debian", "debian.org", "The universal operating system"],
    ];
    const by = pickBy(s.layout),
        tabs = [T("Web"), T("Görseller"), T("Haberler")];
    const bar = (w: string) => (
        <span className="block h-1.5 rounded-full bg-foreground/12" style={{ width: w }} />
    );
    return (
        <div
            data-layout={s.layout}
            data-theme={ready}
            style={skin}
            className="overflow-hidden rounded-[22px] bg-background text-foreground ring-1 ring-foreground/10"
        >
            <div aria-hidden style={shape}>
                <div className="flex items-center gap-3 px-5 pt-5">
                    <span className="shrink-0 text-[17px] leading-none">
                        <Wordmark />
                    </span>
                    <span
                        className={cn(
                            "flex h-10 min-w-0 flex-1 items-center gap-2 rounded-(--ctl-r) pl-4 pr-1 text-[13.5px]",
                            by(
                                "bg-card shadow-sm ring-1 ring-foreground/[0.08] dark:bg-white/[0.06]",
                                "bg-(--ctl)",
                            ),
                        )}
                    >
                        <span className="min-w-0 flex-1 truncate">open source</span>
                        <span
                            className={cn(
                                "grid size-8 shrink-0 place-items-center rounded-(--ctl-in) bg-primary text-primary-foreground",
                                by("", ""),
                            )}
                        >
                            <Search className="size-3.5" />
                        </span>
                    </span>
                </div>
                <div
                    className={cn(
                        "text-[12.5px] text-muted-foreground",
                        by("mb-5 mt-2 border-b border-border px-5", "px-5 py-3"),
                    )}
                >
                    <div className={cn("flex w-fit", by("gap-4", "gap-1"))}>
                        {tabs.map((t, i) => (
                            <span
                                key={t}
                                className={by(
                                    cn("-mb-px py-2", !i && "border-b-2 border-brand text-foreground"),
                                    cn(
                                        "rounded-full px-2.5 py-1",
                                        !i && "bg-foreground/[0.08] text-foreground dark:bg-white/[0.1]",
                                    ),
                                )}
                            >
                                {t}
                            </span>
                        ))}
                    </div>
                </div>
                <div
                    className={cn(
                        "mx-5",
                        by(
                            cn("flex flex-col", compact ? "gap-4" : "gap-6"),
                            cn(PIECES, "[&>*]:px-4", compact ? "[&>*]:py-2.5" : "[&>*]:py-4"),
                        ),
                    )}
                >
                    {rows.slice(0, compact ? 4 : 3).map(([l, name, host, title], i) => (
                        <div key={name} className={cn(i > 1 && "hidden xl:block")}>
                            <div className="flex items-center gap-2.5">
                                <span className="grid size-6 shrink-0 place-items-center rounded-(--icon-r) bg-muted text-[11px] text-muted-foreground dark:bg-white/[0.1]">
                                    {l}
                                </span>
                                <span className="min-w-0 flex-1 truncate text-[12.5px]">
                                    {name} <span className="text-muted-foreground">{host}</span>
                                </span>
                                <MoreHorizontal className="size-3.5 text-muted-foreground" />
                            </div>
                            <p
                                className={cn(
                                    "mt-1.5 truncate text-[16px]",
                                    by("", ""),
                                    i === 1 ? "text-link-visited" : "text-link",
                                )}
                            >
                                {title}
                            </p>
                            <div className="mt-2 space-y-1.5">
                                {bar("94%")}
                                {bar("78%")}
                                {!compact && bar("52%")}
                            </div>
                        </div>
                    ))}
                </div>
                <div className={cn(STACK, "m-5 hidden text-[12.5px] xl:flex")}>
                    <div className={cn(SEG, "flex items-center gap-3 p-3.5")}>
                        <span className="size-9 shrink-0 rounded-xl bg-brand/20" />
                        <span className="flex-1 space-y-1.5">
                            {bar("46%")}
                            {bar("70%")}
                        </span>
                    </div>
                    <div className={cn(SEG, "flex items-center justify-between p-3.5")}>
                        <span className="space-y-1.5">{bar("6rem")}</span>
                        <span
                            className={cn(
                                "bg-primary px-3 py-1.5 text-primary-foreground",
                                pill ? "rounded-full" : "rounded-xl",
                            )}
                        >
                            {T("Ara")}
                        </span>
                    </div>
                </div>
                <div className="h-5 xl:hidden" />
            </div>
        </div>
    );
}

const LAYOUT_NAMES: Record<Layout, string> = { classic: TX("Klasik"), kit: TX("Modern") };
/** One look as a small sketch: where the categories are and how results lie on the page. */
function LayoutTile({ id, on, onClick }: { id: Layout; on: boolean; onClick: () => void }) {
    const line = (w: string, c = "bg-foreground/15") => (
        <i className={cn("block h-[3px] rounded-full", c)} style={{ width: w }} />
    );
    const result = (
        <>
            {line("62%", "bg-link/60")}
            {line("88%")}
        </>
    );
    return (
        <button
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={onClick}
            className={cn(
                "rounded-[18px] p-1.5 text-left transition-shadow",
                on ? "ring-2 ring-brand" : "ring-1 ring-foreground/10 hover:ring-foreground/25",
            )}
        >
            <span
                aria-hidden
                data-layout={id}
                className={cn(
                    "block h-[92px] overflow-hidden rounded-[13px] bg-background p-2.5 text-foreground ring-1 ring-inset ring-foreground/[0.06]",
                )}
            >
                {id === "classic" ? (
                    <>
                        <i className="block h-2 w-3/5 rounded-full bg-foreground/10" />
                        <span className="mt-2 flex gap-2 border-b border-foreground/15 pb-1">
                            <i className="-mb-[5px] h-[6px] w-4 border-b-2 border-brand" />
                            {line("14px")}
                            {line("14px")}
                        </span>
                        <span className="mt-2.5 flex flex-col gap-[5px]">
                            {result}
                            <i className="h-0.5" />
                            {result}
                        </span>
                    </>
                ) : (
                    <>
                        <i className="ml-5 block h-2 w-3/5 rounded-full bg-foreground/10" />
                        <span className="mt-2 flex gap-2">
                            <span className="flex flex-col gap-1">
                                <i className="size-3 rounded-full bg-brand" />
                                <i className="size-3 rounded-full bg-foreground/15" />
                                <i className="size-3 rounded-full bg-foreground/15" />
                            </span>
                            <span className="flex flex-1 flex-col gap-0.5 [&>span]:flex [&>span]:flex-col [&>span]:gap-[5px] [&>span]:rounded-[3px] [&>span]:bg-(--seg) [&>span]:p-1.5">
                                <span className="!rounded-t-lg">{result}</span>
                                <span>{result}</span>
                                <span>{result}</span>
                            </span>
                        </span>
                    </>
                )}
            </span>
            <span className="flex min-h-8 items-center gap-1.5 px-1.5 pt-1 text-[13.5px]">
                {T(LAYOUT_NAMES[id])}
                {on && <Check className="ml-auto size-4 text-brand-text" />}
            </span>
        </button>
    );
}

/** A choice shown straight on the page, when the options are the picture. */
function Open({ title, lock, children }: { title: string; lock: keyof Settings; children: ReactNode }) {
    const pinned = isLocked(lock);
    return (
        <section data-setting={title}>
            <h2 className="px-1 text-[16px] font-medium">{title}</h2>
            {pinned && (
                <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                    <Lock className="size-3.5" />
                    {T("Sunucu yöneticisi sabitledi")}{" "}
                    <code className="font-mono text-[11.5px]">{lockName(lock)}</code>
                </p>
            )}
            <div className={cn("mt-3.5", pinned && "opacity-50")} inert={pinned || undefined}>
                {children}
            </div>
        </section>
    );
}

function Look({ s, update }: SP) {
    const base = [
        { id: "light", label: TX("Açık"), icon: Sun },
        { id: "dark", label: TX("Koyu"), icon: Moon },
        { id: "system", label: TX("Sistem"), icon: Monitor },
    ] as const;
    // What "system" would give right now, whatever theme is on.
    const [sysDark, setSysDark] = useState(false);
    useEffect(() => {
        const mq = matchMedia("(prefers-color-scheme: dark)"),
            f = () => setSysDark(mq.matches);
        f();
        mq.addEventListener("change", f);
        return () => mq.removeEventListener("change", f);
    }, []);
    const nowDark = s.theme === "dark" || (s.theme === "system" && sysDark) || !!readyTheme(s.theme)?.dark;
    // The user's own theme starts as a copy of what is on screen, accent included.
    const choose = (id: ThemeId) =>
        update(
            id === "custom"
                ? {
                      theme: id,
                      ...(!s.customTheme.css && { customTheme: makeTheme(copyTheme(s.theme, nowDark)) }),
                  }
                : pickTheme(id),
        );
    const pickLook = (layout: Layout) => update({ layout });
    const own = !ACCENTS.some(([h]) => h.toLowerCase() === s.accent.toLowerCase());
    const ring = "ring-2 ring-offset-[3px] ring-offset-background";
    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 xl:grid-cols-[minmax(0,1fr)_400px]">
            <div className="xl:order-last">
                <div className="xl:sticky xl:top-6">
                    <LookPreview s={s} />
                </div>
            </div>
            <div className="flex min-w-0 flex-col gap-10">
                <Open lock="layout" title={T("Arama görünümü")}>
                    <div
                        role="radiogroup"
                        aria-label={T("Arama görünümü")}
                        onKeyDown={(e) => onRadioKey(e, [...LAYOUTS], s.layout, pickLook)}
                        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
                    >
                        {LAYOUTS.map((id) => (
                            <LayoutTile key={id} id={id} on={s.layout === id} onClick={() => pickLook(id)} />
                        ))}
                    </div>
                    <p className="px-1 pt-3 text-[13.5px] text-muted-foreground">
                        {T(
                            "Ana sayfanın ve sonuçların yerleşimini değiştirir. Tema, renk ve köşeler hepsinde geçerli.",
                        )}
                    </p>
                </Open>
                <Open lock="theme" title={T("Tema")}>
                    <div
                        role="radiogroup"
                        aria-label={T("Tema")}
                        onKeyDown={(e) =>
                            onRadioKey(
                                e,
                                [...base, { id: "custom" }, ...THEMES].map((t) => t.id as ThemeId),
                                s.theme,
                                choose,
                            )
                        }
                    >
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                            {base.map((t) => (
                                <ThemeTile
                                    key={t.id}
                                    label={T(t.label)}
                                    icon={t.icon}
                                    dark={t.id === "dark" || (t.id === "system" && sysDark)}
                                    on={s.theme === t.id}
                                    accent={pickTheme(t.id)(s).accent ?? s.accent}
                                    onClick={() => update(pickTheme(t.id))}
                                />
                            ))}
                            <ThemeTile
                                id={s.customTheme.css ? "custom" : undefined}
                                label={T("Kendi teman")}
                                icon={Code2}
                                vars={s.customTheme.vars}
                                dark={s.customTheme.css ? s.customTheme.dark : nowDark}
                                on={s.theme === "custom"}
                                accent={s.accent}
                                onClick={() => choose("custom")}
                            />
                        </div>
                        <p className="pb-2.5 pt-5 text-[13.5px] text-muted-foreground">
                            {T("Hazır temalar")}
                        </p>
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                            {THEMES.map((t) => (
                                <ThemeTile
                                    key={t.id}
                                    id={t.id}
                                    label={T(t.label)}
                                    dark={t.dark}
                                    on={s.theme === t.id}
                                    accent={s.theme === t.id ? s.accent : accentOf(t.id)}
                                    onClick={() => update(pickTheme(t.id))}
                                />
                            ))}
                        </div>
                    </div>
                    {s.theme === "custom" && <ThemeEditor s={s} update={update} />}
                </Open>
                <Open lock="accent" title={T("Vurgu rengi")}>
                    <div className="flex flex-wrap items-center gap-3.5 pl-1">
                        {ACCENTS.map(([hex, label]) => {
                            const on = s.accent.toLowerCase() === hex.toLowerCase(),
                                name = label,
                                paint = hex;
                            return (
                                <button
                                    key={hex}
                                    type="button"
                                    onClick={() => update({ accent: hex })}
                                    aria-pressed={on}
                                    aria-label={T(name)}
                                    title={T(name)}
                                    className={cn(
                                        "grid size-8 place-items-center rounded-full transition-shadow",
                                        on
                                            ? ring
                                            : "hover:ring-2 hover:ring-foreground/20 hover:ring-offset-[3px] hover:ring-offset-background",
                                    )}
                                    style={{
                                        background: paint,
                                        ...(on && { ["--tw-ring-color" as string]: paint }),
                                    }}
                                >
                                    {on && <Check className="size-4 text-white" strokeWidth={2.5} />}
                                </button>
                            );
                        })}
                        <label
                            title={T("Kendi rengin")}
                            className={cn(
                                "flex h-8 cursor-pointer outline-offset-2 outline-brand focus-within:outline-2 items-center gap-2 rounded-full bg-muted pl-1 pr-3 transition-colors hover:bg-accent dark:bg-white/[0.07]",
                                own && ring,
                            )}
                            style={own ? { ["--tw-ring-color" as string]: s.accent } : undefined}
                        >
                            <span className="size-6 rounded-full" style={{ background: s.accent }} />
                            <span className="font-mono text-[12.5px] uppercase text-muted-foreground">
                                {s.accent}
                            </span>
                            <Pencil className="size-3 text-muted-foreground" />
                            <input
                                type="color"
                                value={s.accent}
                                onChange={(e) => update({ accent: e.target.value })}
                                className="sr-only"
                                aria-label={T("Kendi rengini seç")}
                            />
                        </label>
                    </div>
                </Open>
                <Panel title={T("Düzen")}>
                    <Row
                        lock="radius"
                        title={T("Köşeler")}
                        hint={T("Kutuların, düğmelerin ve arama kutusunun ne kadar yuvarlak olacağı")}
                    >
                        <Segmented
                            id="radius"
                            value={s.radius}
                            onChange={(radius) => update({ radius })}
                            options={RADII.map((r) => ({ id: r.id, label: T(r.label), icon: CORNERS[r.id] }))}
                        />
                    </Row>
                    <Row
                        lock="scale"
                        title={T("Yazı boyutu")}
                        hint={T("Tüm arayüzü birlikte büyütür ya da küçültür")}
                    >
                        <Segmented
                            id="scale"
                            value={s.scale}
                            onChange={(scale) => update({ scale })}
                            options={(
                                [
                                    ["s", TX("Küçük")],
                                    ["m", TX("Normal")],
                                    ["l", TX("Büyük")],
                                ] as const
                            ).map(([id, label]) => ({ id, label: T(label), icon: SIZE_ICONS[id] }))}
                        />
                    </Row>
                    <Row
                        lock="density"
                        title={T("Sonuç yoğunluğu")}
                        hint={T(
                            "Rahat modda sonuçlar ferah ve açıklamalar 3 satır. Sıkı modda ekrana daha çok sonuç sığar, açıklamalar 2 satıra iner.",
                        )}
                    >
                        <Segmented
                            id="density"
                            value={s.density}
                            onChange={(density) => update({ density })}
                            options={[
                                { id: "comfortable", label: T("Rahat"), icon: Rows2 },
                                { id: "compact", label: T("Sıkı"), icon: Rows4 },
                            ]}
                        />
                    </Row>
                    <Row
                        lock="motion"
                        title={T("Animasyonlar")}
                        hint={T(
                            "Sekme çizgisi, menü geçişleri ve açılan kutuların hareketleri. Sistem, işletim sisteminin hareket azaltma ayarını izler; Azalt hepsini kapatır.",
                        )}
                    >
                        <Segmented
                            id="motion"
                            value={s.motion}
                            onChange={(motion) => update({ motion })}
                            options={[
                                { id: "system", label: T("Sistem") },
                                { id: "reduced", label: T("Azalt") },
                            ]}
                        />
                    </Row>
                </Panel>
            </div>
        </div>
    );
}

const LISTS: Record<SiteList, [string, string]> = {
    boosted: [TX("Öne çıkarılanlar"), TX("Bu sitelerin sonuçları listenin başına taşınır")],
    lowered: [TX("Aşağı çekilenler"), TX("Gizlenmez, normal sonuçların altına iner")],
    blocked: [TX("Engellenenler"), TX("Sonuçlarda gösterilmez; istersen tek tıkla görebilirsin")],
};

function Sites({ s, update, list }: SP & { list: SiteList }) {
    const [v, setV] = useState("");
    const items = s[list],
        label = T(LISTS[list][0]);
    const set = (x: string[]) => update({ [list]: x } as Partial<Settings>);
    const host = v
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .split("/")[0];
    const ok = /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) && !items.includes(host);
    return (
        <Panel tag={label} lock={list}>
            <form
                className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 sm:px-5"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (ok) {
                        set([...items, host]);
                        setV("");
                    }
                }}
            >
                <p className="min-w-[min(100%,14rem)] flex-1 text-[14px] text-muted-foreground">
                    {T(LISTS[list][1])}
                </p>
                <div className="flex w-full gap-2 sm:w-80">
                    <input
                        value={v}
                        onChange={(e) => setV(e.target.value)}
                        placeholder="ornek.com"
                        aria-label={T("{list} listesine site ekle", { list: label })}
                        className={cn(field, "flex-1")}
                    />
                    <button disabled={!ok} className={main}>
                        <Plus className="size-4" />
                        {T("Ekle")}
                    </button>
                </div>
            </form>
            {items.map((h) => {
                const fixed = isLocked(list);
                return (
                    <div key={h} className="flex min-h-12 items-center gap-3 px-4 py-1.5 sm:px-5">
                        <SiteIcon host={h} />
                        <span className="min-w-0 flex-1 truncate text-[15px]">{h}</span>
                        {fixed ? (
                            <span
                                title={T("Sunucu yöneticisi sabitledi")}
                                className="grid size-8 place-items-center text-muted-foreground"
                            >
                                <Lock className="size-3.5" />
                            </span>
                        ) : (
                            <button
                                type="button"
                                onClick={() => set(items.filter((x) => x !== h))}
                                aria-label={T("{name} kaldır", { name: h })}
                                className={tool}
                            >
                                <X className="size-4" />
                            </button>
                        )}
                    </div>
                );
            })}
            {!items.length && (
                <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">
                    {T("Liste boş. Sonuçlardaki düğmelerle de ekleyebilirsin.")}
                </p>
            )}
        </Panel>
    );
}

function SiteIcon({ host }: { host: string }) {
    const [ok, setOk] = useState(false);
    return (
        <span className={cn(ICON, "size-6", ok ? ICON_ON : "bg-foreground/10")}>
            <img
                src={favicon(host)}
                alt=""
                loading="lazy"
                className={cn(ICON_IMG, !ok && "absolute opacity-0")}
                onLoad={() => setOk(true)}
            />
            {!ok && <span className="text-[11px] uppercase text-muted-foreground">{host[0]}</span>}
        </span>
    );
}

function LensPanel({ s, update }: SP) {
    const lenses = s.lenses ?? [];
    const empty = { name: "", sites: "", exclude: "", filetype: "", time: "", lang: "" };
    const [ed, setEd] = useState<null | ({ id?: string } & typeof empty)>(null);
    const [err, setErr] = useState("");
    const hosts = (v: string) =>
        v
            .split(/[\s,]+/)
            .map((h) =>
                h
                    .trim()
                    .toLowerCase()
                    .replace(/^https?:\/\//, "")
                    .replace(/^www\./, "")
                    .replace(/\/$/, ""),
            )
            .filter(Boolean);
    const save = () => {
        if (!ed) return;
        const sites = hosts(ed.sites),
            exclude = hosts(ed.exclude),
            ok = (h: string) => /^[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/.test(h);
        if (!ed.name.trim()) return setErr(T("Bir ad ver"));
        if (![...sites, ...exclude].every(ok)) return setErr(T("Site adreslerinden biri geçersiz"));
        if (!/^[a-z0-9]{0,10}$/.test(ed.filetype)) return setErr(T("Dosya türü geçersiz"));
        const l: Lens = {
            id: ed.id ?? "l_" + Math.random().toString(36).slice(2, 10),
            name: ed.name.trim().slice(0, 40),
            sites: sites.slice(0, 50),
            exclude: exclude.slice(0, 50),
            filetype: ed.filetype,
            time: ed.time,
            lang: ed.lang,
        };
        update({ lenses: ed.id ? lenses.map((x) => (x.id === ed.id ? l : x)) : [...lenses, l].slice(0, 30) });
        setEd(null);
        setErr("");
    };
    return (
        <Panel
            title={T("Lensler")}
            desc={T(
                "Siteleri, dosya türünü, tarihi ve dili tek bir ön ayarda topla. Sonuç sayfasındaki filtrelerden seçilir",
            )}
            action={
                !ed && (
                    <button
                        type="button"
                        onClick={() => setEd({ ...empty })}
                        className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    >
                        <Plus className="size-3.5" />
                        {T("Lens ekle")}
                    </button>
                )
            }
        >
            {ed && (
                <div className="p-4 sm:p-5">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1.5 text-[13px] text-muted-foreground">
                            {T("Ad")}
                            <input
                                className={field}
                                value={ed.name}
                                onChange={(e) => setEd({ ...ed, name: e.target.value })}
                            />
                        </label>
                        <label className="grid gap-1.5 text-[13px] text-muted-foreground">
                            {T("Dosya türü")}
                            <input
                                className={cn(field, "font-mono")}
                                placeholder="pdf"
                                value={ed.filetype}
                                onChange={(e) =>
                                    setEd({ ...ed, filetype: e.target.value.trim().toLowerCase() })
                                }
                            />
                        </label>
                        <label className="grid gap-1.5 text-[13px] text-muted-foreground sm:col-span-2">
                            {T("Yalnızca bu siteler")}
                            <input
                                className={cn(field, "font-mono")}
                                placeholder="reddit.com, news.ycombinator.com"
                                value={ed.sites}
                                onChange={(e) => setEd({ ...ed, sites: e.target.value })}
                            />
                        </label>
                        <label className="grid gap-1.5 text-[13px] text-muted-foreground sm:col-span-2">
                            {T("Bu siteler hariç")}
                            <input
                                className={cn(field, "font-mono")}
                                placeholder="pinterest.com"
                                value={ed.exclude}
                                onChange={(e) => setEd({ ...ed, exclude: e.target.value })}
                            />
                        </label>
                        <div className="grid gap-1.5 text-[13px] text-muted-foreground">
                            {T("Tarih")}
                            <Dropdown
                                label={T("Tarih")}
                                value={ed.time}
                                onChange={(time) => setEd({ ...ed, time })}
                                className={cn(FIELD, "w-full justify-between")}
                                options={[
                                    { value: "", label: T("Herhangi bir zaman") },
                                    { value: "d", label: T("Son 24 saat") },
                                    { value: "w", label: T("Son 1 hafta") },
                                    { value: "m", label: T("Son 1 ay") },
                                    { value: "y", label: T("Son 1 yıl") },
                                ]}
                            />
                        </div>
                        <div className="grid gap-1.5 text-[13px] text-muted-foreground">
                            {T("Dil")}
                            <Dropdown
                                label={T("Dil")}
                                value={ed.lang}
                                onChange={(lang) => setEd({ ...ed, lang })}
                                className={cn(FIELD, "w-full justify-between")}
                                options={[
                                    { value: "", label: T("Varsayılan") },
                                    ...LANGS.map(([value, label]) => ({ value, label })),
                                ]}
                            />
                        </div>
                    </div>
                    <div className="mt-4 flex items-center justify-end gap-2">
                        {err && <span className="mr-auto text-[13px] text-muted-foreground">{err}</span>}
                        <button
                            type="button"
                            onClick={() => {
                                setEd(null);
                                setErr("");
                            }}
                            className="h-9 rounded-xl px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                            {T("Vazgeç")}
                        </button>
                        <button
                            type="button"
                            onClick={save}
                            className="h-9 rounded-xl bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary/90"
                        >
                            {T("Kaydet")}
                        </button>
                    </div>
                </div>
            )}
            <ul className="flex flex-col px-1 py-2 sm:px-2">
                {lenses.map((l) => (
                    <li
                        key={l.id}
                        className="group flex items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04]"
                    >
                        <Focus className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">
                            {l.name}{" "}
                            <span className="ml-1 font-mono text-xs text-muted-foreground">
                                {[
                                    l.sites.length && `${l.sites.length} site`,
                                    l.exclude.length && `-${l.exclude.length}`,
                                    l.filetype,
                                    l.time,
                                    l.lang,
                                ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </span>
                        </span>
                        <button
                            type="button"
                            aria-label={T("{name} düzenle", { name: l.name })}
                            onClick={() =>
                                setEd({
                                    id: l.id,
                                    name: l.name,
                                    sites: l.sites.join(", "),
                                    exclude: l.exclude.join(", "),
                                    filetype: l.filetype,
                                    time: l.time,
                                    lang: l.lang,
                                })
                            }
                            className="text-muted-foreground hover:text-foreground"
                        >
                            <Pencil className="size-4" />
                        </button>
                        <button
                            type="button"
                            aria-label={T("{name} kaldır", { name: l.name })}
                            onClick={() => update({ lenses: lenses.filter((x) => x.id !== l.id) })}
                            className="text-muted-foreground hover:text-red-500"
                        >
                            <X className="size-4" />
                        </button>
                    </li>
                ))}
                {!lenses.length && !ed && (
                    <li className="flex flex-wrap items-center gap-1.5 px-3 py-2 text-[13px] text-muted-foreground">
                        {T("Henüz lens yok. Hazır olanlardan ekle:")}
                        {LENS_EXAMPLES.map((x) => (
                            <button
                                key={x.name}
                                type="button"
                                onClick={() =>
                                    update({
                                        lenses: [
                                            ...lenses,
                                            {
                                                ...x,
                                                name: T(x.name),
                                                id: "l_" + Math.random().toString(36).slice(2, 10),
                                            },
                                        ],
                                    })
                                }
                                className="h-8 rounded-lg px-2.5 text-foreground hover:bg-accent"
                            >
                                {T(x.name)}
                            </button>
                        ))}
                    </li>
                )}
            </ul>
        </Panel>
    );
}

function AiPanel({ s, update }: SP) {
    const ai = s.ai ?? { on: false, endpoint: "", model: "", key: "" };
    const set = (p: Partial<typeof ai>) => update({ ai: { ...ai, ...p } });
    const field = cn(FIELD, "w-72 max-w-full");
    const [forgot, setForgot] = useState(false);
    return (
        <Panel
            title={T("AI Modu ve özet")}
            desc={T(
                "Özet kapalıyken model yalnızca AI Modu'nda bir şey sorduğunda çalışır. Sorun, sonuç özetleri ve okunan sayfaların metni seçtiğin modele gider",
            )}
        >
            <Row
                icon={Sparkles}
                title={T("Özeti göster")}
                hint={T("Sonuçların üstünde, kaynaklarını gösteren kısa bir yanıt")}
            >
                <Toggle label={T("Yapay zekâ özeti")} on={ai.on} onChange={(on) => set({ on })} />
            </Row>
            {ai.on && (
                <>
                    <Row
                        icon={Play}
                        title={T("Kendiliğinden yaz")}
                        hint={T("Her aramada başlar. Kapalıyken yalnızca “Özetle” düğmesine basınca yazılır")}
                    >
                        <Toggle
                            label={T("Kendiliğinden yaz")}
                            on={ai.auto !== false}
                            onChange={(auto) => set({ auto })}
                        />
                    </Row>
                    <Row
                        icon={BookOpen}
                        title={T("Derin araştırma")}
                        hint={T(
                            "Sayfaları okur ve gerekirse en çok iki ek arama yapar. Yanıt daha iyi olur ama daha geç gelir ve model iki kez kullanılır. Sunucuda Tor varsa sayfalar Tor üzerinden okunur",
                        )}
                    >
                        <Toggle
                            label={T("Derin araştırma")}
                            on={ai.deep !== false}
                            onChange={(deep) => set({ deep })}
                        />
                    </Row>
                </>
            )}
            <Row
                icon={Link2}
                title={T("Model adresi")}
                hint={T(
                    "OpenAI uyumlu bir uç nokta, örneğin https://api.openai.com/v1. Boş bırakırsan sunucu yöneticisinin modeli kullanılır (varsa)",
                )}
            >
                <input
                    value={ai.endpoint}
                    onChange={(e) => set({ endpoint: e.target.value.trim(), key: "" })}
                    placeholder="https://…/v1"
                    spellCheck={false}
                    aria-label={T("Model adresi")}
                    className={field}
                />
            </Row>
            <Row
                icon={Cpu}
                title={T("Model adı")}
                hint={T("Örneğin gpt-4o-mini, llama3.1 ya da sağlayıcının verdiği ad")}
            >
                <input
                    value={ai.model}
                    onChange={(e) => set({ model: e.target.value.trim() })}
                    placeholder="llama3.1"
                    spellCheck={false}
                    aria-label={T("Model adı")}
                    className={field}
                />
            </Row>
            <Row
                icon={KeyRound}
                title={T("API anahtarı")}
                hint={T(
                    "Bu tarayıcıda şifrelenip öyle saklanır, isteklerde de yalnızca şifreli hali gider. Şifreyi sadece sunucumuz açar ve anahtarı yalnızca bu model adresine gönderir. Adresi değiştirirsen anahtarı yeniden girmen gerekir",
                )}
            >
                <div className="w-72 max-w-full">
                    <SecretField
                        value={ai.key}
                        use={aiUse(ai.endpoint)}
                        onChange={(key) => set({ key })}
                        disabled={!ai.endpoint}
                        label={T("API anahtarı")}
                        placeholder={ai.endpoint ? T("İsteğe bağlı") : T("Önce model adresini yaz")}
                    />
                </div>
            </Row>
            <Row
                icon={Lock}
                title={T("Şifreli önbellek")}
                hint={T(
                    "Biten yanıtlar sunucuda birkaç saat şifreli tutulur; aynı soruyu yeniden sorunca hemen gelir. Şifreyi yalnızca bu tarayıcıdaki anahtar açar, sunucu yöneticisi soruyu da yanıtı da okuyamaz",
                )}
            >
                <button
                    type="button"
                    disabled={forgot}
                    onClick={() => {
                        resetAiVault();
                        setForgot(true);
                    }}
                    className="text-sm text-muted-foreground transition-colors hover:text-red-500 disabled:hover:text-muted-foreground"
                >
                    {forgot ? T("Unutuldu") : T("Önbelleği unut")}
                </button>
            </Row>
        </Panel>
    );
}

function RulesPanel({ s, update }: SP) {
    const [text, setText] = useState("");
    const [msg, setMsg] = useState("");
    const rules = s.blockRules ?? [];
    const add = (src: string) => {
        const got = parseRuleFile(src);
        const next = [...new Set([...rules, ...got])].slice(0, 5000);
        update({ blockRules: next });
        setMsg(
            got.length
                ? T("{n} kural eklendi", { n: next.length - rules.length })
                : T("Geçerli kural bulunamadı"),
        );
        setText("");
    };
    return (
        <Panel
            title={T("Engel kuralları")}
            desc={T(
                "uBlacklist biçimindeki listeleri içe aktar. Liste bu tarayıcıda saklanır, kurallar sonuçlara burada uygulanır",
            )}
            action={
                rules.length ? (
                    <button
                        type="button"
                        onClick={() => {
                            update({ blockRules: [] });
                            setMsg("");
                        }}
                        className="text-sm text-muted-foreground transition-colors hover:text-red-500"
                    >
                        {T("Kuralları temizle")}
                    </button>
                ) : undefined
            }
        >
            <div className="grid gap-3 p-4 sm:p-5">
                <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={4}
                    spellCheck={false}
                    aria-label={T("Engel kuralları")}
                    placeholder={"*://*.pinterest.com/*\n*://*.quora.com/*\n/ai-generated|seo-farm/"}
                    className={cn(AREA, "min-h-28")}
                />
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        disabled={!text.trim()}
                        onClick={() => add(text)}
                        className="flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                    >
                        <Plus className="size-3.5" />
                        {T("Ekle")}
                    </button>
                    <label className="flex h-9 cursor-pointer items-center rounded-xl px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
                        {T("Dosyadan içe aktar")}
                        <input
                            type="file"
                            accept=".txt,text/plain"
                            className="sr-only"
                            onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (f && f.size < 2_000_000) add(await f.text());
                                e.target.value = "";
                            }}
                        />
                    </label>
                    <span className="text-[13px] text-muted-foreground">
                        {msg || T("{n} kural etkin", { n: rules.length })}
                    </span>
                </div>
            </div>
        </Panel>
    );
}

function DataSec({ s, reset, update }: { s: Settings; reset: () => void; update: Upd }) {
    const file = useRef<HTMLInputElement>(null);
    const [fileMsg, setFileMsg] = useState("");
    const [copied, setCopied] = useState(false);
    const [confirm, setConfirm] = useState(false);
    return (
        <>
            <Panel>
                <Row
                    icon={MonitorSmartphone}
                    title={T("Ayarları başka cihaza taşı")}
                    hint={T(
                        "Ayarlar bağlantının # kısmında taşınır; tarayıcılar bu kısmı sunucuya hiç göndermez.",
                    )}
                >
                    <button
                        className={btn}
                        onClick={async () => {
                            try {
                                await navigator.clipboard.writeText(shareLink(s));
                                setCopied(true);
                                setTimeout(() => setCopied(false), 2000);
                            } catch {}
                        }}
                    >
                        {copied ? <Check className="size-4 text-brand" /> : <Link2 className="size-4" />}
                        {copied ? T("Kopyalandı") : T("Bağlantıyı kopyala")}
                    </button>
                </Row>
                <Row
                    icon={FileDown}
                    title={T("Yedek dosyası")}
                    hint={T(
                        "Tüm ayarlar ve API anahtarları tek bir JSON dosyasına yazılır. Dosya senin diskinde kalır; geri yüklerken her alan yeniden denetlenir.",
                    )}
                >
                    <div className="flex flex-wrap items-center justify-end gap-2">
                        <input
                            ref={file}
                            type="file"
                            accept="application/json,.json"
                            className="hidden"
                            onChange={async (e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                if (!f) return;
                                const got = await importFile(f);
                                if (got && Object.keys(got).length) {
                                    update(got);
                                    setFileMsg(T("{n} ayar geri yüklendi", { n: Object.keys(got).length }));
                                } else setFileMsg(T("Bu bir Encriva yedek dosyası değil"));
                                setTimeout(() => setFileMsg(""), 4000);
                            }}
                        />
                        {fileMsg && (
                            <span role="status" className="text-xs text-muted-foreground">
                                {fileMsg}
                            </span>
                        )}
                        <button className={btn} onClick={() => exportFile(s)}>
                            <Download className="size-4" />
                            {T("İndir")}
                        </button>
                        <button className={btn} onClick={() => file.current?.click()}>
                            <Upload className="size-4" />
                            {T("Geri yükle")}
                        </button>
                    </div>
                </Row>
            </Panel>
            <Panel>
                <Row
                    icon={RotateCcw}
                    title={T("Tüm ayarları sıfırla")}
                    hint={T(
                        "Tema, dil, motorlar, site listeleri ve kısayollar varsayılana döner. Geri alınamaz.",
                    )}
                >
                    {confirm ? (
                        <div className="flex gap-2">
                            <button
                                onClick={() => {
                                    reset();
                                    setConfirm(false);
                                }}
                                className="h-9 rounded-full bg-red-600 px-3.5 text-sm text-white hover:bg-red-600/90"
                            >
                                {T("Evet, sıfırla")}
                            </button>
                            <button onClick={() => setConfirm(false)} className={btn}>
                                {T("Vazgeç")}
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={() => setConfirm(true)}
                            className={cn(btn, "text-red-600 hover:bg-red-500/10 dark:text-red-400")}
                        >
                            <Trash2 className="size-4" />
                            {T("Sıfırla")}
                        </button>
                    )}
                </Row>
            </Panel>
        </>
    );
}

type RouteH = {
    state: string;
    latencyMs: number;
    success: number;
    ok: number;
    fail: number;
    blocked: number;
    retryInSec: number;
};
type EngineH = { id: string; name: string; category: string; route: string; routes: Record<string, RouteH> };

/** Live view of /api/health: which engines answer, through which route, how fast and how reliably. */
function EngineStatus() {
    const [list, setList] = useState<EngineH[] | null>(null);
    const [only, setOnly] = useState<"all" | "trouble" | "used">("all");
    const [q, setQ] = useState("");
    useEffect(() => {
        let alive = true;
        const load = () =>
            fetch("/api/health")
                .then((r) => r.json())
                .then((j) => {
                    if (alive) setList(j.engines ?? []);
                })
                .catch(() => {});
        load();
        const t = setInterval(load, 10_000); // the server's numbers move with every search
        return () => {
            alive = false;
            clearInterval(t);
        };
    }, []);
    if (!list)
        return (
            <Panel title={T("Motor durumu")}>
                <p className="px-5 py-3 text-sm text-muted-foreground">{T("Sunucu durumu okunuyor…")}</p>
            </Panel>
        );
    const tries = (e: EngineH) => Object.values(e.routes).reduce((a, r) => a + r.ok + r.fail + r.blocked, 0);
    const trouble = (e: EngineH) =>
        e.route === "suspended" ||
        Object.values(e.routes).some((r) => r.blocked + r.fail > 0 && r.success < 0.5);
    const count = {
        direct: list.filter((e) => e.route === "direct").length,
        tor: list.filter((e) => e.route === "tor").length,
        suspended: list.filter((e) => e.route === "suspended").length,
        unused: list.filter((e) => !tries(e)).length,
    };
    const rows = list
        .filter((e) => only === "all" || (only === "trouble" ? trouble(e) : tries(e) > 0))
        .filter((e) => !q.trim() || e.name.toLocaleLowerCase("tr").includes(q.trim().toLocaleLowerCase("tr")))
        .sort(
            (a, b) =>
                Number(trouble(b)) - Number(trouble(a)) ||
                tries(b) - tries(a) ||
                a.name.localeCompare(b.name),
        );
    const stat = (n: number, label: string, dotCls: string) => (
        <span className="flex items-center gap-2">
            <i className={cn("size-2 rounded-full", dotCls)} />
            <b className="font-medium tabular-nums text-foreground">{n}</b>
            {label}
        </span>
    );
    return (
        <>
            <div className="flex flex-wrap gap-x-6 gap-y-2 px-1 text-sm text-muted-foreground">
                {stat(count.direct, T("Doğrudan çalışıyor"), "bg-emerald-500")}
                {stat(count.tor, T("Tor üzerinden"), "bg-violet-500")}
                {stat(count.suspended, T("Beklemede"), "bg-red-500")}
                {stat(count.unused, T("Henüz denenmedi"), "bg-muted-foreground/40")}
            </div>
            <Panel
                title={T("Son ölçümler")}
                desc={T("10 saniyede bir yenilenir · sunucu yeniden başlayınca sıfırlanır")}
                action={
                    <Segmented
                        id="status-f"
                        value={only}
                        onChange={setOnly}
                        options={[
                            { id: "all", label: T("Tümü") },
                            { id: "used", label: T("Kullanılanlar") },
                            { id: "trouble", label: T("Sorunlu") },
                        ]}
                    />
                }
            >
                <div className="flex p-2">
                    <SearchField value={q} onChange={setQ} label={T("Motor ara…")} />
                </div>
                {rows.length === 0 ? (
                    <p className="px-5 py-3 text-sm text-muted-foreground">
                        {T("Bu filtreye uyan motor yok")}
                    </p>
                ) : (
                    <ul className="divide-y divide-border/70 px-4 sm:px-5">
                        {rows.map((e) => {
                            const r = e.routes[e.route] ?? e.routes.direct,
                                n = tries(e);
                            const all = Object.values(e.routes).reduce(
                                (a, x) => ({
                                    ok: a.ok + x.ok,
                                    fail: a.fail + x.fail,
                                    blocked: a.blocked + x.blocked,
                                }),
                                { ok: 0, fail: 0, blocked: 0 },
                            );
                            const retry = Math.max(0, ...Object.values(e.routes).map((x) => x.retryInSec));
                            return (
                                <li
                                    key={e.id}
                                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-[13px]"
                                >
                                    <i className={cn("size-1.5 shrink-0 rounded-full", dot(e.route))} />
                                    <span className="min-w-0 flex-1 truncate text-sm">
                                        {e.name}{" "}
                                        <span className="text-xs text-muted-foreground">· {e.category}</span>
                                    </span>
                                    <span className="text-muted-foreground">
                                        {!n && e.route !== "suspended"
                                            ? ""
                                            : e.route === "suspended"
                                              ? T("{s} sn sonra yeniden denenir", { s: retry })
                                              : e.route === "tor"
                                                ? "Tor"
                                                : T("doğrudan")}
                                    </span>
                                    <span className="w-full text-xs text-muted-foreground sm:w-auto sm:text-right">
                                        {n
                                            ? T("{ok} başarılı · {fail} hata · {blocked} engel", all)
                                            : T("Henüz denenmedi")}
                                    </span>
                                    <span className="w-14 text-right font-mono text-[11px] tabular-nums text-muted-foreground/80">
                                        {r && n ? `${r.latencyMs}ms` : "–"}
                                    </span>
                                    <span className="w-10 text-right font-mono text-[11px] tabular-nums text-muted-foreground/80">
                                        {r && n ? `%${Math.round(r.success * 100)}` : ""}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </Panel>
        </>
    );
}

function Keys({ s, update }: SP) {
    const [rec, setRec] = useState<ActionId | null>(null); // waiting for a new key
    const [msg, setMsg] = useState("");
    const set = (id: ActionId, key: string) => {
        const { [id]: _, ...rest } = s.shortcuts;
        update({ shortcuts: key === ACTIONS.find((a) => a.id === id)!.key ? rest : { ...rest, [id]: key } });
        setRec(null);
        setMsg("");
    };
    const onKey = (e: KeyEvent<HTMLButtonElement>, id: ActionId) => {
        if (rec !== id || ["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Dead"].includes(e.key))
            return;
        if (e.key === "Tab") {
            setRec(null);
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") {
            setRec(null);
            setMsg("");
            return;
        }
        if (e.key === "Backspace" || e.key === "Delete") return set(id, "");
        if (e.ctrlKey || e.metaKey || e.altKey || !usableKey(e.key)) return setMsg(T("Bu tuş kullanılamaz"));
        const used = actionFor(s.shortcuts, e.key);
        if (used && used !== id)
            return setMsg(
                T("{key} zaten “{name}” için kullanılıyor", {
                    key: keyLabel(normKey(e.key)),
                    name: T(ACTIONS.find((a) => a.id === used)!.label),
                }),
            );
        set(id, normKey(e.key));
    };
    return (
        <Panel
            title={T("Klavye kısayolları")}
            desc={
                msg ? (
                    <span role="alert" className="text-red-500">
                        {msg}
                    </span>
                ) : (
                    T("Değiştirmek için tuşa tıkla, sonra yeni tuşa bas. Backspace kısayolu kapatır")
                )
            }
            action={
                Object.keys(s.shortcuts).length > 0 && (
                    <button
                        onClick={() => {
                            update({ shortcuts: {} });
                            setMsg("");
                        }}
                        className={btn}
                    >
                        {T("Varsayılana dön")}
                    </button>
                )
            }
        >
            <ul className="grid gap-x-10 px-4 py-2 sm:grid-cols-2 sm:px-5">
                {ACTIONS.map(({ id, label }) => {
                    const key = keyOf(s.shortcuts, id);
                    return (
                        <li key={id} className="flex min-h-11 items-center justify-between gap-4 text-sm">
                            <span className="min-w-0">{T(label)}</span>
                            <button
                                type="button"
                                aria-label={`${T(label)}: ${key ? keyLabel(key) : T("Kapalı")}`}
                                onClick={() => {
                                    setRec(rec === id ? null : id);
                                    setMsg("");
                                }}
                                onKeyDown={(e) => onKey(e, id)}
                                onBlur={() => {
                                    if (rec === id) {
                                        setRec(null);
                                        setMsg("");
                                    }
                                }}
                                className={cn(
                                    "h-8 min-w-10 shrink-0 rounded-full bg-foreground/[0.07] px-3 text-center text-[13px] transition-[background-color,box-shadow]",
                                    rec === id
                                        ? "text-brand-text ring-2 ring-inset ring-brand/55"
                                        : "hover:bg-foreground/[0.12]",
                                    !key && rec !== id && "text-muted-foreground",
                                )}
                            >
                                {rec === id ? T("Bir tuşa bas") : key ? keyLabel(key) : T("Kapalı")}
                            </button>
                        </li>
                    );
                })}
                <li className="flex min-h-11 items-center justify-between gap-4 text-sm">
                    <span>{T("Sekme değiştir")}</span>
                    <span className="px-2 font-mono text-xs text-muted-foreground">1–9</span>
                </li>
            </ul>
        </Panel>
    );
}

const KIND_LABEL = {
    engine: TX("Encriva üzerinden"),
    category: TX("Sekme"),
    external: TX("Siteye yönlendirir"),
} as const;
const BANG_EXAMPLES: CustomBang[] = [
    { bang: "yz", target: "https://www.youtube.com/results?search_query=%s", label: "YouTube (site)" },
    { bang: "ws", target: "https://www.wikiwand.com/tr/search?q=%s", label: "Wikiwand" },
    { bang: "film", target: "!imdb", label: TX("IMDb kısayolu") },
    { bang: "repo", target: "!gh", label: TX("GitHub kısayolu") },
];

function BangsSec({ s, update, part }: SP & { part: string }) {
    const [all, setAll] = useState<BangInfo[]>([]);
    useEffect(() => {
        loadBangs().then(setAll);
    }, []);
    const [name, setName] = useState(""),
        [target, setTarget] = useState(""),
        [label, setLabel] = useState("");
    const [err, setErr] = useState("");
    const [q, setQ] = useState("");
    const [kind, setKind] = useState<"all" | BangInfo["kind"]>("all");
    const builtin = new Set(all.map((b) => b.bang));
    const add = (b: CustomBang) => {
        const nb = {
            bang: b.bang.trim().toLowerCase().replace(/^!/, ""),
            target: b.target.trim(),
            ...(b.label?.trim() && { label: b.label.trim() }),
        };
        if (!validBang(nb)) {
            setErr(
                T(
                    "Ad sadece küçük harf, rakam ve _ olabilir (en fazla 20). Hedef ya %s içeren bir https adresi ya da !gh gibi bir bang olmalı.",
                ),
            );
            return false;
        }
        if (
            nb.target.startsWith("!") &&
            !builtin.has(nb.target.slice(1)) &&
            !s.customBangs.some((c) => c.bang === nb.target.slice(1))
        ) {
            setErr(T("{bang} diye bir bang yok.", { bang: nb.target }));
            return false;
        }
        update({ customBangs: [...s.customBangs.filter((c) => c.bang !== nb.bang), nb] });
        setErr("");
        return true;
    };
    // one row per destination, with every name that leads there and the user's changes
    const every = useMemo(() => {
        const m = new Map<string, ReadyGroup>();
        for (const b of all) {
            const k = b.kind + "|" + b.label;
            if (!m.has(k)) m.set(k, { id: b.bang, label: b.label, kind: b.kind, was: [], names: [] });
            m.get(k)!.was.push(b.bang);
        }
        return [...m.values()].map((g) => {
            const edit = s.bangEdits.find((e) => e.id === g.id);
            return { ...g, edit, names: edit?.names ?? [...g.was].sort((a, b) => a.length - b.length) };
        });
    }, [all, s.bangEdits]);
    const groups = useMemo(() => {
        const t = q.trim().toLocaleLowerCase("tr").replace(/^!/, "");
        return every
            .filter(
                (g) =>
                    (kind === "all" || g.kind === kind) &&
                    (!t ||
                        g.label.toLocaleLowerCase("tr").includes(t) ||
                        g.names.some((n) => n.startsWith(t))),
            )
            .sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label, "tr"));
    }, [every, q, kind]);
    const input = FIELD;
    return (
        <>
            {part === "own" && (
                <>
                    <Panel>
                        <Row
                            lock="bangs"
                            title={T("Bang'leri kullan")}
                            hint={T(
                                "Kapalıyken “!” ile başlayan kelimeler normal arama kelimesi sayılır; C# !important gibi aramalar olduğu gibi gider.",
                            )}
                        >
                            <Toggle
                                label={T("Bang'leri kullan")}
                                on={s.bangs}
                                onChange={(bangs) => update({ bangs })}
                            />
                        </Row>
                    </Panel>
                    <Panel
                        lock="customBangs"
                        title={T("Kendi bang'lerin")}
                        desc={T("Hazır bang'lerin önüne geçer. Sadece bu tarayıcıda saklanır")}
                        tag={T("Kendi bang'lerin")}
                    >
                        <div className="p-4 sm:p-5">
                            <form
                                className="grid gap-2 sm:grid-cols-[110px_minmax(0,1fr)_auto]"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    if (add({ bang: name, target, label })) {
                                        setName("");
                                        setTarget("");
                                        setLabel("");
                                    }
                                }}
                            >
                                <div className="relative">
                                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">
                                        !
                                    </span>
                                    <input
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        placeholder={T("ad")}
                                        aria-label={T("Bang adı")}
                                        className={cn(input, "w-full pl-7 font-mono")}
                                    />
                                </div>
                                <input
                                    value={target}
                                    onChange={(e) => setTarget(e.target.value)}
                                    placeholder={T("https://site.com/ara?q=%s  ya da  !gh")}
                                    aria-label={T("Hedef")}
                                    className={cn(input, "font-mono text-[13px] sm:col-span-2")}
                                />
                                <input
                                    value={label}
                                    onChange={(e) => setLabel(e.target.value)}
                                    placeholder={T("Açıklama (isteğe bağlı)")}
                                    aria-label={T("Açıklama")}
                                    className={cn(input, "sm:col-span-2")}
                                />
                                <button className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-sm text-primary-foreground hover:bg-primary/90">
                                    <Plus className="size-3.5" />
                                    {T("Ekle")}
                                </button>
                            </form>
                            {err && <p className="pt-2 text-[13px] text-red-500">{err}</p>}
                            <p className="pt-2.5 text-[13px] text-muted-foreground">
                                {T(
                                    "%s aranan kelimelerin yerine geçer. Hedefi !gh gibi yazarsan kendi kısa adınla hazır bir bang'i çağırırsın.",
                                )}
                            </p>
                        </div>
                        <ul className="flex flex-col px-1 py-2 sm:px-2">
                            <AnimatePresence initial={false}>
                                {s.customBangs.map((b) => (
                                    <motion.li
                                        key={b.bang}
                                        layout
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: "auto" }}
                                        exit={{ opacity: 0, height: 0 }}
                                        transition={{ duration: 0.18 }}
                                        className="group flex items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04]"
                                    >
                                        <span className="w-24 shrink-0 font-mono text-brand-text">
                                            !{b.bang}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-muted-foreground">
                                            {b.target}
                                        </span>
                                        {b.label && (
                                            <span className="hidden shrink-0 text-[13px] sm:inline">
                                                {b.label}
                                            </span>
                                        )}
                                        {builtin.has(b.bang) && (
                                            <span
                                                className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground dark:bg-white/[0.08]"
                                                title={T("Aynı adlı hazır bang'in yerine geçer")}
                                            >
                                                {T("hazırı ezer")}
                                            </span>
                                        )}
                                        <button
                                            onClick={() =>
                                                update({
                                                    customBangs: s.customBangs.filter(
                                                        (x) => x.bang !== b.bang,
                                                    ),
                                                })
                                            }
                                            aria-label={T("{name} kaldır", { name: "!" + b.bang })}
                                            className="text-muted-foreground opacity-0 transition-opacity hover:text-red-500 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                                        >
                                            <X className="size-4" />
                                        </button>
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                            {!s.customBangs.length && (
                                <li className="flex flex-wrap items-center gap-2 px-3 py-2 text-[13px] text-muted-foreground">
                                    {T("Henüz yok. Örnekler:")}
                                    {BANG_EXAMPLES.map((b) => (
                                        <button
                                            key={b.bang}
                                            onClick={() => add({ ...b, label: T(b.label!) })}
                                            className="rounded-lg bg-background px-2 py-1 font-mono text-[12.5px] hover:text-foreground dark:bg-white/[0.07]"
                                        >
                                            !{b.bang} → {T(b.label!)}
                                        </button>
                                    ))}
                                </li>
                            )}
                        </ul>
                    </Panel>
                </>
            )}

            {part === "ready" && (
                <Panel
                    title={T("Hazır bang'ler")}
                    desc={T("{n} bang · aynı yere giden adlar tek satırda", { n: all.length })}
                    tag={T("Hazır bang'ler")}
                    action={
                        <Segmented
                            id="bang-kind"
                            value={kind}
                            onChange={setKind}
                            options={[
                                { id: "all", label: T("Hepsi") },
                                { id: "engine", label: T("Motor") },
                                { id: "category", label: T("Sekme") },
                                { id: "external", label: T("Site") },
                            ]}
                        />
                    }
                >
                    <div className="flex p-2">
                        <SearchField
                            value={q}
                            onChange={setQ}
                            label={T("Bang ya da site ara: !yt, reddit, harita…")}
                        />
                    </div>
                    <ul className="flex flex-col px-1 py-2 sm:px-2">
                        {groups.map((g) => (
                            <ReadyBang
                                key={g.id}
                                g={g}
                                canEdit={!isLocked("customBangs")}
                                taken={(n) =>
                                    s.customBangs.some((b) => b.bang === n) ||
                                    every.some((x) => x.id !== g.id && x.names.includes(n))
                                }
                                known={(n) => builtin.has(n) || s.customBangs.some((b) => b.bang === n)}
                                onChange={(e) =>
                                    update((p) => ({
                                        bangEdits: [
                                            ...p.bangEdits.filter((x) => x.id !== g.id),
                                            ...(e ? [e] : []),
                                        ],
                                    }))
                                }
                            />
                        ))}
                        {!groups.length && (
                            <li className="px-3 py-2 text-[13px] text-muted-foreground">
                                {all.length ? T("Eşleşen bang yok.") : T("Yükleniyor…")}
                            </li>
                        )}
                    </ul>
                </Panel>
            )}
        </>
    );
}

interface ReadyGroup {
    id: string;
    label: string;
    kind: BangInfo["kind"];
    was: string[];
    names: string[];
    edit?: BangEdit;
}
function ReadyBang({
    g,
    canEdit,
    taken,
    known,
    onChange,
}: {
    g: ReadyGroup;
    canEdit: boolean;
    taken: (n: string) => boolean;
    known: (n: string) => boolean;
    onChange: (e: BangEdit | null) => void;
}) {
    const [open, setOpen] = useState(false);
    const [names, setNames] = useState(""),
        [target, setTarget] = useState(""),
        [err, setErr] = useState("");
    const base: BangEdit = g.edit ?? { id: g.id, was: g.was, names: g.names, target: "", off: false };
    // An edit that changes nothing is dropped, so the ready-made bang stays as it ships.
    const put = (e: BangEdit) =>
        onChange(
            !e.off && !e.target && e.names.length === e.was.length && e.names.every((n) => e.was.includes(n))
                ? null
                : e,
        );
    const start = () => {
        setNames(g.names.join(" "));
        setTarget(base.target);
        setErr("");
        setOpen(!open);
    };
    const save = () => {
        const list = [
                ...new Set(
                    names
                        .toLowerCase()
                        .split(/[\s,]+/)
                        .map((n) => n.replace(/^!/, ""))
                        .filter(Boolean),
                ),
            ],
            t = target.trim();
        const used = list.find(taken),
            e = { ...base, names: list, target: t === `!${g.id}` ? "" : t };
        if (!validEdit(e))
            return setErr(
                T(
                    "Ad sadece küçük harf, rakam ve _ olabilir (en fazla 20). Hedef ya %s içeren bir https adresi ya da !gh gibi bir bang olmalı.",
                ),
            );
        if (used) return setErr(T("{bang} zaten kullanılıyor", { bang: "!" + used }));
        if (e.target.startsWith("!") && !known(e.target.slice(1)))
            return setErr(T("{bang} diye bir bang yok.", { bang: e.target }));
        put(e);
        setOpen(false);
    };
    return (
        <li
            className={cn(
                "rounded-xl text-sm transition-colors",
                open
                    ? "bg-foreground/[0.04] dark:bg-white/[0.04]"
                    : "hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04]",
            )}
        >
            <div className="flex min-h-11 items-center gap-3 px-3 py-1.5">
                <div
                    className={cn(
                        "flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 transition-opacity",
                        base.off && "opacity-45",
                    )}
                >
                    <span className="w-full truncate sm:w-44">{T(g.label)}</span>
                    <span className="flex min-w-0 flex-1 flex-wrap gap-1">
                        {g.names.slice(0, 6).map((n) => (
                            <code
                                key={n}
                                className="rounded-md bg-muted px-1.5 py-0.5 text-[12px] text-brand-text dark:bg-white/[0.08]"
                            >
                                !{n}
                            </code>
                        ))}
                    </span>
                    <span className="hidden max-w-44 shrink-0 truncate text-right text-[12px] text-muted-foreground sm:block">
                        {base.target ? (
                            <span className="font-mono">
                                {base.target.replace(/^https?:\/\/(www\.)?/, "")}
                            </span>
                        ) : (
                            T(KIND_LABEL[g.kind])
                        )}
                    </span>
                </div>
                {canEdit && (
                    <>
                        <button
                            type="button"
                            onClick={start}
                            aria-expanded={open}
                            aria-label={`${T("Düzenle")}: ${T(g.label)}`}
                            className={cn(tool, open && "text-foreground")}
                        >
                            <Pencil className="size-3.5" />
                        </button>
                        <Toggle
                            small
                            label={T(g.label)}
                            on={!base.off}
                            onChange={(v) => put({ ...base, off: !v })}
                        />
                    </>
                )}
            </div>
            {open && (
                <form
                    className="flex flex-col gap-3 px-3 pb-3.5 pt-1"
                    onSubmit={(e) => {
                        e.preventDefault();
                        save();
                    }}
                >
                    <div className="grid gap-3 sm:grid-cols-2">
                        <L label={T("Adlar")}>
                            <input
                                autoFocus
                                value={names}
                                onChange={(e) => setNames(e.target.value)}
                                spellCheck={false}
                                className={cn(field, "font-mono text-[13px]")}
                            />
                        </L>
                        <L label={T("Hedef")}>
                            <input
                                value={target}
                                onChange={(e) => setTarget(e.target.value)}
                                spellCheck={false}
                                placeholder={T(g.label)}
                                className={cn(field, "font-mono text-[13px]")}
                            />
                        </L>
                    </div>
                    <p
                        role={err ? "alert" : undefined}
                        className={cn("text-[13px]", err ? "text-red-500" : "text-muted-foreground")}
                    >
                        {err ||
                            T(
                                "Adları boşlukla ayır. Hedefi boş bırakırsan hazır hedefe gider. Adres yazarsan %s aranan kelimelerin yerine geçer.",
                            )}
                    </p>
                    <div className="flex flex-wrap justify-end gap-2">
                        {g.edit && (
                            <button
                                type="button"
                                onClick={() => {
                                    onChange(null);
                                    setOpen(false);
                                }}
                                className={cn(btn, "mr-auto")}
                            >
                                {T("Varsayılana dön")}
                            </button>
                        )}
                        <button type="button" onClick={() => setOpen(false)} className={btn}>
                            {T("Vazgeç")}
                        </button>
                        <button className={main}>{T("Kaydet")}</button>
                    </div>
                </form>
            )}
        </li>
    );
}

const ECATS: { id: EngineCat; label: string }[] = [
    { id: "web", label: "Web" },
    { id: "images", label: TX("Görseller") },
    { id: "videos", label: TX("Videolar") },
    { id: "music", label: TX("Müzik") },
    { id: "news", label: TX("Haberler") },
    { id: "code", label: TX("Kod") },
    { id: "science", label: TX("Bilim & Kitap") },
    { id: "maps", label: TX("Haritalar") },
    { id: "social", label: TX("Sosyal") },
    { id: "files", label: TX("Dosyalar") },
];
const ENGINE_PRESETS: { label: string; e: Omit<CustomEngine, "id"> }[] = [
    {
        label: "Hacker News (JSON)",
        e: {
            name: "Hacker News",
            cat: "news",
            type: "json",
            url: "https://hn.algolia.com/api/v1/search?query={q}&page={page}",
            map: { items: "hits", title: "title", url: "url", content: "author" },
        },
    },
    {
        label: "Lobsters (HTML)",
        e: {
            name: "Lobsters",
            cat: "code",
            type: "html",
            url: "https://lobste.rs/search?q={q}&what=stories&order=relevance&page={page}",
            map: { items: "li.story", title: "span.link a", content: ".byline" },
        },
    },
    {
        label: TX("Google CSE (ikinci bir motor)"),
        e: { name: "Google CSE 2", cat: "web", type: "gcse", cx: "" },
    },
];
const slug = (n: string, p: string) =>
    p +
    (n
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "")
        .slice(0, 20) || "x") +
    "_" +
    Math.random().toString(36).slice(2, 6);

function CustomSec({ s, update, engines, part }: SP & { engines: Engine[]; part: string }) {
    const [edit, setEdit] = useState<CustomEngine | null>(null);
    const [cedit, setCedit] = useState<CustomCat | null>(null);
    const saveEngine = (e: CustomEngine) => {
        update({ customEngines: [...s.customEngines.filter((x) => x.id !== e.id), e] });
        setEdit(null);
    };
    const delEngine = (id: string) =>
        update({
            customEngines: s.customEngines.filter((x) => x.id !== id),
            customCats: s.customCats.map((c) => ({ ...c, engines: c.engines.filter((x) => x !== id) })),
        });
    const saveCat = (c: CustomCat) => {
        const i = s.customCats.findIndex((x) => x.id === c.id);
        update({
            customCats: i < 0 ? [...s.customCats, c] : s.customCats.map((x) => (x.id === c.id ? c : x)),
        });
        setCedit(null);
    };
    const all = [
        ...s.customEngines.map((e) => ({ id: e.id, name: e.name, cat: e.cat as string, mine: true })),
        ...engines.map((e) => ({ id: e.id, name: e.name, cat: e.category, mine: false })),
    ];
    return (
        <>
            {part === "custom" && (
                <Panel
                    lock="customEngines"
                    title={T("Özel motorlar")}
                    desc={T(
                        "Bir JSON API'si, HTML sayfası ya da Google Programmable Search. Tanımlar bu tarayıcıda durur, her aramayla sunucuya gider; sunucu saklamaz ve yerel ağdaki adreslere istek atmaz",
                    )}
                    tag={T("Özel motorlar")}
                    action={
                        !edit && (
                            <button
                                onClick={() =>
                                    setEdit({ id: "", name: "", cat: "web", type: "json", url: "", map: {} })
                                }
                                className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary/90"
                            >
                                <Plus className="size-3.5" />
                                {T("Motor ekle")}
                            </button>
                        )
                    }
                >
                    {edit && (
                        <EngineEditor
                            lang={s.lang}
                            value={edit}
                            onSave={saveEngine}
                            onCancel={() => setEdit(null)}
                        />
                    )}
                    <ul className="flex flex-col px-1 py-2 sm:px-2">
                        {s.customEngines.map((e) => (
                            <li
                                key={e.id}
                                className="group flex items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04]"
                            >
                                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                                <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground dark:bg-white/[0.08]">
                                    {e.type === "gcse" ? "Google CSE" : e.type.toUpperCase()}
                                </span>
                                <span className="w-24 shrink-0 text-[13px] text-muted-foreground">
                                    {T(ECATS.find((c) => c.id === e.cat)?.label ?? "")}
                                </span>
                                <button
                                    onClick={() => setEdit(e)}
                                    aria-label={T("{name} düzenle", { name: e.name })}
                                    className="text-muted-foreground hover:text-foreground"
                                >
                                    <Pencil className="size-4" />
                                </button>
                                <button
                                    onClick={() => delEngine(e.id)}
                                    aria-label={T("{name} sil", { name: e.name })}
                                    className="text-muted-foreground hover:text-red-500"
                                >
                                    <Trash2 className="size-4" />
                                </button>
                            </li>
                        ))}
                        {!s.customEngines.length && !edit && (
                            <li className="flex flex-wrap items-center gap-2 px-3 py-2 text-[13px] text-muted-foreground">
                                {T("Henüz yok. Hazır şablonla başla:")}
                                {ENGINE_PRESETS.map((p) => (
                                    <button
                                        key={p.label}
                                        onClick={() => setEdit({ ...p.e, id: "", map: { ...p.e.map } })}
                                        className="rounded-lg bg-background px-2 py-1 text-[12.5px] hover:text-foreground dark:bg-white/[0.07]"
                                    >
                                        {T(p.label)}
                                    </button>
                                ))}
                            </li>
                        )}
                    </ul>
                </Panel>
            )}

            {part === "tabs" && (
                <Panel
                    lock="customCats"
                    title={T("Kendi sekmelerin")}
                    desc={T(
                        "Hazır ve özel motorlardan istediklerini tek sekmede topla. Sekme, arama sayfasında hazır sekmelerin yanında çıkar",
                    )}
                    tag={T("Kendi sekmelerin")}
                    action={
                        !cedit && (
                            <button
                                onClick={() => setCedit({ id: "c_", name: "", layout: "web", engines: [] })}
                                className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary/90"
                            >
                                <Plus className="size-3.5" />
                                {T("Sekme ekle")}
                            </button>
                        )
                    }
                >
                    {cedit && (
                        <CatEditor value={cedit} all={all} onSave={saveCat} onCancel={() => setCedit(null)} />
                    )}
                    <ul className="flex flex-col px-1 py-2 sm:px-2">
                        {s.customCats.map((c, i) => (
                            <li
                                key={c.id}
                                className="group flex items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04]"
                            >
                                <Layers className="size-4 shrink-0 text-muted-foreground" />
                                <span className="w-40 shrink-0 truncate">{c.name}</span>
                                <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">
                                    {c.engines
                                        .map((id) => all.find((x) => x.id === id)?.name || id)
                                        .join(", ")}
                                </span>
                                <span className="w-20 shrink-0 text-[12px] text-muted-foreground">
                                    {T("{name} düzeni", {
                                        name: T(ECATS.find((x) => x.id === c.layout)?.label ?? ""),
                                    })}
                                </span>
                                <button
                                    disabled={i === 0}
                                    onClick={() => {
                                        const a = [...s.customCats];
                                        [a[i - 1], a[i]] = [a[i], a[i - 1]];
                                        update({ customCats: a });
                                    }}
                                    aria-label={T("Yukarı taşı")}
                                    className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                                >
                                    <ArrowUp className="size-4" />
                                </button>
                                <button
                                    onClick={() => setCedit(c)}
                                    aria-label={T("{name} düzenle", { name: c.name })}
                                    className="text-muted-foreground hover:text-foreground"
                                >
                                    <Pencil className="size-4" />
                                </button>
                                <button
                                    onClick={() =>
                                        update({ customCats: s.customCats.filter((x) => x.id !== c.id) })
                                    }
                                    aria-label={T("{name} sil", { name: c.name })}
                                    className="text-muted-foreground hover:text-red-500"
                                >
                                    <Trash2 className="size-4" />
                                </button>
                            </li>
                        ))}
                        {!s.customCats.length && !cedit && (
                            <li className="px-3 py-2 text-[13px] text-muted-foreground">
                                {T(
                                    "Henüz yok. Örneğin “Geliştirici” sekmesine GitHub, Stack Overflow, MDN ve kendi motorlarını koyabilirsin.",
                                )}
                            </li>
                        )}
                    </ul>
                </Panel>
            )}
        </>
    );
}

const field = cn(FIELD, "w-full");
function L({
    label,
    hint,
    children,
    className,
}: {
    label: string;
    hint?: string;
    children: ReactNode;
    className?: string;
}) {
    return (
        <label className={cn("flex flex-col gap-1.5", className)}>
            <span className="text-[13px] font-medium">{label}</span>
            {children}
            {hint && <span className="text-[12px] text-muted-foreground">{hint}</span>}
        </label>
    );
}

/** An API key: sealed the moment it is saved and never shown again, only replaced or deleted. */
function SecretField({
    value,
    use,
    onChange,
    label,
    placeholder,
    disabled,
}: {
    value: string;
    use: string;
    onChange: (sealed: string) => void;
    label: string;
    placeholder: string;
    disabled?: boolean;
}) {
    const [draft, setDraft] = useState("");
    const [err, setErr] = useState("");
    const saved = isSealed(value);
    useEffect(() => {
        setErr("");
        if (saved)
            isStale(value).then((old) => {
                if (old) setErr(T("Bu anahtar artık açılamıyor, yeniden gir"));
            });
    }, [value]);
    const save = async () => {
        const k = draft.trim();
        if (!k) return;
        if (!/^[\x21-\x7e]{1,200}$/.test(k)) return setErr(T("Geçerli bir anahtar değil"));
        try {
            const sealed = await seal(k, use);
            setDraft("");
            onChange(sealed);
        } catch {
            setErr(T("Anahtar şifrelenemedi. Siteyi https ya da localhost üzerinden aç"));
        }
    };
    return (
        <div className="flex flex-col gap-1.5">
            {saved ? (
                <div className={cn(FIELD, "flex items-center gap-2 pr-1.5")}>
                    <Lock className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{T("Şifreli kayıtlı")}</span>
                    <button
                        type="button"
                        onClick={() => onChange("")}
                        aria-label={T("Anahtarı sil")}
                        title={T("Anahtarı sil")}
                        className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-500"
                    >
                        <Trash2 className="size-3.5" />
                    </button>
                </div>
            ) : (
                <div className="flex gap-1.5">
                    <input
                        value={draft}
                        disabled={disabled}
                        onChange={(e) => {
                            setDraft(e.target.value);
                            setErr("");
                        }}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                save();
                            }
                        }}
                        onBlur={save}
                        type="password"
                        autoComplete="off"
                        placeholder={placeholder}
                        aria-label={label}
                        className={cn(field, "flex-1")}
                    />
                    {draft.trim() && (
                        <button
                            type="button"
                            onClick={save}
                            className="h-10 shrink-0 rounded-full bg-primary px-4 text-[13px] text-primary-foreground hover:bg-primary/90"
                        >
                            {T("Kaydet")}
                        </button>
                    )}
                </div>
            )}
            {err && <span className="text-[12px] text-muted-foreground">{err}</span>}
        </div>
    );
}

function EngineEditor({
    lang,
    value,
    onSave,
    onCancel,
}: {
    lang: string;
    value: CustomEngine;
    onSave: (e: CustomEngine) => void;
    onCancel: () => void;
}) {
    const [e, setE] = useState<CustomEngine>(value);
    const [test, setTest] = useState<{
        q: string;
        busy: boolean;
        out?: { status: string; count: number; titles: string[]; error?: string };
    }>({ q: "linux", busy: false });
    const set = (p: Partial<CustomEngine>) => setE((x) => ({ ...x, ...p }));
    const setMap = (k: keyof NonNullable<CustomEngine["map"]>, v: string) =>
        setE((x) => ({ ...x, map: { ...x.map, [k]: v } }));
    const final = (): CustomEngine => ({ ...e, id: e.id || slug(e.name, "u_"), name: e.name.trim() });
    const err = !e.name.trim()
        ? T("Bir ad ver")
        : e.type === "gcse"
          ? !/^[\w:-]{5,80}$/.test(e.cx || "")
              ? T("Arama motoru kimliği (cx) gerekli")
              : ""
          : !/^https?:\/\/\S+$/.test(e.url || "") || !e.url!.includes("{q}")
            ? T("Adres http(s) ile başlamalı ve {q} içermeli")
            : e.type === "html" && (!e.map?.items || !e.map?.title)
              ? T("HTML için sonuç ve başlık seçicisi gerekli")
              : "";
    const run = async () => {
        if (err) return;
        const d = final();
        setTest((t) => ({ ...t, busy: true, out: undefined }));
        try {
            const r = await fetch("/api/search", {
                method: "POST",
                credentials: "omit",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                    q: test.q,
                    cat: d.cat,
                    lang,
                    engines: d.id,
                    custom: [d],
                    instant: false,
                    bangs: false,
                }),
            }).then((x) => x.json());
            const st = r.engines?.[d.id] || {};
            setTest((t) => ({
                ...t,
                busy: false,
                out: {
                    status: st.status || "?",
                    count: st.count ?? r.results?.length ?? 0,
                    error: st.error || (st.code ? `HTTP ${st.code}` : undefined),
                    titles: (r.results || []).slice(0, 4).map((x: { title: string }) => x.title),
                },
            }));
        } catch {
            setTest((t) => ({
                ...t,
                busy: false,
                out: { status: "error", count: 0, titles: [], error: T("istek başarısız") },
            }));
        }
    };
    return (
        <div className="grid gap-4 p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_160px_auto]">
                <L label={T("Ad")}>
                    <input
                        value={e.name}
                        onChange={(x) => set({ name: x.target.value })}
                        placeholder={T("Benim motorum")}
                        className={field}
                    />
                </L>
                <L label={T("Sekme")}>
                    <Dropdown
                        label={T("Sekme")}
                        value={e.cat}
                        onChange={(cat) => set({ cat: cat as EngineCat })}
                        options={ECATS.map((c) => ({ value: c.id, label: T(c.label) }))}
                        className="h-9 rounded-xl bg-background px-3 text-sm dark:bg-white/[0.07]"
                    />
                </L>
                <L label={T("Tür")}>
                    <Segmented
                        id="eng-type"
                        value={e.type}
                        onChange={(type) => set({ type })}
                        options={[
                            { id: "json", label: "JSON" },
                            { id: "html", label: "HTML" },
                            { id: "gcse", label: "Google CSE" },
                        ]}
                    />
                </L>
            </div>
            {e.type === "gcse" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                    <L
                        label={T("Arama motoru kimliği (cx)")}
                        hint={T(
                            "programmablesearchengine.google.com'da motorunu oluştur, “Arama motoru kimliği”ni kopyala",
                        )}
                    >
                        <input
                            value={e.cx || ""}
                            onChange={(x) => set({ cx: x.target.value.trim() })}
                            placeholder="a1b2c3d4e5f6g7h8i"
                            className={cn(field, "font-mono")}
                        />
                    </L>
                    <L
                        label={T("API anahtarı (isteğe bağlı)")}
                        hint={T(
                            "Varsa resmi Custom Search API kullanılır (günde 100 ücretsiz sorgu). Yoksa Google'ın gömme betiğinin yolu denenir; Google bunu bazen engeller",
                        )}
                    >
                        <SecretField
                            value={e.key || ""}
                            use={GCSE}
                            onChange={(key) => set({ key })}
                            label={T("API anahtarı (isteğe bağlı)")}
                            placeholder="AIza…"
                        />
                    </L>
                </div>
            ) : (
                <>
                    <L
                        label={T("Adres")}
                        hint={T(
                            "{q} aranan kelimeler · {page} sayfa (1, 2…) · {offset} kaçıncı sonuçtan (0, 10…) · {lang} dil kodu (tr, en…)",
                        )}
                    >
                        <input
                            value={e.url || ""}
                            onChange={(x) => set({ url: x.target.value })}
                            placeholder="https://site.com/api/search?q={q}&page={page}"
                            className={cn(field, "font-mono text-[13px]")}
                        />
                    </L>
                    <div className="grid gap-3 sm:grid-cols-5">
                        {(["items", "title", "url", "content", "thumb"] as const).map((k) => (
                            <L
                                key={k}
                                label={T(
                                    {
                                        items: TX("Sonuç listesi"),
                                        title: TX("Başlık"),
                                        url: TX("Bağlantı"),
                                        content: TX("Açıklama"),
                                        thumb: TX("Küçük görsel"),
                                    }[k],
                                )}
                            >
                                <input
                                    value={e.map?.[k] || ""}
                                    onChange={(x) => setMap(k, x.target.value)}
                                    className={cn(field, "font-mono text-[12.5px]")}
                                    placeholder={
                                        e.type === "json"
                                            ? {
                                                  items: "results",
                                                  title: "title",
                                                  url: "url",
                                                  content: "snippet",
                                                  thumb: "image.src",
                                              }[k]
                                            : {
                                                  items: "div.result",
                                                  title: "h2 a",
                                                  url: T("(başlıktaki a)"),
                                                  content: "p.snippet",
                                                  thumb: "img",
                                              }[k]
                                    }
                                />
                            </L>
                        ))}
                    </div>
                    <p className="-mt-1 text-[12px] text-muted-foreground">
                        {e.type === "json"
                            ? T(
                                  "Alanlar nokta ile yazılır: data.items, author.name. Sonuç listesi boşsa yanıtın kendisi liste sayılır.",
                              )
                            : T(
                                  "CSS seçicileri. Başlık, bağlantı, açıklama ve görsel her sonucun içinde aranır.",
                              )}{" "}
                        {T("Görseller sadece izinli sitelerden gösterilir.")}
                    </p>
                </>
            )}
            <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                <input
                    value={test.q}
                    onChange={(x) => setTest((t) => ({ ...t, q: x.target.value }))}
                    aria-label={T("Deneme sorgusu")}
                    className={cn(field, "w-40")}
                />
                <button
                    onClick={run}
                    disabled={!!err || test.busy}
                    className="flex h-9 items-center gap-1.5 rounded-xl bg-muted px-3.5 text-sm hover:bg-accent disabled:opacity-50 dark:bg-white/[0.08]"
                >
                    {test.busy ? (
                        <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                        <Play className="size-3.5" />
                    )}
                    {T("Dene")}
                </button>
                <span className="min-w-0 flex-1 text-[13px]">
                    {err ? (
                        <span className="text-muted-foreground">{err}</span>
                    ) : (
                        test.out && (
                            <span className={test.out.count ? "text-foreground" : "text-red-500"}>
                                {T("{n} sonuç", { n: test.out.count })} · {test.out.status}
                                {test.out.error ? ` · ${test.out.error}` : ""}
                            </span>
                        )
                    )}
                </span>
                <button
                    onClick={onCancel}
                    className="h-9 rounded-xl px-3.5 text-sm text-muted-foreground hover:text-foreground"
                >
                    {T("Vazgeç")}
                </button>
                <button
                    onClick={() => !err && onSave(final())}
                    disabled={!!err}
                    className="flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                    <Check className="size-3.5" />
                    {T("Kaydet")}
                </button>
            </div>
            {!!test.out?.titles.length && (
                <ul className="-mt-2 flex flex-col gap-0.5 text-[13px] text-muted-foreground">
                    {test.out.titles.map((t, i) => (
                        <li key={i} className="truncate">
                            · {t}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function CatEditor({
    value,
    all,
    onSave,
    onCancel,
}: {
    value: CustomCat;
    all: { id: string; name: string; cat: string; mine: boolean }[];
    onSave: (c: CustomCat) => void;
    onCancel: () => void;
}) {
    const [c, setC] = useState<CustomCat>(value);
    const [q, setQ] = useState("");
    const t = q.trim().toLocaleLowerCase("tr");
    const list = all
        .filter((e) => !t || e.name.toLocaleLowerCase("tr").includes(t) || e.id.includes(t))
        .sort(
            (a, b) =>
                Number(c.engines.includes(b.id)) - Number(c.engines.includes(a.id)) ||
                Number(b.mine) - Number(a.mine) ||
                a.cat.localeCompare(b.cat) ||
                a.name.localeCompare(b.name, "tr"),
        );
    const toggle = (id: string) =>
        setC((x) => ({
            ...x,
            engines: x.engines.includes(id) ? x.engines.filter((y) => y !== id) : [...x.engines, id],
        }));
    const ok = c.name.trim() && c.engines.length;
    return (
        <div className="grid gap-4 p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
                <L label={T("Sekme adı")}>
                    <input
                        value={c.name}
                        onChange={(x) => setC({ ...c, name: x.target.value.slice(0, 24) })}
                        placeholder={T("Geliştirici")}
                        className={field}
                    />
                </L>
                <L label={T("Sonuç düzeni")} hint={T("Görseller seçilirse ızgara olarak gösterilir")}>
                    <Dropdown
                        label={T("Sonuç düzeni")}
                        value={c.layout}
                        onChange={(layout) => setC({ ...c, layout: layout as EngineCat })}
                        options={ECATS.map((x) => ({ value: x.id, label: T(x.label) }))}
                        className="h-9 rounded-xl bg-background px-3 text-sm dark:bg-white/[0.07]"
                    />
                </L>
            </div>
            <L label={T("Motorlar · {n} seçili", { n: c.engines.length })}>
                <input
                    value={q}
                    onChange={(x) => setQ(x.target.value)}
                    placeholder={T("Motor ara…")}
                    className={field}
                />
            </L>
            <ScrollArea className="max-h-64">
                <div className="flex flex-wrap gap-1.5 p-0.5">
                    {list.map((e) => {
                        const on = c.engines.includes(e.id);
                        return (
                            <button
                                key={e.id}
                                onClick={() => toggle(e.id)}
                                aria-pressed={on}
                                className={cn(
                                    "flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] transition-colors",
                                    on
                                        ? "bg-brand/15 text-foreground ring-1 ring-brand/40"
                                        : "bg-muted/60 text-muted-foreground hover:text-foreground dark:bg-white/[0.06]",
                                )}
                            >
                                {on && <Check className="size-3.5 text-brand" />}
                                {e.name}
                                <span className="text-[11px] opacity-60">
                                    {e.mine
                                        ? T("özel")
                                        : T(ECATS.find((x) => x.id === e.cat)?.label ?? e.cat)}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </ScrollArea>
            <div className="flex justify-end gap-2 border-t border-border/60 pt-3">
                <button
                    onClick={onCancel}
                    className="h-9 rounded-xl px-3.5 text-sm text-muted-foreground hover:text-foreground"
                >
                    {T("Vazgeç")}
                </button>
                <button
                    disabled={!ok}
                    onClick={() =>
                        onSave({
                            ...c,
                            id: c.id.length > 2 ? c.id : (slug(c.name, "c_") as `c_${string}`),
                            name: c.name.trim(),
                        })
                    }
                    className="flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                    <Check className="size-3.5" />
                    {T("Kaydet")}
                </button>
            </div>
        </div>
    );
}
