// What every page of the app shares: the settings it runs with, the providers around it (layout, motion, tooltips,
// the link menu), the settings button, the apps menu's addresses and the search a private view page returns to.
// Each page (HomePage, SearchPage, AiPage, MapsApp) is a component of its own and mounts this around itself.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { Settings as SettingsIcon } from "lucide-react";
import LinkMenu, { type SiteRows } from "@/components/LinkMenu";
import AppsMenu, { type AppId } from "@/components/AppsMenu";
import { webAddress } from "@/lib/apps";
import { GlobalTooltip } from "@/components/ui/tips";
import { answerBack, saveBack, type Back } from "@/lib/back";
import { LayoutCtx } from "@/lib/layout";
import { useSettings, type Settings } from "@/lib/settings";
import { aiUrl, favicon, pageUrl, setSpyView, setSuggestFrom, setTorOnly, spyLinks } from "@/lib/search";
import { ICON, ICON_IMG, ICON_ON, ROUND } from "@/lib/surface";
import { T, uiLang, useUiLang } from "@/lib/i18n";
import { PLATFORMS } from "@/lib/strips";
import { cn } from "@/lib/utils";

/** The user's settings, and what the shared modules take from them. */
export function useAppSettings() {
    const [settings, updateSettings, reset, ready] = useSettings();
    useUiLang(settings.ui, ready);
    setTorOnly(ready && settings.torOnly); // icons, thumbnails and cards follow the Tor-only setting
    setSuggestFrom(settings.suggestFrom ?? "");
    setSpyView(settings.spyView, settings.spyMode); // result links open in the chosen SpyView mode
    return [settings, updateSettings, reset, ready] as const;
}

/** The providers every page sits in. */
export function Frame({
    settings,
    site,
    children,
}: {
    settings: Settings;
    site?: SiteRows;
    children: ReactNode;
}) {
    return (
        <LayoutCtx.Provider value={settings.layout}>
            <MotionConfig reducedMotion={settings.motion === "reduced" ? "always" : "user"}>
                {children}
                <GlobalTooltip />
                <LinkMenu
                    site={site}
                    icon={(h) => <Favicon host={h} letter={h[0] ?? ""} off={!settings.favicons} />}
                />
            </MotionConfig>
        </LayoutCtx.Provider>
    );
}

export const SettingsLink = ({ onOpen }: { onOpen?: () => void }) => (
    <a
        href="/settings"
        onClick={(e) => {
            if (!e.ctrlKey && !e.metaKey && !e.shiftKey) onOpen?.();
        }}
        aria-label={T("Ayarlar")}
        title={T("Ayarlar")}
        className={cn(
            "relative grid size-10 place-items-center rounded-full text-foreground/80 hover:text-foreground",
            ROUND,
            "rounded-(--ctl-r)",
        )}
    >
        <SettingsIcon className="size-[18px]" />
    </a>
);

/** The map app's address: /maps, the search, and the picked place as OSM names it ("node/123"). */
export const mapsUrl = (q: string, place?: string | null) => {
    const r = [...(q ? [["q", q]] : []), ...(q && place ? [["yer", place]] : [])]
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join("&");
    return "/maps" + (r ? "?" + r : "");
};

/* Going from one page to another. History-free mode keeps the words out of the address: they wait in this tab's
   sessionStorage for the next page, which takes them at once (lib/back). */
const asBack = (q: string, c: string): Back => ({ q, c, lang: "", time: "", lens: "", verb: false, img: {} });
/** To the results page for `q` on tab `c`. */
export function goSearch(q: string, c: string, s: Settings) {
    q = q.trim();
    if (!q) {
        location.assign("/");
        return;
    }
    if (s.noHistory) {
        saveBack(asBack(q, c));
        location.assign("/search");
        return;
    }
    location.assign(pageUrl(q, c !== "web" ? [["c", c]] : []));
}
/** To the AI page, asking `q` (or empty); `seed` is a conversation to go on with. */
export function goAi(q: string, s: Settings, seed?: Back["chat"], id = Date.now()) {
    q = q.trim();
    if (seed?.length || (q && (s.noHistory || q.length > 300))) {
        saveBack({ ...asBack(q, "ai"), chat: seed, id });
        location.assign(aiUrl("", id));
        return;
    }
    location.assign(aiUrl(q, id));
}
/** To the map app, searching `q` there. */
export function goMaps(q: string, s: Settings) {
    q = q.trim();
    if (!s.mapView) {
        if (q) goSearch(q, "maps", s);
        else location.assign("/maps");
        return;
    }
    if (q && s.noHistory) {
        saveBack(asBack(q, "maps"));
        location.assign("/maps");
        return;
    }
    location.assign(mapsUrl(q));
}

/** The apps menu. Every app is a page of its own; with words in the box (`q`) it opens on them.
 *  `keep` stores what is on screen before the browser app leaves for a private view page. */
export function Apps({
    q = "",
    settings,
    current,
    onAi,
    keep,
}: {
    q?: string;
    settings: Settings;
    current?: AppId;
    onAi?: () => void;
    keep?: () => void;
}) {
    q = q.trim();
    const href = (a: AppId) =>
        q ? null : a === "web" ? "/" : a === "maps" ? "/maps" : a === "ai" ? "/ai" : null;
    const onApp = (a: AppId) => {
        if (a === "web") goSearch(q, "web", settings);
        else if (a === "maps") goMaps(q, settings);
        else if (a === "ai") {
            if (onAi) onAi();
            else goAi(q, settings);
        }
    };
    // The browser app: an address opens in the live view, words are searched.
    const browse = (text: string) => {
        const u = webAddress(text);
        if (!u) {
            goSearch(text, "web", settings);
            return;
        }
        keep?.();
        location.assign(spyLinks(u, uiLang()).live);
    };
    return <AppsMenu onApp={onApp} onBrowse={browse} href={href} current={current} />;
}

/** The search on screen, for "back to search" on a private view page: kept as one is opened, and given to a
 *  page opened in a new tab that asks for it (lib/back). `get` returns what is on screen now. */
export function useHeldBack(get: () => Back | null) {
    const ref = useRef(get);
    ref.current = get;
    useEffect(() => {
        let at = 0;
        const onClick = (e: MouseEvent) => {
            const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
            if (!a || a.origin !== location.origin || !a.pathname.startsWith("/spyview")) return;
            at = Date.now();
            const b =
                e.type === "click" && a.target !== "_blank" && !e.ctrlKey && !e.metaKey && !e.shiftKey
                    ? ref.current()
                    : null;
            if (b) saveBack(b);
        };
        const off = answerBack(() => {
            const back = ref.current();
            return back && { at, back };
        });
        document.addEventListener("click", onClick, true);
        document.addEventListener("auxclick", onClick, true);
        return () => {
            off();
            document.removeEventListener("click", onClick, true);
            document.removeEventListener("auxclick", onClick, true);
        };
    }, []);
    return () => {
        const b = ref.current();
        if (b) saveBack(b);
    };
}

// Icons come from our own /favicon proxy, never from the result's site, so it learns nothing.
const iconMiss = new Set<string>();
export function Favicon({
    host,
    letter,
    off,
    className,
}: {
    host: string;
    letter: string;
    off?: boolean;
    className?: string;
}) {
    const [state, setState] = useState<"load" | "ok" | "miss">(off || iconMiss.has(host) ? "miss" : "load");
    // A picture that finished before the page came alive (server-rendered, from cache) fires no load event.
    const img = useRef<HTMLImageElement>(null);
    useEffect(() => {
        const el = img.current;
        if (state === "load" && el?.complete) {
            if (el.naturalWidth) setState("ok");
            else {
                iconMiss.add(host);
                setState("miss");
            }
        }
    }, [host, state]);
    return (
        <span className={cn(ICON, "size-7", state === "ok" ? ICON_ON : "bg-muted", className)}>
            {state !== "miss" && (
                <img
                    ref={img}
                    src={favicon(host)}
                    alt=""
                    width={28}
                    height={28}
                    loading="lazy"
                    decoding="async"
                    className={cn(
                        ICON_IMG,
                        "transition-opacity duration-150",
                        state === "ok" ? "opacity-100" : "opacity-0",
                    )}
                    onLoad={() => setState("ok")}
                    onError={() => {
                        iconMiss.add(host);
                        setState("miss");
                    }}
                />
            )}
            {state !== "ok" && (
                <span
                    className={cn(
                        "text-[12px] font-medium uppercase text-muted-foreground",
                        state === "load" && "absolute",
                    )}
                >
                    {letter}
                </span>
            )}
        </span>
    );
}

/** A site's name from its host, for labels: "Wikipedia", "TikTok". */
export const siteName = (host: string) => {
    const known = PLATFORMS.find((x) => x.re.test(host)); // their own spelling: TikTok, YouTube
    if (known) return known.name;
    const p = host.split("."),
        second = /^(com?|org|net|gov|edu|gen|web|ac|bel|k12)$/.test(p.at(-2) ?? "") && p.length > 2; // x.com.tr, x.co.uk
    const base = p.at(second ? -3 : -2) || host;
    return base.charAt(0).toLocaleUpperCase("tr") + base.slice(1);
};
