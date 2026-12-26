// The map app (/maps?q=…&yer=…): its own page with its own search. A kind of place ("eczane") is looked for
// around a point, nearest first; other words are asked of the map engines. The picked place is in the address
// (?yer=node/123), so a link opens it and back and forward step through places.
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Frame, goSearch, mapsUrl, useAppSettings } from "@/components/AppFrame";
import { takeBack } from "@/lib/back";
import { resolveBang } from "@/lib/bangs";
import { viaFrontend } from "@/lib/frontends";
import { addHistory } from "@/lib/localhistory";
import { nearOf } from "@/lib/nearkinds";
import { areaNamed, findNear, saveArea, whereToLook, type NearPlace, type NearState } from "@/lib/nearby";
import { isSealed } from "@/lib/secret";
import { pageUrl, streamSearch, viaSpy, type Result } from "@/lib/search";
import { addVisited, cleanUrl, hostMatches } from "@/lib/settings";
import { T, uiLang } from "@/lib/i18n";

const MapsPage = lazy(() => import("@/components/MapsPage"));
const hereUrl = () => location.pathname + location.search;
const placeId = (url: string | null) =>
    (url && /openstreetmap\.org\/((?:node|way|relation)\/\d{1,12})$/.exec(url)?.[1]) || null;
const placeUrl = (id: string | null) =>
    id && /^(node|way|relation)\/\d{1,12}$/.test(id) ? `https://www.openstreetmap.org/${id}` : null;

export default function MapsApp() {
    const [settings, , , settingsReady] = useAppSettings();
    const [q, setQ] = useState(""); // the search on the map, "" for none
    const [results, setResults] = useState<Result[]>([]);
    const [loading, setLoading] = useState(false),
        [failed, setFailed] = useState(false);
    const [near, setNear] = useState<NearState | null>(null); // where a kind of place was looked for
    const [selUrl, setSelUrl] = useState<string | null>(null);
    const qRef = useRef(q);
    qRef.current = q;
    const ctrl = useRef<AbortController | null>(null);

    /** Searches the map. `typed`: from the map's own box or a changed area, which updates the address in place
     *  instead of adding a history entry per pause, and is not written into the search history. */
    const run = async (text: string, typed = false, place: string | null = null) => {
        const words = text.trim();
        if (!words) return;
        const sent = settings.bangs
            ? resolveBang(words, settings.customBangs, settings.bangEdits)
            : { q: words, bangs: false };
        if (sent.url) {
            location.assign(sent.url);
            return;
        }
        document.title = settings.noHistory ? "Encriva" : `${words} — Encriva`;
        if (settings.noHistory) {
            const url = mapsUrl("");
            if (hereUrl() !== url) history.replaceState(history.state, "", url);
        } else {
            const url = mapsUrl(words, place);
            if (hereUrl() !== url) history[typed ? "replaceState" : "pushState"](history.state, "", url);
        }
        if (settings.keepHistory && !typed) addHistory(words);
        setQ(words);
        setSelUrl(place ? placeUrl(place) : null);
        setLoading(true);
        setFailed(false);
        ctrl.current?.abort();
        const ac = new AbortController();
        ctrl.current = ac;
        const gone = () => ctrl.current !== ac || ac.signal.aborted;
        const done = (rs: Result[], n: NearState | null) => {
            setResults(rs.filter((r) => !hostMatches(r.host, settings.blocked)));
            setNear(n);
            setLoading(false);
        };
        try {
            const kind = nearOf(sent.q);
            if (kind) {
                const named = kind.area
                    ? await areaNamed(kind.area, settings.lang, settings.torOnly, ac.signal)
                    : null;
                if (gone()) return;
                // Other words that name no area ("kahve molası"): an ordinary map search, below.
                if (named || !kind.area) {
                    const at: NearPlace | null = named
                        ? { name: named.name, at: named.at, asked: true }
                        : await whereToLook();
                    if (gone()) return;
                    const found = at ? await findNear(kind.kind, at, settings.torOnly, ac.signal) : [];
                    if (!gone()) done(found, { place: at ?? undefined, duty: kind.duty });
                    return;
                }
            }
            const gc = settings.gcse?.cx?.trim();
            const extra = {
                safe: settings.safe,
                custom: settings.customEngines
                    .filter((e) => !settings.disabled.includes(e.id))
                    .map((e) => (e.key && !isSealed(e.key) ? { ...e, key: "" } : e)),
                ...(gc &&
                    /^[\w:-]{5,80}$/.test(gc) && {
                        gcse: { cx: gc, ...(isSealed(settings.gcse.key) && { key: settings.gcse.key }) },
                    }),
            };
            let finished = false;
            for await (const ev of streamSearch(
                sent.q,
                1,
                "maps",
                ac.signal,
                settings.lang,
                "",
                settings.instant,
                settings.disabled,
                settings.torOnly,
                sent.bangs,
                extra,
            )) {
                if (gone()) return;
                if (ev.type === "redirect") {
                    location.assign(ev.redirect);
                    return;
                }
                if (ev.type === "engine" || ev.type === "merged")
                    setResults(ev.results.filter((r) => !hostMatches(r.host, settings.blocked)));
                else if (ev.type === "done") {
                    finished = true;
                    done(ev.results, null);
                }
            }
            if (!finished && !gone()) throw new Error("stream ended early");
        } catch (e) {
            if ((e as Error).name !== "AbortError" && !gone()) {
                setFailed(true);
                setLoading(false);
                setNear(null);
            }
        }
    };
    const runRef = useRef(run);
    runRef.current = run;

    useEffect(() => {
        if (!settingsReady) return; // search with the saved settings, not the defaults
        const fromUrl = () => {
            const u = new URLSearchParams(location.search),
                words = u.get("q")?.trim() ?? "";
            // The map app turned off in settings: the maps tab of the results page instead.
            if (!settings.mapView) {
                location.replace(words ? pageUrl(words, [["c", "maps"]]) : "/");
                return;
            }
            const back = takeBack(); // a search handed over in history-free mode, or the one open before the settings
            if (back?.c === "maps") {
                runRef.current(back.q);
                return;
            }
            if (!words) {
                ctrl.current?.abort();
                setQ("");
                setResults([]);
                setNear(null);
                setSelUrl(null);
                setLoading(false);
                document.title = `${T("Haritalar")} — Encriva`;
                return;
            }
            // Back or forward between places of the same search: only the picked place changes.
            if (words === qRef.current) {
                setSelUrl(placeUrl(u.get("yer")));
                return;
            }
            runRef.current(words, false, u.get("yer")); // the address is already this search: nothing is pushed
        };
        fromUrl();
        window.addEventListener("popstate", fromUrl);
        return () => window.removeEventListener("popstate", fromUrl);
    }, [settingsReady]);

    const pickPlace = (url: string | null, auto?: boolean) => {
        setSelUrl(url);
        if (settings.noHistory || !q) return;
        const next = mapsUrl(q, placeId(url));
        if (hereUrl() !== next) history[auto ? "replaceState" : "pushState"](history.state, "", next);
    };
    const href = (u: string) =>
        viaSpy(viaFrontend(settings.cleanLinks ? cleanUrl(u) : u, settings.frontends), uiLang());
    const open = (r: Result) => {
        if (settings.markVisited) addVisited(r.url);
    };

    // The map needs browser APIs. Mount it with the resolved language, after hydration.
    if (!settingsReady) return <div className="min-h-svh bg-background" />;
    return (
        <Frame settings={settings}>
            <div className="min-h-svh bg-background">
                <Suspense fallback={<div className="fixed inset-0 z-[60] bg-background" />}>
                    <MapsPage
                        results={results}
                        selected={selUrl}
                        onSelect={pickPlace}
                        href={href}
                        newTab={settings.newTab}
                        tor={settings.torOnly}
                        onOpen={open}
                        lang={settings.lang}
                        placeOff={settings.placeOff ?? []}
                        q={q}
                        loading={loading}
                        failed={failed}
                        near={near}
                        onArea={(a) => {
                            saveArea(a);
                            if (q) run(q, true);
                        }}
                        onSearch={(words) => run(words, !!q)}
                        onBack={() => {
                            if (q) goSearch(q, "web", settings);
                            else location.assign("/");
                        }}
                    />
                </Suspense>
            </div>
        </Frame>
    );
}
