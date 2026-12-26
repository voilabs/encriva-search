import { Fragment, lazy, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
    Archive,
    CircleMinus,
    Sparkles,
    Focus,
    Quote,
    Keyboard,
    History,
    Crosshair,
    Lock,
    MessagesSquare,
    ArrowDown,
    ArrowUp,
    Ban,
    Layers,
    Undo2,
    Image as ImageIcon,
    SlidersHorizontal,
    Languages,
    CalendarDays,
    Clapperboard,
    Music,
    MapPin,
    Users,
    HardDriveDownload,
    Play,
    ChevronDown,
    ChevronRight,
    Code2,
    FlaskConical,
    Globe,
    Newspaper,
    Search,
    X,
    Magnet,
    MoreHorizontal,
    Maximize2,
    Palette,
    Shapes,
    CheckCheck,
} from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { viaFrontend, waybackUrl } from "@/lib/frontends";
import { compileRules, smallWebTier, isSlop, isPaywalled } from "@/lib/blockrules";
import { askBack, saveBack, takeBack } from "@/lib/back";
import { addHistory } from "@/lib/localhistory";
import { applyLens } from "@/lib/lens";
import { isRange, snippetDate } from "@/lib/dates";
import { embedUrl, isVideo } from "@/lib/media";
import { pickClips, pickNews, platformOf } from "@/lib/strips";
// The parts of the results page that not every search needs load on their own (lib/part.tsx).
const sidePanel = () => import("@/components/SidePanel"),
    feeds = () => import("@/components/Feeds");
const imageGrid = () => import("@/components/ImageGrid"),
    newsPage = () => import("@/components/NewsPage");
let aiSummaryMod: typeof import("@/components/AiSummary") | null = null;
const aiSummary = () => import("@/components/AiSummary").then((m) => (aiSummaryMod = m));
const answerCard = () => import("@/components/AnswerCard"),
    advancedSearch = () => import("@/components/AdvancedSearch");
const SidePanel = part(sidePanel),
    WikiPanel = part(() => sidePanel().then((m) => ({ default: m.WikiPanel }))),
    RelatedRow = part(() => sidePanel().then((m) => ({ default: m.RelatedRow })));
const ClipStrip = part(() => feeds().then((m) => ({ default: m.ClipStrip }))),
    NewsStrip = part(() => feeds().then((m) => ({ default: m.NewsStrip }))),
    PlatformBar = part(() => feeds().then((m) => ({ default: m.PlatformBar })));
const ImageGrid = part(imageGrid),
    ImageSkeleton = part(() => imageGrid().then((m) => ({ default: m.ImageSkeleton })));
const NewsPage = part(newsPage),
    NewsSkeleton = part(() => newsPage().then((m) => ({ default: m.NewsSkeleton })));
const AiSummary = part(aiSummary),
    AnswerCard = part(answerCard),
    AdvancedSearch = part(advancedSearch);
const summaryOf = (q: string, lang: string) => aiSummaryMod?.summaryOf(q, lang); // nothing kept before the summary's code is in
import { isSealed } from "@/lib/secret";
import { pickWiki } from "@/lib/wiki";
import SearchBox, { type SearchBoxHandle } from "@/components/SearchBox";
import {
    Apps,
    Favicon,
    Frame,
    SettingsLink,
    goAi,
    goMaps,
    mapsUrl,
    siteName,
    useAppSettings,
    useHeldBack,
} from "@/components/AppFrame";
import { resolveBang } from "@/lib/bangs";
import { ACTIONS, actionFor, keyLabel, keyOf, type Shortcuts } from "@/lib/shortcuts";
import { openMenu, type SiteRows } from "@/components/LinkMenu";
import { cn } from "@/lib/utils";
import { part } from "@/lib/part";
import { Dropdown } from "@/components/ui/tips";
import {
    isLocked,
    LANGS,
    addVisited,
    cleanUrl,
    hostMatches,
    loadVisited,
    type Settings,
    type SiteList,
} from "@/lib/settings";
import { localAnswer } from "@/lib/answers";
import { type ImgFilter } from "@/lib/search";
import { T, TN, TX, num, uiLang } from "@/lib/i18n";
import { FIELD, ICON, ICON_IMG, ICON_ON, PIECES, ROUND, SEG, SEG_HOVER } from "@/lib/surface";
import { LineTabs, RailTabs, RowTabs } from "@/components/CategoryTabs";
import { pickBy, useBy } from "@/lib/layout";
import { Wordmark } from "@/components/Logo";
import { Copyright } from "@/components/SiteFooter";
import SearchLog, { engineLines, type LogLine } from "@/components/SearchLog";
import type { AnyAnswer } from "@/components/AnswerCard";
import {
    type Bang,
    type Category,
    type BuiltinCategory,
    type WikiSummary,
    type EngineStatus,
    type Result,
    ENGINE_NAMES,
    crumbs,
    streamSearch,
    type Panel,
    type Sug,
    favicon,
    pageUrl,
    aiUrl,
    urlQuery,
    hereUrl,
    viaSpy,
    langFromUrl,
    langParams,
} from "@/lib/search";

const KIT_POP =
    "select-menu rounded-[22px] shadow-[0_1px_2px_rgb(0_0_0/0.06),0_20px_48px_-12px_rgb(0_0_0/0.4)] ring-1 ring-foreground/[0.06] dark:ring-white/[0.06]";
const EASE = [0.23, 1, 0.32, 1] as const;
// Image colour filter values (the server's list) with their Turkish labels, the dictionary keys.
const IMG_COLORS = [
    ["red", TX("Kırmızı")],
    ["orange", TX("Turuncu")],
    ["yellow", TX("Sarı")],
    ["green", TX("Yeşil")],
    ["teal", TX("Camgöbeği")],
    ["blue", TX("Mavi")],
    ["purple", TX("Mor")],
    ["pink", TX("Pembe")],
    ["brown", TX("Kahverengi")],
    ["black", TX("Siyah")],
    ["gray", TX("Gri")],
    ["white", TX("Beyaz")],
];
const CATS: { id: BuiltinCategory; label: string; icon: typeof Globe }[] = [
    { id: "web", label: "Web", icon: Globe },
    { id: "images", label: TX("Görseller"), icon: ImageIcon },
    { id: "videos", label: TX("Videolar"), icon: Clapperboard },
    { id: "music", label: TX("Müzik"), icon: Music },
    { id: "news", label: TX("Haberler"), icon: Newspaper },
    { id: "code", label: TX("Kod"), icon: Code2 },
    { id: "science", label: TX("Bilim & Kitap"), icon: FlaskConical },
    { id: "maps", label: TX("Haritalar"), icon: MapPin },
    { id: "social", label: TX("Sosyal"), icon: Users },
    { id: "files", label: TX("Dosyalar"), icon: HardDriveDownload },
];

interface View {
    results: Result[];
    engines: Record<string, EngineStatus>;
    done: boolean;
    /** The stream has closed: the extras that come after "done" (strips, related, wiki) are in. */
    closed?: boolean;
    ms?: number;
    cached?: boolean;
    error?: boolean;
    more?: boolean; // ...and it dropped while loading a further page
    broke?: boolean; // the connection dropped, but there are results to keep
    answer?: AnyAnswer;
    bang?: Bang;
    panel?: Panel;
    loadingMore?: boolean;
    pendingSite?: string;
    notice?: string;
    added?: number;
    pageOf?: Record<string, number>; // results that "more results" brought: address -> page
    correction?: string;
}
const EMPTY: View = { results: [], engines: {}, done: false };

function dotClass(s?: string) {
    if (!s) return "bg-amber-500 animate-pulse";
    return s === "ok" ? "bg-emerald-500" : s === "empty" ? "bg-muted-foreground/50" : "bg-red-500";
}

export default function SearchPage() {
    const [query, setQuery] = useState("");
    const [active, setActive] = useState<{ q: string; page: number; cat: Category; tab: Category } | null>(
        null,
    ); // cat: layout shown, tab: the tab searched (a user tab keeps its id)
    const [cat, setCat] = useState<Category>("web");
    const [view, setView] = useState<View>(EMPTY);
    const [feeds, setFeeds] = useState<{ news: Result[]; social: Result[] }>({ news: [], social: [] }); // strips on the web tab
    const [wikis, setWikis] = useState<Record<string, WikiSummary>>({}); // Wikipedia summaries the stream brought
    const [plat, setPlat] = useState(""); // platform filter of the social tab
    const [selUrl, setSelUrl] = useState<string | null>(null);
    const activeRef = useRef(active);
    activeRef.current = active;
    const [scrolled, setScrolled] = useState(false);
    const box = useRef<SearchBoxHandle>(null);
    const [full, setFull] = useState(false); // phones: the search box is a full-screen sheet
    const ctrl = useRef<AbortController | null>(null);
    const [settings, updateSettings, , settingsReady] = useAppSettings();
    const [log, setLog] = useState<LogLine[]>([]);
    const [related, setRelated] = useState<Sug[]>([]);
    const [reveal, setReveal] = useState(false);
    const [engOpen, setEngOpen] = useState(false); // engine list, folded on narrow screens
    const [toast, setToast] = useState<{ key: SiteList; host: string } | null>(null);
    const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const [visited, setVisited] = useState<Set<string>>(new Set());
    useEffect(() => setVisited(new Set(loadVisited())), []);
    const runRef = useRef<
        (q: string, page?: number, c?: Category, append?: boolean, tf?: string, fromAddress?: boolean) => void
    >(() => {});
    useEffect(() => {
        if (!settingsReady) return; // run the URL's search with the saved settings, not the defaults
        const fromUrl = () => {
            const u = new URLSearchParams(location.search),
                q = urlQuery()?.trim();
            // A link from an earlier version with the words after # (#q=…): the address becomes ?q=… again.
            if (q && !u.has("q") && location.hash)
                history.replaceState(
                    history.state,
                    "",
                    settings.noHistory ? "/search" + location.search : pageUrl(q, [...u.entries()]),
                );
            // Old AI links (/search?q=…&c=ai&id=…) and map links (…&c=maps) move to their own pages.
            if (u.get("c") === "ai") {
                location.replace(aiUrl(q ?? "", Number(u.get("id")) || Date.now()));
                return;
            }
            if (q && u.get("c") === "maps" && settings.mapView) {
                location.replace(mapsUrl(q, u.get("yer")));
                return;
            }
            if (u.has("back")) {
                // From the bar of a private view page: this tab's own search, or the one in the tab that opened the page.
                const own = takeBack();
                (own ? Promise.resolve(own) : askBack()).then((b) => {
                    history.replaceState(null, "", b ? "/search" : "/");
                    if (b) saveBack(b);
                    fromUrl();
                });
                return;
            }
            // The search that was open when the user went to the settings or a private view page, or one the home page
            // handed over in history-free mode. A conversation or a map search has a page of its own.
            const back = takeBack();
            if (back?.c === "ai" || (back?.c === "maps" && settings.mapView)) {
                saveBack(back);
                location.replace(back.c === "ai" ? "/ai" : "/maps");
                return;
            }
            if (!q && back) {
                const c = (
                    CATS.some((x) => x.id === back.c) || settings.customCats.some((x) => x.id === back.c)
                        ? back.c
                        : "web"
                ) as Category;
                const restored = isLocked("lang") ? "" : back.lang;
                setQlang(restored);
                langRef.current = restored || settings.lang;
                setTime(back.time);
                setLensId(back.lens);
                lensRef.current = back.lens;
                setVerbatim(back.verb);
                verbRef.current = back.verb;
                setImgF(back.img);
                imgRef.current = back.img;
                setQuery(back.q);
                setCat(c);
                runRef.current(back.q, 1, c, false, back.time);
                return;
            }
            // Nothing to show: the home page has the search box.
            if (!q) {
                location.replace("/");
                return;
            }
            const uc = u.get("c") || "web";
            const c = (
                CATS.some((x) => x.id === uc) || settings.customCats.some((x) => x.id === uc) ? uc : "web"
            ) as Category;
            // ?gl=de, ?gl=us&hl=en…: the results in that region and language, as the language filter (Sıfırla clears it).
            const ql = isLocked("lang") ? "" : langFromUrl(u, settings.lang);
            setQlang(ql === settings.lang ? "" : ql);
            langRef.current = ql || settings.lang;
            setQuery(q);
            setCat(c);
            runRef.current(q, Math.max(1, Number(u.get("p")) || 1), c, false, undefined, true);
        };
        fromUrl();
        window.addEventListener("popstate", fromUrl);
        return () => window.removeEventListener("popstate", fromUrl);
    }, [settingsReady]);
    // What "back to search" on a private view page and the settings return to: the search on screen.
    const keep = useHeldBack(() =>
        active
            ? { q: active.q, c: active.tab, lang: qlang, time, lens: lensId, verb: verbatim, img: imgF }
            : null,
    );
    useEffect(() => {
        setReveal(false);
        setExpanded(new Set());
    }, [active?.q, active?.cat]);
    // Related searches: autocomplete for the finished query, minus the query itself.
    const relKey = useRef("");
    useEffect(() => {
        const key = active ? `${active.q}|${active.cat}|${settings.lang}` : "";
        if (key === relKey.current) return; // same search (e.g. "load more"): keep the list
        relKey.current = key;
        setRelated([]); // the new list comes in the search's stream
    }, [active?.q, active?.cat, settings.lang]);
    const [toolsOpen, setToolsOpen] = useState(false); // filter row under the categories
    const [aiOp, setAiOp] = useState(false); // the server has its own model (AI_ENDPOINT)
    useEffect(() => {
        if (settings.ai?.on)
            fetch("/api/ai")
                .then((r) => r.json())
                .then((j) => setAiOp(!!j.operator))
                .catch(() => {});
    }, [settings.ai?.on]);
    // Latest render's values for the global key handler (avoids re-binding on every render).
    const keys = useRef<{
        shown: Result[];
        toggle: (k: SiteList, h: string) => void;
        open: (r: Result) => void;
        href: (u: string) => string;
        tab: (i: number) => void;
        scope: (h: string, only: boolean) => void;
        verbatim: () => void;
    }>({
        shown: [],
        toggle: () => {},
        open: () => {},
        href: (u) => u,
        tab: () => {},
        scope: () => {},
        verbatim: () => {},
    });
    const [time, setTime] = useState("");
    const [rangeOpen, setRangeOpen] = useState(false);
    const [imgF, setImgF] = useState<ImgFilter>({}); // images tab: size, color, type
    const imgRef = useRef<ImgFilter>({});
    const [agreed, setAgreed] = useState(false); // only results that 2+ engines found
    // Per-search language from the Tools menu ("" = the language in settings).
    const [qlang, setQlang] = useState("");
    const langRef = useRef("");
    const [lensId, setLensId] = useState(""); // active search lens (settings.lenses)
    const lensRef = useRef("");
    const [verbatim, setVerbatim] = useState(false); // exact match: every term quoted, no rewriting
    const verbRef = useRef(false);
    const [helpOpen, setHelpOpen] = useState(false); // "?" shortcut list
    langRef.current = qlang || settings.lang;
    const [advOpen, setAdvOpen] = useState(false);
    const viewRef = useRef(view);
    viewRef.current = view;

    // append = "load more": keep what is on screen and add the next page below it (deduped).
    const run = useCallback(
        async (q: string, page = 1, c: Category = cat, append = false, tf = time, fromAddress = false) => {
            q = q.trim();
            if (!q) return;
            // The user's own bangs and changes come first. q stays as typed; `sent` is what the server gets.
            const sent: ReturnType<typeof resolveBang> = settings.bangs
                ? resolveBang(q, settings.customBangs, settings.bangEdits)
                : { q, bangs: false };
            if (sent.url) {
                window.location.assign(sent.url);
                return;
            }
            // History-free mode: the query never reaches the address bar or the tab title, both of which the
            // browser writes into its history. The page itself stays at a bare /search.
            // The map app is a page of its own.
            if (c === "maps" && settings.mapView) {
                goMaps(q, settings);
                return;
            }
            document.title = settings.noHistory ? "Encriva" : `${q} — Encriva`;
            const bare = "/search";
            if (!append && settings.noHistory) {
                if (location.pathname !== bare) history.pushState(null, "", bare);
                else if (location.search || location.hash) history.replaceState(null, "", bare);
            } else if (!append) {
                const url = pageUrl(q, [
                    ...(c !== "web" ? [["c", c] as [string, string]] : []),
                    ...(page > 1 ? [["p", page] as [string, number]] : []),
                    ...langParams(langRef.current, settings.lang),
                ]);
                if (hereUrl() !== url)
                    history[fromAddress ? "replaceState" : "pushState"](history.state, "", url);
            }
            // A user tab searches its own engine list and shows results in its chosen layout.
            const cc = settings.customCats.find((x) => x.id === c);
            const layout: BuiltinCategory = cc ? cc.layout : (c as BuiltinCategory);
            const gc = settings.gcse?.cx?.trim();
            const extra = {
                safe: settings.safe,
                ...(layout === "images" && { img: imgRef.current }),
                custom: settings.customEngines
                    .filter((e) => !settings.disabled.includes(e.id))
                    .map((e) => (e.key && !isSealed(e.key) ? { ...e, key: "" } : e)),
                ...(gc &&
                    /^[\w:-]{5,80}$/.test(gc) && {
                        gcse: { cx: gc, ...(isSealed(settings.gcse.key) && { key: settings.gcse.key }) },
                    }),
                ...(cc && { engines: cc.engines, mix: true }),
            };
            setActive({ q, page, cat: layout, tab: c });
            if (settings.keepHistory && !append && page === 1) addHistory(q);
            setSelUrl(null);
            ctrl.current?.abort();
            const ac = new AbortController();
            ctrl.current = ac;
            const t0 = performance.now();
            const L = (level: LogLine["level"], text: string, end?: boolean) => {
                if (settings.devLog)
                    setLog((xs) => [...xs.slice(-400), { t: performance.now(), level, text, end }]);
            };
            L(
                "info",
                `$ encriva "${q}"  tab=${c} page=${page} lang=${langRef.current}${settings.torOnly ? " tor=only" : ""}${settings.disabled.length ? ` off=${settings.disabled.join(",")}` : ""}${tf ? ` time=${tf}` : ""}`,
            );
            let engines: Record<string, EngineStatus> = {};
            const prev = append ? viewRef.current : null;
            let answer: AnyAnswer | undefined = prev
                ? prev.answer
                : settings.instant && page === 1
                  ? (localAnswer(q) ?? undefined)
                  : undefined;
            let bang: Bang | undefined = prev?.bang;
            let panel: Panel | undefined = prev?.panel;
            const base = prev?.results ?? [];
            const seen = new Set(base.map((r) => r.url));
            const withBase = (rs: Result[]) =>
                base.length ? [...base, ...rs.filter((r) => !seen.has(r.url))] : rs;
            if (!append) {
                setFeeds({ news: [], social: [] });
                setPlat("");
                // The strips belong to a plain web search: no filter, operator, lens or bang, first page.
                setWikis({});
            }
            // The strips belong to a plain web search: no filter, operator, lens or bang, first page.
            // They come in the search's own stream, like related searches, so one search is one request.
            const plain =
                !append &&
                c === "web" &&
                page === 1 &&
                !tf &&
                !lensRef.current &&
                !verbRef.current &&
                q.length <= 80 &&
                !/(^|\s)([!@]\S|-?\w+:\S)|"/.test(q);
            const feedKinds = plain
                ? (["news", "social"] as const).filter(
                      (k) => settings[k === "news" ? "webNews" : "webSocial"],
                  )
                : [];
            const wantRelated = !append && page === 1 && c !== "images" && settings.related;
            box.current?.close();
            setView(prev ? { ...prev, done: false, loadingMore: true, broke: false } : { ...EMPTY, answer });
            if (!append) window.scrollTo({ top: 0 });
            let results: Result[] = [];
            let holdTimer: ReturnType<typeof setTimeout> | undefined;
            try {
                let painted = false;
                let pendingSite: string | undefined;
                let finished = false;
                const lens = settings.lenses?.find((l) => l.id === lensRef.current);
                for await (const ev of streamSearch(
                    applyLens(verbRef.current ? verbatimQ(sent.q) : sent.q, lens),
                    page,
                    layout,
                    ac.signal,
                    isLocked("lang") ? settings.lang : lens?.lang || langRef.current,
                    tf || lens?.time || "",
                    settings.instant,
                    settings.disabled,
                    settings.torOnly,
                    sent.bangs,
                    { ...extra, feeds: [...feedKinds], related: wantRelated },
                )) {
                    if (ctrl.current !== ac || ac.signal.aborted) return; // a newer search took over
                    if (ev.type === "redirect") {
                        L(
                            "info",
                            `bang → ${T("{url} adresine yönlendiriliyor", { url: ev.redirect.split("?")[0] })}`,
                        );
                        window.location.assign(ev.redirect);
                        return;
                    }
                    if (ev.type === "cached") L("dim", T("önbellekten geldi (motorlara yeniden sorulmadı)"));
                    // Extras of the same stream; they may arrive after "done" and never touch the result list.
                    if (ev.type === "feed") {
                        const k = ev.kind;
                        if (ev.results.length)
                            setFeeds((f) => ({
                                ...f,
                                [k]:
                                    k === "news"
                                        ? pickNews(ev.results, sent.q)
                                        : pickClips(ev.results, sent.q),
                            }));
                        continue;
                    }
                    if (ev.type === "related") {
                        const norm = (x: string) => x.toLocaleLowerCase(langRef.current).trim();
                        setRelated(ev.items.filter((x) => norm(x.q) !== norm(sent.q)).slice(0, 8));
                        continue;
                    }
                    if (ev.type === "wiki") {
                        setWikis((w) => ({ ...w, [ev.url]: ev.wiki }));
                        continue;
                    }
                    if (ev.type === "bang") {
                        bang = sent.name ? { ...ev.bang, name: sent.name } : ev.bang;
                        if (ev.bang.category && ev.bang.category !== c) {
                            setCat(ev.bang.category as Category);
                            setActive({
                                q,
                                page,
                                cat: ev.bang.category as Category,
                                tab: ev.bang.category as Category,
                            });
                        }
                    } else if (ev.type === "answer") {
                        if (settings.instant && !answer) answer = ev.answer;
                        // The server no longer holds "done" back for the instant answer: one that comes after it joins the page.
                        if (finished) {
                            if (answer === ev.answer) setView((v) => ({ ...v, answer }));
                            continue;
                        }
                    } else if (ev.type === "panel") {
                        panel = ev.panel;
                    } else if (ev.type === "start") {
                        engines = Object.fromEntries(ev.engines.map((e) => [e, {}]));
                        L(
                            "info",
                            T("{n} motora soruluyor: {list}", {
                                n: ev.engines.length,
                                list: ev.engines.map((e) => ENGINE_NAMES[e] ?? e).join(", "),
                            }),
                        );
                    } else if (ev.type === "engine") {
                        engines = {
                            ...engines,
                            [ev.engine]: { status: ev.status, ms: ev.ms, count: ev.count },
                        };
                        for (const l of engineLines(ev.engine, ev, performance.now())) L(l.level, l.text);
                        results = ev.results;
                        // Hold the first paint briefly so early engines don't reshuffle the list in front of the user.
                        // Until a reliable engine has answered the order is chance (ev.solid), so that wait is longer.
                        // When the wait is over the list is painted even if no other engine answers by then.
                        const hold = ev.solid === false ? 1000 : 250;
                        if (!append && !painted && results.length && performance.now() - t0 < hold) {
                            clearTimeout(holdTimer);
                            holdTimer = setTimeout(
                                () => {
                                    if (
                                        painted ||
                                        finished ||
                                        ctrl.current !== ac ||
                                        ac.signal.aborted ||
                                        !results.length
                                    )
                                        return;
                                    painted = true;
                                    setView({
                                        results,
                                        engines,
                                        done: false,
                                        answer,
                                        bang,
                                        panel,
                                        pendingSite,
                                    });
                                },
                                t0 + hold - performance.now(),
                            );
                            continue;
                        }
                        painted = painted || results.length > 0;
                    } else if (ev.type === "merged") {
                        results = ev.results;
                        painted = true;
                        pendingSite = ev.siteHost;
                        if (ev.siteHost)
                            L(
                                "info",
                                T("site sorgusu algılandı: {host} için alt bağlantılar aranıyor", {
                                    host: ev.siteHost,
                                }),
                            );
                    } else if (ev.type === "done") {
                        if (ev.notice === "tor-unavailable")
                            L(
                                "err",
                                T("Tor zorunlu ama bu sunucuda Tor yok: hiçbir motora istek gönderilmedi"),
                            );
                        for (const [id, e] of Object.entries(ev.engines))
                            if (!engines[id]?.status && e.status)
                                for (const l of engineLines(id, e, performance.now())) L(l.level, l.text);
                        L(
                            "info",
                            T("bitti: {n} sonuç, {ms}ms", {
                                n: ev.results.length,
                                ms: Math.round(performance.now() - t0),
                            }) + (ev.cached ? ` (${T("önbellek")})` : ""),
                            true,
                        );
                        finished = true;
                        setView({
                            results: withBase(ev.results),
                            engines: ev.engines,
                            done: true,
                            ms: Math.round(performance.now() - t0),
                            cached: ev.cached,
                            notice: ev.notice,
                            correction: append ? prev?.correction : ev.correction,
                            answer,
                            bang,
                            panel: append ? prev?.panel : ev.panel,
                            added: ev.results.filter((r) => !seen.has(r.url)).length,
                            pageOf: append
                                ? {
                                      ...prev?.pageOf,
                                      ...Object.fromEntries(
                                          ev.results
                                              .filter((r) => !seen.has(r.url))
                                              .map((r) => [r.url, page]),
                                      ),
                                  }
                                : undefined,
                        });
                        continue;
                    }
                    if (!append) setView({ results, engines, done: false, answer, bang, panel, pendingSite });
                }
                // The stream closed without its final event (server restart, proxy cut): don't spin forever.
                if (!finished && !ac.signal.aborted && ctrl.current === ac)
                    throw new Error("stream ended early");
                if (ctrl.current === ac && !ac.signal.aborted) setView((v) => ({ ...v, closed: true }));
            } catch (e) {
                if ((e as Error).name !== "AbortError" && ctrl.current === ac) {
                    L("err", `${T("bağlantı hatası")}: ${(e as Error).message}`, true);
                    const ms = Math.round(performance.now() - t0);
                    // Never take away results that are already on screen.
                    setView(
                        prev
                            ? { ...prev, done: true, loadingMore: false, broke: true, more: true }
                            : results.length
                              ? { results, engines, done: true, ms, answer, bang, panel, broke: true }
                              : { ...EMPTY, answer, done: true, ms, error: true },
                    );
                }
            } finally {
                clearTimeout(holdTimer);
            }
        },
        [cat, settings, time],
    );
    runRef.current = run;

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 4);
        const onKey = (e: KeyboardEvent) => {
            if ((document.activeElement as HTMLElement | null)?.getAttribute("role") === "combobox") {
                if (e.key === "Escape") (document.activeElement as HTMLElement).blur();
                return;
            }
            // Leave keys alone inside other controls, dialogs/sheets, and IME composition.
            const t = e.target as HTMLElement | null;
            if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
            if (t?.closest?.('input, textarea, select, button, a, [contenteditable="true"], [role="dialog"]'))
                return;
            if (document.querySelector('[role="dialog"]')) return;
            if (e.key === "Escape") {
                setHelpOpen(false);
                return;
            }
            if (/^[1-9]$/.test(e.key)) {
                keys.current.tab(Number(e.key) - 1);
                return;
            }
            const act = actionFor(settings.shortcuts, e.key),
                K = keys.current;
            if (!act) return;
            const list = K.shown,
                idx = list.findIndex((r) => r.url === selUrl),
                cur = list[idx];
            if (act === "help") setHelpOpen((v) => !v);
            else if (act === "focus") box.current?.focus(true);
            else if (act === "next") setSelUrl(list[Math.min(idx + 1, list.length - 1)]?.url ?? null);
            else if (act === "prev") setSelUrl(list[Math.max(idx - 1, 0)]?.url ?? null);
            else if (!cur) return;
            else if (act === "open") {
                K.open(cur);
                window.open(K.href(cur.url), "_blank", "noopener,noreferrer");
            } else if (act === "block") K.toggle("blocked", cur.host);
            else if (act === "boost") K.toggle("boosted", cur.host);
            else if (act === "lower") K.toggle("lowered", cur.host);
            else if (act === "only") K.scope(cur.host, true);
            else if (act === "exclude") K.scope(cur.host, false);
            else if (act === "verbatim") K.verbatim();
            e.preventDefault();
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("scroll", onScroll);
            window.removeEventListener("keydown", onKey);
        };
    }, [selUrl, settings.shortcuts]);

    useEffect(() => {
        const i = keys.current.shown.findIndex((r) => r.url === selUrl);
        if (i >= 0)
            (
                document.querySelector(`[data-i="${i}"]`) ??
                document.querySelector(`[data-url="${CSS.escape(selUrl ?? "")}"]`)
            )?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, [selUrl]);

    // The site half of the link menu, for links whose site is among the results.
    const siteRows: SiteRows = (url) => {
        let host = "";
        try {
            host = new URL(url).hostname;
        } catch {
            return null;
        }
        const bare = host.replace(/^www\./, "");
        const r =
            view.results.find((x) => x.url === url) ??
            view.results.find((x) => x.host.replace(/^www\./, "") === bare);
        if (!active || !r) return null;
        const item = (k: SiteList, icon: React.ReactNode, short: string, add: string, del: string) => {
            const on = hostMatches(host, settings[k]),
                label = on ? del : add;
            // A list the operator disabled: the row says so instead of offering a switch that cannot work.
            return isLocked(k)
                ? { icon: <Lock />, short, label, hint: T("Sunucu yöneticisi sabitledi"), run: () => {} }
                : { icon, short, label, on, danger: k === "blocked", run: () => toggleList(k, host) };
        };
        return {
            sub: r.url === url ? r.engines.map((e) => ENGINE_NAMES[e] ?? e).join(" · ") : undefined,
            rows: [
                { icon: <Crosshair />, label: T("Sadece bu sitede ara"), run: () => scope(host, true) },
                {
                    icon: <CircleMinus />,
                    label: T("Bu aramada siteyi hariç tut"),
                    run: () => scope(host, false),
                },
                ...(settings.archiveLink
                    ? [
                          {
                              icon: <Archive />,
                              label: T("Arşivdeki kopyası"),
                              run: () => {
                                  window.open(
                                      viaSpy(waybackUrl(url), uiLang()),
                                      "_blank",
                                      "noopener,noreferrer",
                                  );
                              },
                          },
                      ]
                    : []),
            ],
            site: [
                item(
                    "boosted",
                    <ArrowUp />,
                    T("Öne çıkar"),
                    T("Siteyi öne çıkar"),
                    T("Öne çıkarmayı kaldır"),
                ),
                item(
                    "lowered",
                    <ArrowDown />,
                    T("Aşağı çek"),
                    T("Siteyi aşağı çek"),
                    T("Aşağı çekmeyi kaldır"),
                ),
                item("blocked", <Ban />, T("Engelle"), T("Siteyi engelle"), T("Engeli kaldır")),
            ],
        };
    };
    const href = (u: string) =>
        viaSpy(viaFrontend(settings.cleanLinks ? cleanUrl(u) : u, settings.frontends), uiLang());
    for (const e of settings.customEngines) ENGINE_NAMES[e.id] = e.name; // engine panel labels
    const allTabs: { id: Category; label: string; icon: typeof Globe }[] = [
        ...CATS,
        ...settings.customCats.map((x) => ({ id: x.id, label: x.name, icon: Layers })),
    ];
    const AI_TAB = { id: "ai" as const, label: TX("AI Modu"), icon: Sparkles };
    const look = settings.layout,
        by = pickBy(look);
    // The AI mode is a page of its own: it opens with the summary of this search, when there is one.
    const toAi = () => {
        const q = (active?.q ?? query).trim(),
            st = q ? summaryOf(q, langRef.current) : undefined;
        goAi(q, settings, st ? [{ q, st, lang: langRef.current }] : undefined);
    };
    const pickCat = (c: Category | "ai") => {
        if (c === "ai") toAi();
        else pickSearch(c);
    };
    const pickSearch = (c: Category) => {
        setCat(c);
        if (query.trim()) run(query, 1, c);
        else box.current?.focus();
    };
    const activeFilters =
        (verbatim ? 1 : 0) +
        (lensId ? 1 : 0) +
        (qlang ? 1 : 0) +
        (time ? 1 : 0) +
        (agreed ? 1 : 0) +
        Object.keys(imgF).length;
    const catTabs = { tabs: [AI_TAB, ...allTabs], cat, onPick: pickCat };
    const filterBtn = (
        <button
            type="button"
            onClick={() => setToolsOpen((v) => !v)}
            aria-expanded={toolsOpen || activeFilters > 0}
            aria-label={T("Filtreler")}
            className={cn(
                "relative ml-auto flex h-9 shrink-0 items-center gap-2 rounded-(--ctl-r) px-3.5 text-[13.5px] text-foreground pointer-coarse:h-10",
                by(
                    cn(
                        "-mr-2 px-2.5 transition-colors hover:bg-foreground/[0.045] hover:text-foreground lg:ml-1 lg:mr-0 dark:hover:bg-white/[0.06]",
                        !toolsOpen && !activeFilters && "text-muted-foreground",
                    ),
                    ROUND,
                ),
            )}
        >
            <SlidersHorizontal className="size-4" />
            <span className={by("hidden xl:inline", "max-sm:hidden")}>{T("Filtreler")}</span>
            {activeFilters > 0 && (
                <span className="grid size-5 place-items-center rounded-full bg-brand text-[11px] font-medium tabular-nums text-brand-ink">
                    {activeFilters}
                </span>
            )}
        </button>
    );

    const shell = by(
        "mx-auto grid w-full grid-cols-[minmax(0,1fr)] gap-x-8 px-4 sm:px-6 lg:grid-cols-[84px_minmax(0,1fr)_264px] lg:px-8 xl:grid-cols-[104px_minmax(0,1fr)_360px] xl:gap-x-12 2xl:grid-cols-[120px_minmax(0,700px)_minmax(0,1fr)] 2xl:gap-x-16 2xl:pl-[clamp(2rem,4vw,6rem)]",
        "mx-auto grid w-full grid-cols-[minmax(0,1fr)] gap-x-8 px-4 sm:px-6 lg:grid-cols-[88px_minmax(0,1fr)_264px] lg:px-6 xl:grid-cols-[200px_minmax(0,1fr)_340px] 2xl:grid-cols-[232px_minmax(0,720px)_minmax(0,1fr)] 2xl:gap-x-10",
    );
    const body = shell;
    const entries = Object.entries(view.engines);
    const finished = entries.filter(([, v]) => v.status).length;
    const progress = view.done ? 100 : Math.max(10, (finished / Math.max(entries.length, 1)) * 100);
    // Personal domain lists, applied only here in the browser.
    // Order: page, then boosted, ordinary, lowered. Blocked results are never in the list; they have their own box.
    const chip = cn(
        "shrink-0 whitespace-nowrap rounded-(--ctl-r)",
        by(
            "h-8 border border-foreground/[0.09] px-3 text-[13px] transition-colors hover:bg-muted hover:text-foreground pointer-coarse:h-9 dark:border-white/[0.08] dark:hover:bg-white/[0.06]",
            cn("h-9 px-3.5 text-[13.5px] text-foreground pointer-coarse:h-10", ROUND),
        ),
    );
    const setImg = (p: Partial<ImgFilter>) => {
        const next = Object.fromEntries(
            Object.entries({ ...imgRef.current, ...p }).filter(([, v]) => v),
        ) as ImgFilter;
        imgRef.current = next;
        setImgF(next);
        if (active) run(active.q, 1, active.tab);
    };
    const rules = compileRules(settings.blockRules ?? []);
    const isBlocked = (r: Result) =>
        hostMatches(r.host, settings.blocked) || (rules.count > 0 && rules.test(r.url));
    const pages = !!active && !["images", "videos", "music", "files", "maps", "social"].includes(active.cat);
    // Site diversity only makes sense for page lists; media, files, maps and posts stay as they came.
    const diverse =
        settings.diversity &&
        !!active &&
        !["news", "images", "videos", "music", "files", "maps", "social"].includes(active.cat);
    const agreedOn = agreed && !!active && active.cat !== "images";
    const pageOf = (r: Result) => view.pageOf?.[r.url] ?? 1;
    const siteKey = (r: Result) => `${pageOf(r)}|${r.host.replace(/^www\./, "")}`; // site diversity counts per page, so a new page stays full
    const shown = (() => {
        const kept = view.results
            .filter((r) => !isBlocked(r))
            .filter((r) => !agreedOn || r.engines.length > 1);
        // The site the query names stays first whatever the lists and modes say, unless the user lowered that very site.
        const tier = (r: Result) =>
            hostMatches(r.host, settings.lowered)
                ? 5
                : r.nav && pages
                  ? -1
                  : hostMatches(r.host, settings.boosted)
                    ? 0
                    : 1 +
                      (settings.smallWeb && pages ? smallWebTier(r.host) : 1) +
                      (settings.slopFilter && pages && isSlop(r.host) ? 2 : 0);
        const ordered = kept
            .map((r, i) => [r, tier(r), i] as const)
            .sort((a, b) => pageOf(a[0]) - pageOf(b[0]) || a[1] - b[1] || a[2] - b[2])
            .map(([r]) => r);
        if (!diverse) return ordered;
        // Site diversity: keep the first 2 per host, collapse the rest behind a button.
        const seen = new Map<string, number>();
        return ordered.filter((r) => {
            const h = siteKey(r);
            const n = (seen.get(h) ?? 0) + 1;
            seen.set(h, n);
            return n <= 2 || expanded.has(h);
        });
    })();
    // Forum and discussion results gathered into their own block (web tab, first page).
    const disc =
        settings.discussions && active?.cat === "web"
            ? shown.filter((r) => pageOf(r) === 1 && isForum(r.url)).slice(0, 5)
            : [];
    const discSet = new Set(disc.length >= 2 ? disc.map((r) => r.url) : []);
    // Strips: blocked sites stay out of them too.
    const onWeb = active?.cat === "web" && active.tab === "web";
    const news = onWeb ? feeds.news.filter((r) => !isBlocked(r)) : [],
        clips = onWeb ? feeds.social.filter((r) => !isBlocked(r)) : [];
    const social = active?.cat === "social";
    // The social tab shows its videos as a strip on top; it waits for the end of the search, so tiles do not jump around.
    const topClips = social && !plat && view.done ? pickClips(shown.filter((r) => pageOf(r) === 1)) : [];
    const inStrip = new Set(topClips.map((r) => r.url));
    const listed = discSet.size
        ? shown.filter((r) => !discSet.has(r.url))
        : social
          ? shown.filter((r) => (plat ? platformOf(r) === plat : !inStrip.has(r.url)))
          : shown;
    const firstPage = listed.filter((x) => pageOf(x) === 1).length;
    // For each host, the last shown result gets a "N more" button.
    const moreAfter = new Map<string, { key: string; host: string; n: number }>();
    if (diverse) {
        const total = new Map<string, number>();
        for (const r of view.results)
            if (!isBlocked(r)) {
                const h = siteKey(r);
                total.set(h, (total.get(h) ?? 0) + 1);
            }
        const last = new Map<string, string>();
        for (const r of shown) last.set(siteKey(r), r.url);
        for (const [h, n] of total)
            if (n > 2 && !expanded.has(h))
                moreAfter.set(last.get(h)!, { key: h, host: h.slice(h.indexOf("|") + 1), n: n - 2 });
    }
    // A declaration, not a const: the map app on a bare /maps uses it before this line is reached.
    function open(r: Result) {
        if (settings.markVisited) {
            addVisited(r.url);
            setVisited((v) => new Set(v).add(r.url));
        }
    }
    const blockedOnes = view.results.filter(isBlocked),
        hidden = blockedOnes.length;
    const filtered = agreedOn && !shown.length ? view.results.length - hidden : 0; // what "at least 2 engines" took out
    keys.current = {
        shown,
        toggle: (k, h) => toggleList(k, h),
        open,
        href,
        tab: (i) => {
            const c = allTabs[i]?.id as Category | undefined;
            if (!c) return;
            setCat(c);
            if (query.trim()) run(query, 1, c);
        },
        scope,
        verbatim: toggleVerbatim,
    };
    // One-off site scope: re-run this query inside one site or without it. Lists stay untouched.
    function scope(host: string, only: boolean) {
        if (!active) return;
        const h = host.replace(/^www\./, "");
        const nq = `${active.q.replace(/\s-?site:\S+/g, "")} ${only ? "" : "-"}site:${h}`.trim();
        setQuery(nq);
        run(nq, 1, active.tab);
    }
    function toggleVerbatim() {
        const v = !verbRef.current;
        verbRef.current = v;
        setVerbatim(v);
        if (active) run(active.q, 1, active.tab);
    }
    function toggleList(key: SiteList, host: string) {
        const h = host.replace(/^www\./, "");
        // A site can be on the list through its parent domain; taking it off removes that entry.
        const adding = !hostMatches(h, settings[key]);
        if (isLocked(key)) return;
        // Only this one mutation is undone, so later edits survive an undo.
        updateSettings((prev) => {
            const patch: Partial<Settings> = {
                [key]: adding ? [...prev[key], h] : prev[key].filter((x) => !hostMatches(h, [x])),
            };
            // boost and lower are mutually exclusive
            const other = key === "boosted" ? "lowered" : key === "lowered" ? "boosted" : null;
            if (adding && other) patch[other] = prev[other].filter((x) => x !== h);
            return patch;
        });
        if (adding) {
            clearTimeout(toastTimer.current);
            setToast({ key, host: h });
            toastTimer.current = setTimeout(() => setToast(null), 6000);
        }
    }
    function undo() {
        if (!toast) return;
        const { key, host } = toast;
        updateSettings((prev) => ({ [key]: prev[key].filter((x) => x !== host) }));
        setToast(null);
    }
    const wiki = pickWiki(
        shown.filter((r) => !isBlocked(r)),
        active?.q ?? "",
        uiLang(),
    );
    // Wikipedia's own summary steps in only once it is clear that no engine brought a panel.
    // The written answer covers what the Wikipedia card says, so that card gives way to it.
    const aiAuto =
        settings.ai?.on &&
        settings.ai.auto !== false &&
        (!!(settings.ai.endpoint && settings.ai.model) || aiOp) &&
        active?.page === 1 &&
        active.cat === "web";
    // Pictures and news use the full width. In news the sources of the written answer sit beside it, inside the
    // column, so the page keeps its shape when they arrive.
    // Maps: places beside a map that fills the rest of the screen, as in a map app.
    // The maps tab opens as a map app over the whole window, its own search box inside; leaving full screen
    // shows the places beside the map on the results page.
    // The map covers the whole window. The same tree as the bare /maps above, so that the box being typed into, and
    // the sheet's height, survive the first results.
    const broad = active?.cat === "images" || active?.cat === "news";
    // News settles for a moment, so the lead story does not change in front of the reader.
    const wide = cn(
        "lg:col-start-2",
        broad && "lg:col-span-2",
        active?.cat === "images" && by("lg:col-span-3 lg:col-start-1", ""),
    );
    const newsWait = active?.cat === "news" && !view.done && shown.length < 15;
    const aside =
        settings.infoPanel &&
        active?.cat === "web" &&
        (!!view.panel || (view.done && !!wiki && (aiAuto || view.answer?.type !== "wiki")));
    const searchFor = (q: string) => {
        setQuery(q);
        run(q, 1, "web");
    };

    return (
        <Frame settings={settings} site={siteRows}>
            <div className="min-h-svh">
                {/* Phones: logo and settings on one row, the search box full width under them, then the tabs.
          lg: logo | box | actions on one row. No backdrop filter while the box is full screen:
          a filtered ancestor would become the containing block of the fixed sheet. */}
                <header
                    className={cn(
                        "sticky top-0 pt-[env(safe-area-inset-top)]",
                        full ? "z-[70]" : "z-10",
                        by(
                            cn(
                                "border-b border-foreground/[0.06] bg-background/85 dark:border-white/[0.06]",
                                !full && "backdrop-blur-xl backdrop-saturate-150",
                            ),
                            "bg-background",
                        ),
                    )}
                >
                    <div>
                        <div
                            className={by(
                                cn(
                                    shell,
                                    "grid-cols-[minmax(0,1fr)_auto] items-center gap-y-3 pb-1 pt-3 sm:pt-4 lg:gap-y-0 lg:pb-2 lg:pt-5",
                                ),
                                cn(
                                    shell,
                                    "grid-cols-[minmax(0,1fr)_auto] items-center gap-y-3 py-3 lg:h-[76px] lg:gap-y-0 lg:py-0",
                                ),
                            )}
                        >
                            <a
                                href="/"
                                className="col-start-1 row-start-1 shrink-0 justify-self-start text-[22px] leading-none"
                                aria-label={T("Ana sayfa")}
                            >
                                <Wordmark />
                            </a>
                            <div className="col-start-2 row-start-1 flex items-center gap-1.5 justify-self-end lg:col-start-3">
                                <Apps
                                    q={active?.q ?? query}
                                    settings={settings}
                                    current="web"
                                    onAi={toAi}
                                    keep={keep}
                                />
                                <SettingsLink onOpen={keep} />
                            </div>
                            <div className="col-span-2 row-start-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1">
                                <SearchBox
                                    variant="bar"
                                    value={query}
                                    onValue={setQuery}
                                    current={active?.q}
                                    settings={settings}
                                    updateSettings={updateSettings}
                                    handle={box}
                                    onSearch={(q) => run(q, 1, cat)}
                                    onFull={setFull}
                                    ready={settingsReady}
                                />
                            </div>
                        </div>
                        {look === "classic" ? (
                            <div className={shell}>
                                <div className="-mb-px min-w-0 lg:col-span-2 lg:col-start-2">
                                    <LineTabs {...catTabs}>{filterBtn}</LineTabs>
                                </div>
                            </div>
                        ) : (
                            <div className="px-4 pb-2 sm:px-6 lg:hidden">
                                <RowTabs {...catTabs} />
                            </div>
                        )}
                    </div>
                </header>
                <AnimatePresence>
                    {helpOpen && (
                        <ShortcutHelp keys={settings.shortcuts} onClose={() => setHelpOpen(false)} />
                    )}
                </AnimatePresence>
                <AdvancedSearch
                    open={advOpen}
                    onClose={() => setAdvOpen(false)}
                    initial={active?.q ?? query}
                    onSearch={(q) => {
                        setQuery(q);
                        run(q, 1, cat);
                    }}
                />

                {/* The last row takes what the rail is taller by, so a short page does not push its parts apart. */}
                <main className={cn(body, "pb-24 lg:grid-rows-[auto_1fr]")}>
                    {look === "kit" && (
                        <div className="hidden lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:block">
                            <RailTabs {...catTabs} />
                        </div>
                    )}
                    <div className={cn("min-w-0 lg:row-start-1", wide)}>
                        <AnimatePresence initial={false}>
                            {(toolsOpen || activeFilters > 0) && (
                                <motion.div
                                    key="tools"
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: "auto", opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.22, ease: EASE }}
                                    className="overflow-hidden"
                                >
                                    <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 pt-4 text-[13px] text-muted-foreground [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
                                        {(settings.lenses?.length ?? 0) > 0 && (
                                            <Dropdown
                                                label={T("Lens")}
                                                value={lensId}
                                                active={!!lensId}
                                                icon={<Focus className="size-3.5" />}
                                                className={chip}
                                                onChange={(v) => {
                                                    setLensId(v);
                                                    lensRef.current = v;
                                                    if (active) run(active.q, 1, active.tab);
                                                }}
                                                options={[
                                                    { value: "", label: T("Lens yok") },
                                                    ...settings.lenses.map((l) => ({
                                                        value: l.id,
                                                        label: l.name,
                                                    })),
                                                ]}
                                            />
                                        )}
                                        {!isLocked("lang") && (
                                            <Dropdown
                                                label={T("Sonuç dili")}
                                                value={qlang}
                                                active={!!qlang}
                                                icon={<Languages className="size-3.5" />}
                                                className={chip}
                                                onChange={(v) => {
                                                    setQlang(v);
                                                    langRef.current = v || settings.lang;
                                                    if (active) run(active.q, 1, active.tab);
                                                }}
                                                options={[
                                                    {
                                                        value: "",
                                                        label: `${T("Dil")}: ${LANGS.find(([v]) => v === settings.lang)?.[1] ?? settings.lang}`,
                                                    },
                                                    ...LANGS.filter(([v]) => v !== settings.lang).map(
                                                        ([value, label]) => ({ value, label }),
                                                    ),
                                                ]}
                                            />
                                        )}
                                        <Dropdown
                                            label={T("Tarih")}
                                            value={isRange(time) ? time : time}
                                            active={!!time}
                                            icon={<CalendarDays className="size-3.5" />}
                                            className={chip}
                                            onChange={(v) => {
                                                if (v === "custom") {
                                                    setRangeOpen(true);
                                                    return;
                                                }
                                                setRangeOpen(false);
                                                setTime(v);
                                                if (active) run(active.q, 1, active.tab, false, v);
                                            }}
                                            options={[
                                                { value: "", label: T("Herhangi bir zaman") },
                                                { value: "d", label: T("Son 24 saat") },
                                                { value: "w", label: T("Son 1 hafta") },
                                                { value: "m", label: T("Son 1 ay") },
                                                { value: "y", label: T("Son 1 yıl") },
                                                ...(isRange(time)
                                                    ? [{ value: time, label: time.replace("..", " – ") }]
                                                    : []),
                                                { value: "custom", label: T("Özel aralık…") },
                                            ]}
                                        />
                                        {rangeOpen && (
                                            <form
                                                className="flex shrink-0 items-center gap-1.5"
                                                onSubmit={(e) => {
                                                    e.preventDefault();
                                                    const f = new FormData(e.currentTarget);
                                                    let a = String(f.get("a") || ""),
                                                        b = String(f.get("b") || "");
                                                    if (!a && !b) return;
                                                    a ||= "1990-01-01";
                                                    b ||= new Date().toISOString().slice(0, 10);
                                                    if (a > b) [a, b] = [b, a];
                                                    const v = `${a}..${b}`;
                                                    setTime(v);
                                                    setRangeOpen(false);
                                                    if (active) run(active.q, 1, active.tab, false, v);
                                                }}
                                            >
                                                <input
                                                    type="date"
                                                    name="a"
                                                    aria-label={T("Başlangıç tarihi")}
                                                    max={new Date().toISOString().slice(0, 10)}
                                                    className={cn(FIELD, "h-9 px-3 text-[13px]")}
                                                />
                                                <span aria-hidden>–</span>
                                                <input
                                                    type="date"
                                                    name="b"
                                                    aria-label={T("Bitiş tarihi")}
                                                    max={new Date().toISOString().slice(0, 10)}
                                                    className={cn(FIELD, "h-9 px-3 text-[13px]")}
                                                />
                                                <button className="h-9 rounded-full bg-primary px-3.5 text-[13px] text-primary-foreground hover:bg-primary/90">
                                                    {T("Uygula")}
                                                </button>
                                            </form>
                                        )}
                                        <button
                                            onClick={() => setAdvOpen(true)}
                                            data-pill
                                            className={cn(chip, "flex items-center gap-1.5")}
                                        >
                                            <SlidersHorizontal className="size-3.5" />
                                            {T("Gelişmiş arama")}
                                        </button>
                                        {active && active.cat !== "images" && (
                                            <button
                                                onClick={toggleVerbatim}
                                                aria-pressed={verbatim}
                                                data-pill
                                                title={T(
                                                    "Kelimeleri olduğu gibi arar, düzeltme ve eş anlamlı genişletme yapılmaz",
                                                )}
                                                className={cn(
                                                    chip,
                                                    "flex items-center gap-1.5",
                                                    verbatim &&
                                                        "bg-brand/15 ring-1 ring-inset ring-brand/40 hover:bg-brand/20 dark:bg-brand/15 dark:hover:bg-brand/20",
                                                )}
                                            >
                                                <Quote className="size-3.5" />
                                                {T("Birebir")}
                                            </button>
                                        )}
                                        {active?.cat === "images" ? (
                                            <>
                                                <Dropdown
                                                    label={T("Boyut")}
                                                    value={imgF.size ?? ""}
                                                    active={!!imgF.size}
                                                    icon={<Maximize2 className="size-3.5" />}
                                                    className={chip}
                                                    onChange={(v) =>
                                                        setImg({
                                                            size: (v || undefined) as ImgFilter["size"],
                                                        })
                                                    }
                                                    options={[
                                                        { value: "", label: T("Her boyut") },
                                                        { value: "l", label: T("Büyük") },
                                                        { value: "m", label: T("Orta boy") },
                                                        { value: "s", label: T("Küçük") },
                                                    ]}
                                                />
                                                <Dropdown
                                                    label={T("Renk")}
                                                    value={imgF.color ?? ""}
                                                    active={!!imgF.color}
                                                    icon={<Palette className="size-3.5" />}
                                                    className={chip}
                                                    onChange={(v) => setImg({ color: v || undefined })}
                                                    options={[
                                                        { value: "", label: T("Her renk") },
                                                        { value: "mono", label: T("Siyah beyaz") },
                                                        ...IMG_COLORS.map(([value, label]) => ({
                                                            value,
                                                            label: T(label),
                                                        })),
                                                    ]}
                                                />
                                                <Dropdown
                                                    label={T("Tür")}
                                                    value={imgF.type ?? ""}
                                                    active={!!imgF.type}
                                                    icon={<Shapes className="size-3.5" />}
                                                    className={chip}
                                                    onChange={(v) =>
                                                        setImg({
                                                            type: (v || undefined) as ImgFilter["type"],
                                                        })
                                                    }
                                                    options={[
                                                        { value: "", label: T("Her tür") },
                                                        { value: "photo", label: T("Fotoğraf") },
                                                        { value: "clipart", label: T("Çizim") },
                                                        { value: "line", label: T("Karakalem") },
                                                        { value: "gif", label: "GIF" },
                                                        { value: "transparent", label: T("Saydam") },
                                                    ]}
                                                />
                                            </>
                                        ) : (
                                            active && (
                                                <button
                                                    onClick={() => setAgreed((v) => !v)}
                                                    aria-pressed={agreed}
                                                    data-pill
                                                    title={T(
                                                        "Yalnızca en az iki motorun bulduğu sonuçları göster",
                                                    )}
                                                    className={cn(
                                                        chip,
                                                        "flex items-center gap-1.5",
                                                        agreed &&
                                                            "bg-brand/15 ring-1 ring-inset ring-brand/40 hover:bg-brand/20 dark:bg-brand/15 dark:hover:bg-brand/20",
                                                    )}
                                                >
                                                    <CheckCheck className="size-3.5" />
                                                    {T("En az 2 motor")}
                                                </button>
                                            )
                                        )}
                                        {(verbatim ||
                                            lensId ||
                                            qlang ||
                                            time ||
                                            agreed ||
                                            Object.keys(imgF).length > 0) && (
                                            <button
                                                onClick={() => {
                                                    setVerbatim(false);
                                                    verbRef.current = false;
                                                    setLensId("");
                                                    lensRef.current = "";
                                                    setQlang("");
                                                    setTime("");
                                                    setAgreed(false);
                                                    setImgF({});
                                                    imgRef.current = {};
                                                    langRef.current = settings.lang;
                                                    if (active) run(active.q, 1, active.tab, false, "");
                                                }}
                                                className="ml-1 shrink-0 whitespace-nowrap px-1 text-brand-text hover:underline pointer-coarse:py-2"
                                            >
                                                {T("Sıfırla")}
                                            </button>
                                        )}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                        <div
                            className={cn(
                                "flex min-w-0 items-center gap-1 text-muted-foreground",
                                by("pb-1 pt-4 text-[13px]", "min-h-9 pb-3 pt-3 text-[13.5px]"),
                            )}
                        >
                            {!view.done && <Ring value={progress} />}
                            <span className="min-w-0 tabular-nums">
                                {view.done ? (
                                    <>
                                        <>
                                            {T("{n} sonuç", { n: shown.length })} ·{" "}
                                            {T("{s} sn", {
                                                s: num(view.ms! / 1000, {
                                                    minimumFractionDigits: 2,
                                                    maximumFractionDigits: 2,
                                                }),
                                            })}
                                            {view.cached && ` · ${T("önbellek")}`}
                                            {hidden > 0 && " · "}
                                        </>
                                        {hidden > 0 && (
                                            <>
                                                {T("engellediğin sitelerden {n} sonuç gizlendi", {
                                                    n: hidden,
                                                })}{" "}
                                                <button
                                                    type="button"
                                                    aria-expanded={reveal}
                                                    className="text-link hover:underline"
                                                    onClick={() => setReveal((v) => !v)}
                                                >
                                                    {reveal ? T("Kapat") : T("Listele")}
                                                </button>
                                            </>
                                        )}
                                    </>
                                ) : (
                                    T("Aranıyor…")
                                )}
                            </span>
                            {settings.enginePanel && entries.length > 0 && (
                                <EngineSummary entries={entries} open={engOpen} setOpen={setEngOpen} />
                            )}
                            {look !== "classic" && filterBtn}
                        </div>
                    </div>

                    <section
                        className={cn(
                            "order-2 flex min-w-0 flex-col lg:order-none lg:row-start-2",
                            wide,
                            active?.cat === "news" && by("max-w-[1040px]", "max-w-[1040px]"),
                        )}
                    >
                        {view.bang && (
                            <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
                                {TN("{bang} yalnızca {label} aranıyor", {
                                    bang: (
                                        <Badge variant="outline" className="font-mono">
                                            !{view.bang.name}
                                        </Badge>
                                    ),
                                    label: T(view.bang.label),
                                })}
                            </div>
                        )}
                        {view.correction && active && !verbatim && (
                            <p className="mb-2 text-[15px] text-muted-foreground">
                                {TN("Bunu mu demek istediniz: {fix}", {
                                    fix: (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setQuery(view.correction!);
                                                run(view.correction!, 1, active.tab);
                                            }}
                                            className="font-medium text-link underline-offset-[3px] hover:underline"
                                        >
                                            {view.correction}
                                        </button>
                                    ),
                                })}
                            </p>
                        )}
                        {view.done && reveal && hidden > 0 && (
                            <BlockedBox
                                items={blockedOnes}
                                href={href}
                                newTab={settings.newTab}
                                onClose={() => setReveal(false)}
                                by={(r) => settings.blocked.find((d) => hostMatches(r.host, [d]))}
                                onUnblock={(d) =>
                                    updateSettings((p) => ({ blocked: p.blocked.filter((x) => x !== d) }))
                                }
                            />
                        )}
                        {view.answer && !(aiAuto && view.answer.type === "wiki") && (
                            <AnswerCard a={view.answer} href={href} newTab={settings.newTab} />
                        )}
                        {/* The answer does not wait for the slowest engines: a handful of them is enough to start on. */}
                        <div
                            className={
                                active?.cat === "news"
                                    ? "has-[section]:mb-7 has-[section]:border-b has-[section]:border-border/70 has-[section]:pb-5 [&>section]:mb-0 [&>section]:border-b-0 [&>section:first-child]:pb-0"
                                    : "contents"
                            }
                        >
                            {(view.done || (finished >= 6 && shown.length >= 10)) &&
                                active &&
                                active.page === 1 &&
                                ["web", "news", "science", "code"].includes(active.cat) && (
                                    <AiSummary
                                        q={active.q}
                                        results={shown}
                                        ai={settings.ai ?? { on: false, endpoint: "", model: "", key: "" }}
                                        operator={aiOp}
                                        onChat={(st) =>
                                            goAi(active.q, settings, [
                                                { q: active.q, st, lang: langRef.current },
                                            ])
                                        }
                                        href={href}
                                        newTab={settings.newTab}
                                        site={siteName}
                                        search={{
                                            lang: langRef.current,
                                            exclude: settings.disabled,
                                            tor: settings.torOnly,
                                            safe: settings.safe,
                                            block: settings.blocked,
                                        }}
                                    />
                                )}
                        </div>
                        {view.notice === "busy" && !shown.length ? (
                            <Empty
                                title={T("Sunucu şu an çok yoğun")}
                                text={T(
                                    "Aynı anda çok fazla arama yapılıyor. Birkaç saniye sonra yeniden dene.",
                                )}
                                action={T("Yeniden dene")}
                                onAction={() => active && run(active.q, active.page, active.tab)}
                            />
                        ) : view.notice === "tor-unavailable" ? (
                            <Empty
                                title={T("Tor kullanılamıyor")}
                                text={T(
                                    "Ayarlarda “Tüm motorlar Tor üzerinden” açık, ama bu sunucuda Tor çalışmıyor. Gizliliğin için hiçbir motora doğrudan istek gönderilmedi.",
                                )}
                            />
                        ) : view.error ? (
                            <Empty
                                title={T("Bağlantı hatası")}
                                text={T("Sunucuya ulaşılamadı.")}
                                action={T("Yeniden dene")}
                                onAction={() => active && run(active.q, active.page, active.tab)}
                            />
                        ) : !shown.length || newsWait ? (
                            view.done ? (
                                filtered > 0 ? (
                                    <Empty
                                        title={T("En az iki motorun bulduğu sonuç yok")}
                                        text={T("“En az 2 motor” filtresi {n} sonucu gizledi.", {
                                            n: filtered,
                                        })}
                                        action={T("Filtreyi kaldır")}
                                        onAction={() => setAgreed(false)}
                                    />
                                ) : hidden ? (
                                    <Empty
                                        title={T("Tüm sonuçlar engelli sitelerden")}
                                        text={T(
                                            "{n} sonuç engel listen yüzünden gizlendi. Yukarıdaki “Listele” ile görebilirsin.",
                                            { n: hidden },
                                        )}
                                    />
                                ) : (
                                    <Empty
                                        title={T("Sonuç bulunamadı")}
                                        text={T("Farklı kelimeler ya da başka bir sekme dene.")}
                                    />
                                )
                            ) : active?.cat === "images" ? (
                                <ImageSkeleton />
                            ) : active?.cat === "news" ? (
                                <NewsSkeleton />
                            ) : (
                                <Skeletons />
                            )
                        ) : (
                            <>
                                {social && <PlatformBar results={shown} value={plat} onChange={setPlat} />}
                                {topClips.length > 0 && (
                                    <div className="pb-8">
                                        <ClipStrip
                                            title={T("Videolar")}
                                            items={topClips}
                                            href={href}
                                            newTab={settings.newTab}
                                            onOpen={open}
                                        />
                                    </div>
                                )}
                                {active?.cat === "images" ? (
                                    <ImageGrid
                                        key={active.q}
                                        results={shown}
                                        newTab={settings.newTab}
                                        href={href}
                                        onOpen={open}
                                    />
                                ) : active?.cat === "news" ? (
                                    <NewsPage
                                        key={active.q}
                                        items={shown}
                                        href={href}
                                        newTab={settings.newTab}
                                        selected={selUrl}
                                        onOpen={open}
                                        onMenu={(r, from) => openMenu(from, r.url, r.title)}
                                    />
                                ) : (
                                    [...new Set(listed.map(pageOf))].map((page) => (
                                        <Fragment key={page}>
                                            {page > 1 && (
                                                <div
                                                    role="separator"
                                                    aria-label={T("Sayfa {n}", { n: page })}
                                                    className="flex items-center gap-4 pb-5 pt-9"
                                                >
                                                    <span className="font-display text-[22px] font-semibold leading-none tabular-nums">
                                                        {page}
                                                    </span>
                                                    <span className="h-px flex-1 bg-foreground/15" />
                                                </div>
                                            )}
                                            <div
                                                className={by(
                                                    cn(
                                                        "flex flex-col pt-2",
                                                        settings.density === "compact" ? "gap-3.5" : "gap-5",
                                                    ),
                                                    cn(PIECES, "[&>section]:p-4 sm:[&>section]:p-6"),
                                                )}
                                            >
                                                {listed.map(
                                                    (r, i) =>
                                                        pageOf(r) === page && (
                                                            <Fragment key={r.url}>
                                                                {i ===
                                                                    Math.min(
                                                                        3,
                                                                        listed.filter((x) => pageOf(x) === 1)
                                                                            .length - 1,
                                                                    ) &&
                                                                    discSet.size > 0 && (
                                                                        <Discussions
                                                                            items={disc}
                                                                            href={href}
                                                                            newTab={settings.newTab}
                                                                            q={active?.q}
                                                                        />
                                                                    )}
                                                                <ResultItem
                                                                    r={r}
                                                                    i={i}
                                                                    q={active?.q}
                                                                    embed={
                                                                        settings.media && r.thumb
                                                                            ? embedUrl(r.url)
                                                                            : null
                                                                    }
                                                                    favicons={settings.favicons}
                                                                    sitelinks={settings.sitelinks}
                                                                    pendingSitelinks={
                                                                        !view.done &&
                                                                        i ===
                                                                            shown.findIndex(
                                                                                (x) =>
                                                                                    x.host.replace(
                                                                                        /^www\./,
                                                                                        "",
                                                                                    ) === view.pendingSite,
                                                                            )
                                                                    }
                                                                    compact={settings.density === "compact"}
                                                                    selected={r.url === selUrl}
                                                                    newTab={settings.newTab}
                                                                    href={href(r.url)}
                                                                    hrefOf={href}
                                                                    visited={
                                                                        settings.markVisited &&
                                                                        visited.has(r.url)
                                                                    }
                                                                    onOpen={() => open(r)}
                                                                    boosted={hostMatches(
                                                                        r.host,
                                                                        settings.boosted,
                                                                    )}
                                                                    blocked={isBlocked(r)}
                                                                    onMoreFromSite={(h) => {
                                                                        const nq = "site:" + h;
                                                                        setQuery(nq);
                                                                        run(nq, 1, active!.cat);
                                                                    }}
                                                                    paywall={
                                                                        settings.paywall &&
                                                                        isPaywalled(r.host)
                                                                    }
                                                                />
                                                                {i === Math.min(1, firstPage - 1) &&
                                                                    news.length > 0 && (
                                                                        <NewsStrip
                                                                            items={news}
                                                                            href={href}
                                                                            newTab={settings.newTab}
                                                                            onOpen={open}
                                                                            onAll={() => {
                                                                                setCat("news");
                                                                                run(active!.q, 1, "news");
                                                                            }}
                                                                        />
                                                                    )}
                                                                {i === Math.min(5, firstPage - 1) &&
                                                                    clips.length > 0 && (
                                                                        <ClipStrip
                                                                            title={T("Sosyal akış")}
                                                                            items={clips}
                                                                            href={href}
                                                                            newTab={settings.newTab}
                                                                            onOpen={open}
                                                                            onAll={() => {
                                                                                setCat("social");
                                                                                run(active!.q, 1, "social");
                                                                            }}
                                                                        />
                                                                    )}
                                                                {moreAfter.has(r.url) && (
                                                                    <button
                                                                        className={cn(
                                                                            "flex items-center gap-1 text-left text-[14px] text-link hover:underline",
                                                                            by(
                                                                                "-mt-3 min-h-8 w-fit",
                                                                                "min-h-11 w-full px-4 sm:px-6",
                                                                            ),
                                                                        )}
                                                                        onClick={() =>
                                                                            setExpanded((s) =>
                                                                                new Set(s).add(
                                                                                    moreAfter.get(r.url)!.key,
                                                                                ),
                                                                            )
                                                                        }
                                                                    >
                                                                        {T(
                                                                            "{host} sitesinden {n} sonuç daha",
                                                                            {
                                                                                host: moreAfter.get(r.url)!
                                                                                    .host,
                                                                                n: moreAfter.get(r.url)!.n,
                                                                            },
                                                                        )}{" "}
                                                                        <ChevronDown className="size-3.5" />
                                                                    </button>
                                                                )}
                                                            </Fragment>
                                                        ),
                                                )}
                                            </div>
                                        </Fragment>
                                    ))
                                )}
                                {view.broke && active && (
                                    <div
                                        role="alert"
                                        className="mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-muted-foreground"
                                    >
                                        {T("Bağlantı koptu, gelen sonuçlar duruyor.")}
                                        <button
                                            onClick={() =>
                                                run(active.q, active.page, active.tab, !!view.more)
                                            }
                                            className={ACTION}
                                        >
                                            {T("Yeniden dene")}
                                        </button>
                                    </div>
                                )}
                                {active &&
                                    !view.broke &&
                                    active.page < 10 &&
                                    (view.done || view.loadingMore) &&
                                    view.added !== 0 && (
                                        <button
                                            disabled={view.loadingMore}
                                            onClick={() => run(active.q, active.page + 1, active.tab, true)}
                                            className={cn(
                                                "flex w-full items-center justify-center gap-2 rounded-(--ctl-r) text-sm disabled:opacity-60",
                                                ROUND,
                                                by(
                                                    "mx-auto mt-8 h-11 max-w-xs text-foreground/80 hover:text-foreground",
                                                    "mt-4 h-12 font-medium",
                                                ),
                                            )}
                                        >
                                            {view.loadingMore ? (
                                                T("Yükleniyor…")
                                            ) : (
                                                <>
                                                    {T("Daha fazla sonuç")} <ChevronDown className="size-4" />
                                                </>
                                            )}
                                        </button>
                                    )}
                                {settings.related && related.length > 0 && (
                                    <nav
                                        aria-label={T("İlgili aramalar")}
                                        className={cn("mt-12", aside && "lg:hidden")}
                                    >
                                        <h2 className="mb-3 text-[15px] font-medium">
                                            {T("İlgili aramalar")}
                                        </h2>
                                        <ul className="flex flex-wrap gap-2">
                                            {related.map((x) => (
                                                <li key={x.q} className="max-w-full">
                                                    <RelatedRow
                                                        s={x}
                                                        onClick={() => {
                                                            setQuery(x.q);
                                                            run(x.q, 1, active!.cat);
                                                        }}
                                                    />
                                                </li>
                                            ))}
                                        </ul>
                                    </nav>
                                )}
                            </>
                        )}
                    </section>

                    {/* Beside the results; under lg a folded card above them. */}
                    {aside && (
                        <aside
                            className={cn(
                                "order-1 min-w-0 pb-4 pt-1 lg:order-none lg:pb-0",
                                "lg:row-start-2 lg:max-w-[420px] lg:self-start",
                                by("pb-5 pt-2 lg:col-start-3 lg:pt-1 2xl:ml-4", "lg:col-start-3 lg:pt-0"),
                            )}
                        >
                            {view.panel ? (
                                <SidePanel
                                    key={view.panel.title}
                                    p={view.panel}
                                    wiki={
                                        wiki && (wikis[wiki.url] || view.closed || view.error)
                                            ? wiki.url
                                            : undefined
                                    }
                                    ready={wiki ? wikis[wiki.url] : undefined}
                                    related={settings.related ? related : []}
                                    href={href}
                                    newTab={settings.newTab}
                                    onSearch={searchFor}
                                />
                            ) : (
                                <WikiPanel
                                    key={wiki!.url}
                                    url={wiki!.url}
                                    ready={wikis[wiki!.url]}
                                    pending={!(wikis[wiki!.url] || view.closed || view.error)}
                                    fallback={{
                                        title: wiki!.title.replace(/ - (Wikipedia|Vikipedi)$/, ""),
                                        extract: wiki!.content,
                                    }}
                                    related={settings.related ? related : []}
                                    href={href}
                                    newTab={settings.newTab}
                                    onSearch={searchFor}
                                />
                            )}
                        </aside>
                    )}
                </main>
                <Copyright className="px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-10 text-center" />
                {settings.devLog && <SearchLog lines={log} onClear={() => setLog([])} />}
                {/* j / k move a visual highlight, not focus: read the highlighted title out for screen readers. */}
                <div aria-live="polite" className="sr-only">
                    {selUrl ? (view.results.find((r) => r.url === selUrl)?.title ?? "") : ""}
                </div>
                <div
                    aria-live="polite"
                    className="pointer-events-none fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-20 flex justify-center px-4"
                >
                    <AnimatePresence>
                        {toast && (
                            <motion.div
                                key={toast.key + toast.host}
                                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: 10, scale: 0.97 }}
                                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                                className="pointer-events-auto flex items-center gap-3 rounded-full border bg-popover py-1.5 pl-5 pr-1.5 text-sm shadow-xl shadow-black/10"
                            >
                                <span>
                                    {TN(
                                        toast.key === "blocked"
                                            ? TX("{host} engellendi")
                                            : toast.key === "boosted"
                                              ? TX("{host} öne çıkarıldı")
                                              : TX("{host} aşağı çekildi"),
                                        { host: <b>{toast.host}</b> },
                                    )}
                                </span>
                                <Button variant="ghost" size="sm" className="rounded-full" onClick={undo}>
                                    <Undo2 /> {T("Geri al")}
                                </Button>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
        </Frame>
    );
}

/** "11/35 motor" next to the result count; the per-engine list opens on demand instead of filling a column. */
/** Search progress: a small ring before "Aranıyor…" that fills as engines answer. Replaces the bar under the header. */
function Ring({ value }: { value: number }) {
    const C = 2 * Math.PI * 6;
    return (
        <svg viewBox="0 0 16 16" aria-hidden className="mr-0.5 size-3.5 shrink-0 -rotate-90">
            <circle cx="8" cy="8" r="6" fill="none" strokeWidth="2" className="stroke-foreground/[0.1]" />
            <circle
                cx="8"
                cy="8"
                r="6"
                fill="none"
                strokeWidth="2"
                strokeLinecap="round"
                className="stroke-brand transition-[stroke-dashoffset] duration-300 ease-(--ease-out-soft)"
                strokeDasharray={C}
                strokeDashoffset={C * (1 - value / 100)}
            />
        </svg>
    );
}

function EngineSummary({
    entries,
    open,
    setOpen,
}: {
    entries: [string, EngineStatus][];
    open: boolean;
    setOpen: (f: (v: boolean) => boolean) => void;
}) {
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) return;
        const away = (e: Event) => {
            if (!box.current?.contains(e.target as Node)) setOpen(() => false);
        };
        const key = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(() => false);
        };
        document.addEventListener("pointerdown", away, true);
        document.addEventListener("keydown", key);
        return () => {
            document.removeEventListener("pointerdown", away, true);
            document.removeEventListener("keydown", key);
        };
    }, [open]);
    const ok = entries.filter(([, v]) => v.status === "ok").length;
    const sorted = [...entries].sort((x, y) => (y[1].count ?? 0) - (x[1].count ?? 0));
    return (
        <div ref={box} className="relative shrink-0">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-haspopup="dialog"
                className={cn(
                    "flex h-8 items-center gap-1.5 rounded-full px-2.5 transition-colors hover:bg-muted hover:text-foreground pointer-coarse:h-9 dark:hover:bg-white/[0.06]",
                    open && "bg-muted text-foreground dark:bg-white/[0.08]",
                )}
            >
                <i className="size-1.5 rounded-full bg-brand" />
                {T("{a}/{b} motor", { a: ok, b: entries.length })}
                <ChevronDown
                    className={cn("size-3.5 opacity-60 transition-transform", open && "rotate-180")}
                />
            </button>
            <AnimatePresence>
                {open && (
                    <motion.div
                        role="dialog"
                        aria-label={T("Motorlar")}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -2, transition: { duration: 0.1 } }}
                        transition={{ duration: 0.16, ease: EASE }}
                        className={
                            "absolute left-0 top-full z-30 mt-2 w-[min(320px,calc(100vw-2rem))] p-2 text-popover-foreground " +
                            KIT_POP
                        }
                    >
                        <p className="flex items-center justify-between px-2.5 pb-2 pt-1.5 text-xs text-muted-foreground">
                            <span>{T("Motorlar")}</span>
                            <span>{T("{a}/{b} yanıt verdi", { a: ok, b: entries.length })}</span>
                        </p>
                        <ScrollArea className="max-h-[min(60vh,420px)]">
                            <ul className="text-[13px]">
                                {sorted.map(([k, v]) => (
                                    <li
                                        key={k}
                                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5"
                                    >
                                        <i
                                            className={cn(
                                                "size-1.5 shrink-0 rounded-full",
                                                dotClass(v.status),
                                            )}
                                        />
                                        <span className="min-w-0 flex-1 truncate">
                                            {ENGINE_NAMES[k] ?? k}
                                        </span>
                                        <span className="w-6 text-right tabular-nums text-muted-foreground">
                                            {v.count || ""}
                                        </span>
                                        <span className="w-16 text-right font-mono text-[11px] tabular-nums text-muted-foreground/70">
                                            {v.ms
                                                ? `${v.ms}ms`
                                                : v.status === "suspended"
                                                  ? T("beklemede")
                                                  : "…"}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </ScrollArea>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

/** Cleans engine sitelinks: no repeats of the main title, no URL-ish junk text, one entry per page. */
function tidyLinks(r: Result) {
    const norm = (t: string) => t.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
    const fromPath = (u: string) => {
        try {
            const seg = decodeURIComponent(new URL(u).pathname).split("/").filter(Boolean).pop() || "";
            const w = seg
                .replace(/\.[a-z0-9]{2,5}$/i, "")
                .replace(/[-_+]+/g, " ")
                .trim();
            return w.length > 1 && !/^\d+$/.test(w) ? w[0].toLocaleUpperCase("tr") + w.slice(1) : "";
        } catch {
            return "";
        }
    };
    const junk = (c: string) => /https?:\/\/|[a-z0-9-]+\.(com|org|net|io)\S*[?=&]|\?\w+=/i.test(c);
    const main = norm(r.title),
        seenT = new Set([main]),
        seenU = new Set([r.url.replace(/[#?].*$/, "").replace(/\/$/, "")]),
        seenC = new Set<string>();
    const out: { url: string; title: string; content: string }[] = [];
    for (const l of r.sitelinks ?? []) {
        const u = l.url.replace(/#.*$/, "").replace(/\/$/, "");
        if (seenU.has(u)) continue;
        let title = l.title?.trim() || "";
        if (!title || seenT.has(norm(title))) title = fromPath(l.url);
        if (!title || seenT.has(norm(title))) continue;
        let content = (l.content || "").trim();
        if (content.toLocaleLowerCase("tr").startsWith(norm(title)))
            content = content.slice(title.length).replace(/^[\s:·\-–|]+/, "");
        if (
            junk(content) ||
            seenC.has(content) ||
            content.length < 16 ||
            /^(redirect|loading|untitled)/i.test(content)
        )
            content = "";
        seenU.add(u);
        seenT.add(norm(title));
        if (content) seenC.add(content);
        out.push({ url: l.url, title, content });
        if (out.length === 6) break;
    }
    return out;
}

const FORUM =
    /(^|\.)(reddit\.com|news\.ycombinator\.com|stackoverflow\.com|stackexchange\.com|superuser\.com|serverfault\.com|askubuntu\.com|lemmy\.[a-z.]+|lobste\.rs|tildes\.net|discourse\.[a-z.]+|eksisozluk\.com|technopat\.net|donanimhaber\.com|r10\.net|quora\.com|forum\.[a-z0-9.-]+|community\.[a-z0-9.-]+|discuss\.[a-z0-9.-]+)$/i;
/** A thread on a forum, Q&A or discussion site (also any /forum/, /thread/, /t/ path). */
function isForum(u: string) {
    try {
        const x = new URL(u);
        return (
            FORUM.test(x.hostname) ||
            (/\/(forum|forums|thread|threads|topic|t|questions|comments)\//i.test(x.pathname) &&
                !/\/(tag|tags|category)\//i.test(x.pathname))
        );
    } catch {
        return false;
    }
}

/** A stack inside a piece of the page stack. */
const INNER =
    "flex flex-col gap-0.5 [&>*]:rounded-sm [&>*:first-child]:rounded-t-xl [&>*:last-child]:rounded-b-xl";

/** What the block list kept out of this search, why, and the way to take it back. */
function BlockedBox({
    items,
    href,
    newTab,
    by,
    onUnblock,
    onClose,
}: {
    items: Result[];
    href: (u: string) => string;
    newTab: boolean;
    by: (r: Result) => string | undefined;
    onUnblock: (domain: string) => void;
    onClose: () => void;
}) {
    return (
        <section
            aria-label={T("Engellediğin sitelerin sonuçları")}
            className={cn(SEG, "mb-4 rounded-3xl p-4 sm:p-5")}
        >
            <div className="flex items-start gap-3 pb-3">
                <div className="min-w-0 flex-1">
                    <h2 className="flex items-center gap-2 text-[15px] font-medium">
                        <Ban className="size-4 text-muted-foreground" />
                        {T("Engellediğin sitelerin sonuçları")}
                    </h2>
                    <p className="mt-1 text-[13.5px] text-muted-foreground">
                        {T("Bu siteler engel listende olduğu için sonuçlarda gösterilmiyor.")}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={T("Kapat")}
                    className="-mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.08] hover:text-foreground"
                >
                    <X className="size-4" />
                </button>
            </div>
            <ul className={INNER}>
                {items.map((r) => {
                    const d = by(r),
                        fixed = !!d && isLocked("blocked");
                    return (
                        <li key={r.url} className={cn(SEG, "flex items-center gap-3 px-4 py-2.5")}>
                            <a
                                href={href(r.url)}
                                target={newTab ? "_blank" : undefined}
                                rel="noopener noreferrer nofollow"
                                className="min-w-0 flex-1"
                            >
                                <span className="block truncate text-[15px] text-link">{r.title}</span>
                                <span className="block truncate text-[13px] text-muted-foreground">
                                    {r.host.replace(/^www\./, "")}
                                    {!d && ` · ${T("engel kuralına uyuyor")}`}
                                    {fixed && ` · ${T("Sunucu yöneticisi sabitledi")}`}
                                </span>
                            </a>
                            {d && !fixed && (
                                <button
                                    type="button"
                                    onClick={() => onUnblock(d)}
                                    className={cn(SEG, SEG_HOVER, "h-8 shrink-0 rounded-lg px-3 text-[13px]")}
                                >
                                    {T("Engeli kaldır")}
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

function Discussions({
    items,
    href,
    newTab,
    q,
}: {
    items: Result[];
    href: (u: string) => string;
    newTab: boolean;
    q?: string;
}) {
    const by = useBy();
    return (
        <section aria-label={T("Tartışmalar")}>
            <h2 className="flex items-center gap-2 pb-3 text-[15px] font-medium">
                <MessagesSquare className="size-4 text-muted-foreground" />
                {T("Tartışmalar ve forumlar")}
            </h2>
            {/* No bottom line in classic: the result row after it draws its own hairline. */}
            <ul className={cn("divide-y divide-border/70", by("", "-mb-3"))}>
                {items.map((r) => (
                    <li key={r.url}>
                        <a
                            href={href(r.url)}
                            target={newTab ? "_blank" : undefined}
                            rel="noopener noreferrer nofollow"
                            className="group block py-3"
                        >
                            <span className="block truncate text-[15px] text-link group-visited:text-link-visited group-hover:underline">
                                {r.title}
                            </span>
                            <span className="block truncate text-[13px] text-muted-foreground">
                                {r.host.replace(/^www\./, "")}
                                {r.content && (
                                    <>
                                        {" "}
                                        · <Hl text={r.content} q={q} />
                                    </>
                                )}
                            </span>
                        </a>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** Query words in a snippet, in medium weight (Turkish-aware, whole words and prefixes). */
function Hl({ text, q }: { text: string; q?: string }) {
    text = text.replace(/\*\*(?=\S)|(?<=\S)\*\*/g, "").replace(/\s*[ⓘ🔊]\s*/gu, " "); // some engines send markdown bold
    const words = (q ?? "")
        .toLocaleLowerCase("tr")
        .split(/[\s"'()\-:]+/)
        .filter((w) => w.length > 1 && !/^[!+@#]/.test(w));
    if (!words.length) return <>{text}</>;
    const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "giu");
    return (
        <>
            {text.split(re).map((p, k) =>
                k % 2 ? (
                    <b key={k} className="font-medium text-foreground">
                        {p}
                    </b>
                ) : (
                    p
                ),
            )}
        </>
    );
}

function ResultItem({
    r,
    i,
    q,
    paywall,
    embed,
    favicons,
    sitelinks,
    pendingSitelinks,
    compact,
    selected,
    newTab,
    href,
    visited,
    onOpen,
    onMoreFromSite,
    boosted,
    blocked,
    hrefOf,
}: {
    r: Result;
    i: number;
    q?: string;
    embed?: { src: string; host: string } | null;
    favicons: boolean;
    sitelinks: boolean;
    pendingSitelinks?: boolean;
    compact: boolean;
    selected: boolean;
    newTab: boolean;
    href: string;
    visited: boolean;
    onOpen: () => void;
    onMoreFromSite: (host: string) => void;
    boosted: boolean;
    blocked: boolean;
    paywall: boolean;
    hrefOf: (u: string) => string;
}) {
    const host = r.host.replace(/^www\./, "");
    const [playing, setPlaying] = useState(false); // inline player, created only after a click
    // A picture that does not load: a video keeps its frame (play mark, length), anything else drops it.
    const [thumbBad, setThumbBad] = useState(false);
    const video = isVideo(r),
        thumb = !!r.thumb && !(thumbBad && !video);
    const links = tidyLinks(r);
    const name = host.split(".").slice(-2, -1)[0] || host;
    const by = useBy();
    return (
        <motion.article
            data-i={i}
            data-url={r.url}
            initial={{ opacity: 0 }}
            animate={{ opacity: blocked ? 0.5 : 1 }}
            transition={{ duration: 0.15, ease: EASE }}
            className={cn(
                "group/r relative",
                by(
                    cn(
                        "border-t border-foreground/[0.07] first:border-t-0 first:pt-0 dark:border-white/[0.1]",
                        compact ? "pt-3.5" : "pt-5",
                    ),
                    cn("px-4 sm:px-6", compact ? "py-3 sm:py-3.5" : "py-4 sm:py-5"),
                ),
                selected &&
                    by(
                        cn("outline-2 outline-brand/70", "rounded-lg outline-offset-8"),
                        "outline-2 outline-brand/70 -outline-offset-2",
                    ),
            )}
        >
            <div className="flex min-w-0 items-center gap-2">
                <a
                    href={href}
                    onClick={onOpen}
                    onAuxClick={onOpen}
                    target={newTab ? "_blank" : undefined}
                    rel="noopener noreferrer nofollow"
                    tabIndex={-1}
                    className={cn("group/h flex min-w-0 items-center gap-2.5", by("", ""))}
                >
                    <Favicon host={host} letter={name[0]} off={!favicons} />
                    <span className={cn("min-w-0", by("", ""))}>
                        <span className="block truncate text-[14px] leading-[18px]">{siteName(host)}</span>
                        <span className="block truncate text-[12.5px] leading-[17px] text-muted-foreground transition-colors group-hover/h:text-foreground/80">
                            {host}
                            {crumbs(r.url) && (
                                <span
                                    className={by("text-muted-foreground/70", "")}
                                >{` › ${crumbs(r.url)}`}</span>
                            )}
                        </span>
                    </span>
                    {boosted && (
                        <span title={T("Öne çıkarıldı")} className="shrink-0 text-brand-text">
                            <ArrowUp className="size-3.5" />
                        </span>
                    )}
                    {paywall && (
                        <span
                            title={T("Bu site makaleleri genelde ücretli abonelikle açar")}
                            className="flex shrink-0 items-center gap-1 text-[12.5px] text-muted-foreground"
                        >
                            <Lock className="size-3" />
                            {T("Ücretli")}
                        </span>
                    )}
                </a>
                <button
                    type="button"
                    aria-label={T("Site işlemleri")}
                    aria-haspopup="menu"
                    onClick={(e) => openMenu(e.currentTarget, r.url, r.title)}
                    className={cn(
                        "-my-1 -mr-1.5 ml-auto grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-[color,background-color,opacity] hover:bg-foreground/[0.08] hover:text-foreground pointer-coarse:size-10",
                        by(
                            "pointer-fine:opacity-0 pointer-fine:group-hover/r:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100",
                            "",
                        ),
                    )}
                >
                    <MoreHorizontal className="size-4" />
                </button>
            </div>
            <div
                className={cn(
                    thumb &&
                        by(
                            "mt-2.5 flex flex-col gap-3 sm:flex-row-reverse sm:gap-5",
                            "mt-2.5 flex flex-col gap-3 sm:flex-row-reverse sm:gap-5",
                        ),
                )}
            >
                {playing && embed ? (
                    <div className="mt-1 w-full sm:w-[28rem]">
                        <iframe
                            src={embed.src}
                            title={r.title}
                            className="aspect-video w-full rounded-xl bg-black"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            sandbox="allow-scripts allow-same-origin allow-presentation"
                            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                            allowFullScreen
                        />
                        <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                            {T("{host} üzerinden oynatılıyor", { host: embed.host })}
                            <button
                                type="button"
                                onClick={() => setPlaying(false)}
                                className="text-brand-text hover:underline"
                            >
                                {T("Kapat")}
                            </button>
                        </p>
                    </div>
                ) : (
                    thumb && (
                        <a
                            href={href}
                            onClick={(e) => {
                                if (embed) {
                                    e.preventDefault();
                                    setPlaying(true);
                                    return;
                                }
                                onOpen();
                            }}
                            target={newTab ? "_blank" : undefined}
                            rel="noopener noreferrer nofollow"
                            tabIndex={embed ? 0 : -1}
                            aria-hidden={!embed}
                            aria-label={embed ? T("Burada oynat") : undefined}
                            title={
                                embed
                                    ? T("Burada oynat · {host} bağlantısı açılır", { host: embed.host })
                                    : undefined
                            }
                            className={cn(
                                "group/t relative aspect-video w-full shrink-0 self-start overflow-hidden rounded-xl bg-muted",
                                by("sm:w-44", "sm:w-44"),
                            )}
                        >
                            {thumbBad ? (
                                <span className="absolute inset-0 grid place-items-center bg-foreground/[0.06] text-muted-foreground dark:bg-white/[0.06]">
                                    <Play className="size-7 fill-current opacity-70" />
                                </span>
                            ) : (
                                <img
                                    src={r.thumb}
                                    alt=""
                                    loading="lazy"
                                    onError={() => setThumbBad(true)}
                                    className="size-full object-cover transition-transform duration-300 group-hover/t:scale-[1.03]"
                                />
                            )}
                            {video && !thumbBad && (
                                <span className="absolute inset-0 grid place-items-center bg-black/0 transition-colors group-hover/t:bg-black/25">
                                    <Play className="size-8 fill-white text-white opacity-0 drop-shadow transition-opacity group-hover/t:opacity-100" />
                                </span>
                            )}
                            {r.length && (
                                <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[11px] text-white">
                                    {r.length}
                                </span>
                            )}
                        </a>
                    )
                )}
                <div className="min-w-0 flex-1">
                    <h3
                        className={cn(
                            "[overflow-wrap:anywhere]",
                            "text-[19px] leading-[1.3] sm:text-[20px]",
                            !thumb && "mt-2",
                        )}
                    >
                        <a
                            href={href}
                            onClick={onOpen}
                            onAuxClick={onOpen}
                            target={newTab ? "_blank" : undefined}
                            rel="noopener noreferrer nofollow"
                            className="text-link visited:text-link-visited decoration-1 underline-offset-[3px] hover:underline focus-visible:underline"
                        >
                            {r.title}
                        </a>
                        {visited && (
                            <span className="ml-2 align-middle text-xs font-normal text-muted-foreground">
                                {T("açıldı")}
                            </span>
                        )}
                    </h3>
                    {r.content &&
                        (() => {
                            const d = snippetDate(r.content);
                            return (
                                <p
                                    className={cn(
                                        "mt-1.5 max-w-[68ch] text-[14.5px] leading-[1.6] [overflow-wrap:anywhere]",
                                        compact ? "line-clamp-2" : "line-clamp-3",
                                        by("text-foreground/70", "text-foreground/75"),
                                    )}
                                >
                                    {d && (
                                        <span className="tabular-nums text-muted-foreground">
                                            {d.date} ·{" "}
                                        </span>
                                    )}
                                    <Hl text={d ? d.rest : r.content} q={q} />
                                </p>
                            );
                        })()}
                </div>
            </div>
            {sitelinks && pendingSitelinks && !r.siteHost && (
                <div className="mt-4 grid grid-cols-2 gap-x-5 sm:gap-x-8" aria-hidden>
                    {[60, 75, 55, 70].map((w, k) => (
                        <div key={k} className="space-y-2 border-t border-border/70 py-3.5">
                            <Skeleton className="h-3.5" style={{ width: `${w}%` }} />
                            <Skeleton className="hidden h-3 w-[85%] sm:block" />
                        </div>
                    ))}
                </div>
            )}
            {sitelinks && r.siteHost && (
                <div className="mt-4">
                    {links.length >= 2 && (
                        <ul className="mb-2 grid grid-cols-2 gap-x-5 sm:gap-x-8">
                            {links.slice(0, links.length >= 4 ? 4 : 2).map((l) => (
                                <li key={l.url} className="min-w-0">
                                    <a
                                        href={hrefOf(l.url)}
                                        target={newTab ? "_blank" : undefined}
                                        rel="noopener noreferrer nofollow"
                                        className="group/s block h-full border-t border-border/70 py-2.5 sm:py-3"
                                    >
                                        <span className="flex items-center gap-2 text-[14.5px] leading-5 text-link sm:text-[15px]">
                                            <span className="truncate group-hover/s:underline">
                                                {l.title}
                                            </span>
                                            <ChevronRight className="ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform group-hover/s:translate-x-0.5" />
                                        </span>
                                        {l.content && (
                                            <span className="mt-1 hidden truncate sm:block text-[13px] leading-[18px] text-muted-foreground">
                                                {l.content}
                                            </span>
                                        )}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    )}
                    <button
                        onClick={() => onMoreFromSite(r.siteHost!)}
                        className="flex items-center gap-1 text-[13.5px] text-link hover:underline"
                    >
                        {T("{host} alanından daha fazla sonuç", { host: r.siteHost })}{" "}
                        <ChevronRight className="size-3.5" />
                    </button>
                </div>
            )}
            {r.magnet && (
                <a
                    href={r.magnet}
                    className="mt-3 flex w-fit items-center gap-1.5 text-[13.5px] text-link hover:underline"
                >
                    <Magnet className="size-3.5" />
                    magnet
                </a>
            )}
        </motion.article>
    );
}

function Skeletons() {
    const by = useBy();
    return (
        <div className={by("flex flex-col gap-8 pt-2", PIECES)}>
            {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className={by("", "px-4 py-4 sm:px-6 sm:py-5")}>
                    <div className="flex items-center gap-2.5">
                        <Skeleton className="size-7 rounded-full" />
                        <Skeleton className="h-3" style={{ width: 160 + ((i * 37) % 80) }} />
                    </div>
                    <Skeleton className="mt-3.5 h-5" style={{ width: `${50 + ((i * 9) % 25)}%` }} />
                    <Skeleton className="mt-3 h-3 w-[92%]" />
                    <Skeleton className="mt-2 h-3" style={{ width: `${60 + ((i * 11) % 30)}%` }} />
                </div>
            ))}
        </div>
    );
}

const ACTION =
    "inline-flex h-10 items-center rounded-full bg-foreground/[0.06] px-5 text-sm font-medium text-foreground transition-colors hover:bg-foreground/[0.1] dark:bg-white/[0.09] dark:hover:bg-white/[0.14]";
function Empty({
    title,
    text,
    action,
    onAction,
}: {
    title: string;
    text: string;
    action?: string;
    onAction?: () => void;
}) {
    return (
        <div className="py-10 text-muted-foreground">
            <b className="mb-1 block text-lg text-foreground">{title}</b>
            {text}
            {action && (
                <div className="mt-4">
                    <button type="button" onClick={onAction} className={ACTION}>
                        {action}
                    </button>
                </div>
            )}
        </div>
    );
}

/** "github.com" / "www.x.org/yol" → host; anything with spaces or no TLD → null. */
function domainOf(q: string) {
    const m = q
        .trim()
        .toLowerCase()
        .match(/^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24})(?:\/\S*)?$/);
    return m ? m[1] : null;
}

function SugIcon({ host, className }: { host: string; className?: string }) {
    const [ok, setOk] = useState(false);
    return (
        <span className={cn(ICON, "size-7", ok ? ICON_ON : "bg-muted/70 dark:bg-white/[0.06]", className)}>
            <img
                src={favicon(host)}
                alt=""
                className={cn(ICON_IMG, !ok && "absolute opacity-0")}
                onLoad={() => setOk(true)}
                onError={(e) => {
                    e.currentTarget.remove();
                }}
            />
            {!ok && <Globe className="size-3.5 text-muted-foreground" />}
        </span>
    );
}

function Kbd({ children }: { children: React.ReactNode }) {
    return (
        <kbd className="mr-0.5 inline-grid h-[18px] min-w-[18px] place-items-center rounded-md bg-muted px-1 font-mono text-[10px] dark:bg-white/[0.08]">
            {children}
        </kbd>
    );
}

// Exact match: quote every plain term, leave operators (site:, -x, "phrases", !bangs) as typed.
function verbatimQ(q: string) {
    return (q.match(/"[^"]*"|\S+/g) ?? []).map((t) => (/^["!\-]|^[a-z]+:/i.test(t) ? t : `"${t}"`)).join(" ");
}

function ShortcutHelp({ keys, onClose }: { keys: Shortcuts; onClose: () => void }) {
    const rows = [
        ...ACTIONS.map((a) => [keyLabel(keyOf(keys, a.id)), a.label]).filter(([k]) => k),
        ["1–9", TX("Sekme değiştir")],
    ];
    return (
        <motion.div
            role="dialog"
            aria-modal
            aria-label={T("Klavye kısayolları")}
            className="fixed inset-0 z-[80] grid place-items-center bg-black/30 p-4"
            onClick={onClose}
            onKeyDown={(e) => {
                if (e.key === "Escape" || actionFor(keys, e.key) === "help") {
                    e.stopPropagation();
                    onClose();
                }
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
        >
            <motion.div
                className="w-full max-w-sm rounded-2xl border bg-card p-5 shadow-lg"
                onClick={(e) => e.stopPropagation()}
                initial={{ y: 8 }}
                animate={{ y: 0 }}
                transition={{ duration: 0.2, ease: EASE }}
            >
                <div className="mb-3 flex items-center gap-2 font-medium">
                    <Keyboard className="size-4 text-brand" />
                    {T("Klavye kısayolları")}
                    <button
                        aria-label={T("Kapat")}
                        onClick={onClose}
                        autoFocus
                        className="ml-auto grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
                    >
                        <X className="size-4" />
                    </button>
                </div>
                <ul className="divide-y divide-border/70 text-sm">
                    {rows.map(([k, d]) => (
                        <li key={d} className="flex items-center justify-between py-2">
                            <span>{T(d)}</span>
                            <kbd className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs dark:bg-white/[0.07]">
                                {k}
                            </kbd>
                        </li>
                    ))}
                </ul>
            </motion.div>
        </motion.div>
    );
}
