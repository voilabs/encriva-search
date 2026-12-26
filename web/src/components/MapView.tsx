// A slippy map of our own (pins, gestures, raster tiles), with MapLibre drawing only the vector style
// underneath. Tiles come through our own /tile and /vt routes (the browser never talks to a tile server), one pin per result. Smooth zoom around the pointer, pinch, flick, keyboard.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Flag, Focus, Layers, LocateFixed, Loader2, Minus, Plus, X } from "lucide-react";
import { kindOf } from "@/lib/places";
import { KIND_HUE, KIND_ICON } from "@/components/PlaceIcon";
import { T, num } from "@/lib/i18n";
import type { Result } from "@/lib/search";
import type { LatLon, Leg, Mode } from "@/lib/directions";
import { LEG_HUE } from "@/lib/transit";
import MapCredits from "@/components/MapCredits";
import { LogoMark } from "@/components/Logo";
import { cn } from "@/lib/utils";
import type { Map as GlMap } from "maplibre-gl";
import type { MapSchema } from "@/lib/mapstyle";
import glWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

const TILE = 256,
    MIN_Z = 2,
    MAX_Z = 19;
// MapLibre zoom from which the base map's points of interest are pins (MapLibre's zoom is ours less one).
const POI_Z = 15;
// From here the best-known places are pins (our server picks them, see `useFarPois`), from a whole district's view on.
const FAR_Z = 12,
    FAR_TILE = 13;
const nx = (lon: number) => (lon + 180) / 360;
const ny = (lat: number) => {
    const r = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
    return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
};
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const world = (z: number) => TILE * 2 ** z;
const clampZ = (z: number) => Math.max(MIN_Z, Math.min(MAX_Z, z));
const wrap01 = (v: number) => v - Math.floor(v);

/** Where the map looks: zoom (may be fractional) and the centre in 0..1 Mercator units. */
type View = { z: number; cx: number; cy: number };

/** Part of the box covered by a floating panel: on the left (wide screens) or at the bottom (phones). */
export type Inset = { l?: number; b?: number };

/**
 * Map styles: "std" OpenStreetMap's raster tiles as drawn; "sade" our own vector style when the server
 * has vector tiles (else the raster tiles toned down); "sat" a satellite mosaic.
 */
export type MapStyle = "std" | "sade" | "sat";
export const STYLE_NAMES: Record<MapStyle, string> = { std: "Standart", sade: "Sade", sat: "Uydu" };
// The map is always light. Without vector tiles "sade" is the raster map, a little calmer.
const TONE: Record<MapStyle, string> = {
    std: "",
    sade: "[filter:saturate(0.2)_contrast(0.94)_brightness(1.05)]",
    sat: "",
};

/**
 * Our own vector map, drawn by MapLibre under everything else. It does not handle input: it follows this
 * map's view (MapLibre's zoom counts 512px tiles, ours 256px, hence z - 1). MapLibre and the style are
 * loaded only when this mounts, so other pages never carry them.
 */
/** A point of interest of the base map, shown as a pin the reader can open like a search result. */
export type Poi = {
    key: string;
    name: string;
    type: string;
    lat: number;
    lon: number;
    osm?: string;
    score?: number;
};

/** The base map's named points in the loaded tiles, nearest to the centre first (street level only). */
function readPois(m: GlMap, schema: MapSchema, lang: string): Poi[] {
    const z = m.getZoom();
    if (z < POI_Z - 1.5) return [];
    const b = m.getBounds(),
        l = lang.split("-")[0];
    const seen = new Set<string>(),
        out: (Poi & { score: number })[] = [];
    for (const f of m.querySourceFeatures("osm", { sourceLayer: schema === "protomaps" ? "pois" : "poi" })) {
        const p = f.properties ?? {},
            g = f.geometry;
        if (g.type !== "Point") continue;
        const [lon, lat] = g.coordinates as [number, number];
        const name = String(p[`name:${l}`] ?? p.name ?? "").trim();
        if (!name || !b.contains([lon, lat])) continue;
        // OpenMapTiles ranks points (1 = best known); the deeper the zoom, the more of them.
        if (schema !== "protomaps" && Number(p.rank ?? 99) > (z >= POI_Z + 1.5 ? 999 : z >= POI_Z ? 60 : 16))
            continue;
        const key = `${name}|${lat.toFixed(4)}|${lon.toFixed(4)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        // Planetiler (OpenFreeMap) writes the OSM id as id × 10 + 1 for a node, 2 for a way, 3 for a relation.
        const id = typeof f.id === "number" ? f.id : Number(f.id);
        const osm =
            Number.isSafeInteger(id) && id > 10 && [1, 2, 3].includes(id % 10)
                ? `${["node", "way", "relation"][(id % 10) - 1]}/${Math.floor(id / 10)}`
                : undefined;
        const type = String(schema === "protomaps" ? (p.kind ?? "") : (p.subclass ?? p.class ?? "")).replace(
            /_/g,
            " ",
        );
        out.push({
            key: osm ?? key,
            name,
            type,
            lat,
            lon,
            osm,
            score: Object.keys(p).filter((k) => k.startsWith("name:")).length - Number(p.rank ?? 0) / 20,
        });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 500);
}

/** A place name the base map wrote, so that pins keep off it. */
type PlaceName = { lat: number; lon: number; chars: number; town: boolean };
function readNames(m: GlMap): PlaceName[] {
    if (m.getZoom() < FAR_Z - 1 || !m.getLayer("place-town")) return [];
    return m.queryRenderedFeatures({ layers: ["place-town", "place-small"] }).flatMap((f) =>
        f.geometry.type !== "Point"
            ? []
            : [
                  {
                      lon: f.geometry.coordinates[0],
                      lat: f.geometry.coordinates[1],
                      chars: String(f.properties?.name ?? "").length,
                      town: f.layer.id === "place-town",
                  },
              ],
    );
}

// What /vp said, per tile, while the page is open (the oldest go past FAR_KEEP tiles).
const FAR_KEEP = 800;
const farTiles = new Map<string, Poi[]>();
/** The best-known places in view before the tiles carry any (and after, so that none vanishes on the way in). */
function useFarPois(
    view: View | null,
    size: { w: number; h: number },
    moving: boolean,
    on: boolean,
    lang: string,
    tor: boolean,
): Poi[] {
    const [, bump] = useState(0),
        l = lang.split("-")[0],
        n = 2 ** FAR_TILE;
    const keys: string[] = [];
    if (on && view && size.w && view.z - 1 >= FAR_Z) {
        const ts = world(view.z) / n,
            x = view.cx * n,
            y = view.cy * n,
            rx = size.w / 2 / ts,
            ry = size.h / 2 / ts;
        for (let ty = Math.max(0, Math.floor(y - ry)); ty <= Math.min(n - 1, Math.floor(y + ry)); ty++)
            for (let tx = Math.floor(x - rx); tx <= Math.floor(x + rx); tx++)
                keys.push(`${((tx % n) + n) % n}/${ty}?l=${l}${tor ? "&tor=1" : ""}`);
        const far = (k: string) => {
            const [a, b] = k.split(/[/?]/).map(Number);
            return Math.hypot(a + 0.5 - x, b + 0.5 - y);
        };
        keys.sort((a, b) => far(a) - far(b)); // the middle of the view first
    }
    const want = moving ? "" : keys.filter((k) => !farTiles.has(k)).join(" ");
    useEffect(() => {
        if (!want) return;
        const ac = new AbortController();
        const t = setTimeout(() => {
            for (const k of want.split(" "))
                fetch(`/vp/${FAR_TILE}/${k}`, { signal: ac.signal })
                    .then((r) => (r.ok ? r.json() : null))
                    .then(
                        (j) => {
                            if (Array.isArray(j)) {
                                farTiles.set(
                                    k,
                                    j.map((p) => ({ ...p, key: p.osm ?? `${p.name}|${p.lat}|${p.lon}` })),
                                );
                                if (farTiles.size > FAR_KEEP) farTiles.delete(farTiles.keys().next().value!);
                                if (!ac.signal.aborted) bump((i) => i + 1);
                            }
                        },
                        () => {},
                    );
        }, 120);
        return () => {
            clearTimeout(t);
            ac.abort();
        };
    }, [keys.join(" "), moving]); // eslint-disable-line react-hooks/exhaustive-deps
    return keys.flatMap((k) => farTiles.get(k) ?? []).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}

function VectorLayer({
    view,
    lang,
    schema,
    max,
    tor,
    onFail,
    onPois,
}: {
    view: View | null;
    lang: string;
    schema: MapSchema;
    max: number;
    tor: boolean;
    onFail: () => void;
    onPois?: (p: Poi[], names: PlaceName[]) => void;
}) {
    const box = useRef<HTMLDivElement>(null),
        map = useRef<GlMap | null>(null),
        want = useRef(view),
        told = useRef(onPois);
    want.current = view;
    told.current = onPois;
    const place = (m: GlMap, v: View | null) => {
        if (v) m.jumpTo({ center: [wrap01(v.cx) * 360 - 180, latOf(v.cy)], zoom: v.z - 1 });
    };
    useEffect(() => {
        let dead = false;
        (async () => {
            try {
                const [ml, st] = await Promise.all([import("maplibre-gl"), import("@/lib/mapstyle")]);
                if (dead || !box.current) return;
                ml.setWorkerUrl(new URL(glWorker, location.href).href);
                const m = new ml.Map({
                    container: box.current,
                    style: st.mapStyle(st.MAP_COLORS, lang, schema, tor, max),
                    interactive: false,
                    attributionControl: false,
                    fadeDuration: 0,
                    maxZoom: 20,
                    center: [0, 0],
                    zoom: 1,
                });
                map.current = m;
                m.setMissingStyleImageResolver((id) => {
                    if (id in st.SIGNS && !m.hasImage(id)) {
                        const g = st.sign(id as keyof typeof st.SIGNS);
                        m.addImage(id, g.image, g.options);
                    }
                });
                // Take the next deeper tiles half a level early: they carry more names.
                m.on("style.load", () => {
                    const g = m.getSource("osm") as unknown as { roundZoom?: boolean } | undefined;
                    if (g) g.roundZoom = true;
                });
                place(m, want.current);
                // Once the map has drawn a view, the points of interest it holds become pins (see MapView).
                let pt = 0;
                m.on("idle", () => {
                    clearTimeout(pt);
                    pt = window.setTimeout(() => {
                        if (!dead) told.current?.(readPois(m, schema, lang), readNames(m));
                    }, 60);
                });
                m.on("error", (e) => {
                    if (/webgl/i.test(String(e.error?.message))) onFail();
                    else console.warn("[map]", e.error?.message ?? e);
                });
            } catch {
                if (!dead) onFail();
            }
        })();
        return () => {
            dead = true;
            map.current?.remove();
            map.current = null;
        };
    }, [lang, tor, schema, max]); // eslint-disable-line react-hooks/exhaustive-deps -- a new Tor choice or source means new tile and glyph addresses
    useEffect(() => {
        if (map.current) place(map.current, view);
    }, [view]);
    // MapLibre's own CSS is not loaded (Astro would put it on every page); a canvas with no controls
    // needs only these rules. Its container gets position: relative, so it fills a positioned wrapper.
    return (
        <div aria-hidden className="pointer-events-none absolute inset-0">
            <div
                ref={box}
                className="relative size-full overflow-hidden [&_canvas]:absolute [&_canvas]:left-0 [&_canvas]:top-0 [&_canvas]:outline-none [&_.maplibregl-canvas-container]:size-full"
            />
        </div>
    );
}

/** View that fits every point into w×h, less the inset, with a margin (one point: street level). */
function fit(pts: LatLon[], w: number, h: number, inset: Inset = {}): View {
    const l = inset.l ?? 0,
        b = inset.b ?? 0;
    const xs = pts.map((p) => nx(p[1])),
        ys = pts.map((p) => ny(p[0]));
    const x0 = Math.min(...xs),
        x1 = Math.max(...xs),
        y0 = Math.min(...ys),
        y1 = Math.max(...ys);
    const span = Math.max((x1 - x0) / Math.max(w - l - 120, 80), (y1 - y0) / Math.max(h - b - 140, 80));
    const z = pts.length < 2 || span === 0 ? 15 : clampZ(Math.min(16, Math.log2(1 / (span * TILE))));
    // Pins stand above their point, so the box is a little lower than the points' middle; the visible
    // part is beside the panel, so the centre moves away from it.
    return { z, cx: (x0 + x1) / 2 - l / 2 / world(z), cy: (y0 + y1) / 2 + (b / 2 - 18) / world(z) };
}

/** The places that lie together: a few stray ones far from the rest (a namesake in another city) are left out, so
 *  one of them does not zoom the map out to the whole country. They stay on the map and in the list. */
function together(pts: LatLon[]): LatLon[] {
    if (pts.length < 4) return pts;
    const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
    const x = mid(pts.map((p) => nx(p[1]))),
        y = mid(pts.map((p) => ny(p[0])));
    const far = pts.map((p) => Math.hypot(nx(p[1]) - x, ny(p[0]) - y)),
        limit = Math.max(mid(far) * 6, 1e-4); // at least about 4 km
    const near = pts.filter((_, i) => far[i] <= limit);
    return near.length >= pts.length * 0.7 ? near : pts;
}

const NEAREST = 12;

// The last view of the map app, kept only in this browser.
const VIEW_KEY = "ose.mapLast";
function savedView(): View | null {
    try {
        const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "null");
        return v &&
            [v.z, v.cx, v.cy].every((x) => typeof x === "number" && Number.isFinite(x)) &&
            v.cx >= 0 &&
            v.cx <= 1 &&
            v.cy >= 0 &&
            v.cy <= 1
            ? { z: clampZ(v.z), cx: v.cx, cy: v.cy }
            : null;
    } catch {
        return null;
    }
}

// Tiles the browser already holds: shown under the current zoom's tiles while those load, so zooming
// never flashes an empty grid, and asking for nothing extra.
const loaded = new Set<string>();

/** The edge that lifts a route off the roads under it. */
const EDGE = "stroke-white";

const ease = (t: number) => 1 - (1 - t) ** 3;
/** A round length for the scale bar: the largest 1/2/5×10ⁿ metres that fits in `max` pixels. */
function scaleBar(metersPerPx: number, max = 96) {
    const m = metersPerPx * max,
        p = 10 ** Math.floor(Math.log10(m)),
        n = m / p >= 5 ? 5 : m / p >= 2 ? 2 : 1;
    const len = n * p;
    return { px: len / metersPerPx, label: len >= 1000 ? `${num(len / 1000)} km` : `${num(len)} m` };
}

/** A pin's hue as text: dark enough to read on the map. */
const deeper = (hue: string) => `color-mix(in srgb, ${hue} 76%, #10151c)`;

/** A pin's name beside it (or under a picked one), with a halo in the page colour. Map labels are semibold, as on map apps. */
function Label({ text, side, r, color }: { text: string; side: "r" | "l" | "b"; r: number; color?: string }) {
    return (
        <span
            aria-hidden
            style={{
                ...(color && { color }),
                ...(side === "r" ? { left: r + 3 } : side === "l" ? { right: r + 3 } : {}),
            }}
            className={cn(
                "pointer-events-none absolute w-max max-w-[140px] truncate text-[12px] font-semibold leading-4 [text-shadow:0_0_2px_var(--background),0_0_2px_var(--background),0_0_3px_var(--background),0_0_4px_var(--background)]",
                !color && "text-foreground",
                side === "b" ? "left-0 top-2.5 -translate-x-1/2 text-center" : "top-0 -translate-y-1/2",
                side === "l" && "right-0 text-right",
            )}
        >
            {text}
        </span>
    );
}

export default function MapView({
    results,
    selected,
    hovered,
    onPick,
    popup,
    tor,
    className,
    line,
    ends,
    focus,
    inset,
    style = "std",
    styles,
    onStyle,
    satMax = 17,
    credit = "osm",
    vector = null,
    lang = "tr",
    me,
    locating,
    onLocate,
    onRest,
    remember,
    onPoi,
    alts,
    onAlt,
    fitKey,
    fitFor,
    around,
    mode = "car",
    legs,
    onTap,
    drop,
    dropRoom = 0,
}: {
    results: Result[];
    selected?: string | null;
    hovered?: string | null;
    onPick?: (r: Result | null) => void;
    popup?: (r: Result) => ReactNode;
    tor?: boolean;
    className?: string;
    /** A route to draw, its start and end, a point to bring into view (a step of the route). */
    line?: LatLon[] | null;
    ends?: { from?: LatLon; to?: LatLon };
    focus?: LatLon | null;
    inset?: Inset;
    /** The map style, the ones offered in the picker, and what to do when one is picked. */
    style?: MapStyle;
    styles?: MapStyle[];
    onStyle?: (s: MapStyle) => void;
    /** Deepest zoom of the satellite tiles (deeper views stretch them); credit: whose tiles are shown. */
    satMax?: number;
    credit?: "osm" | "eox" | "";
    /** The server's vector tiles (their schema and provider credit): "sade" is then our own vector style. lang: the labels' language. */
    vector?: { schema: MapSchema; credit: string; max: number } | null;
    lang?: string;
    /** The reader's own position (a dot), only after they pressed locate; the button, and whether it is working. */
    me?: LatLon | null;
    locating?: boolean;
    onLocate?: () => void;
    /** Where the visible part of the map is centred, each time it comes to rest. */
    onRest?: (centre: LatLon) => void;
    /** Keep the last view in this browser (localStorage only) and start from it when there is nothing to fit. */
    remember?: boolean;
    /** The base map's points of interest become pins at street level; pressing one calls this. */
    onPoi?: (p: Poi) => void;
    /** Other ways the router offered (null at the chosen one's index): grey lines that pick it when pressed. */
    alts?: (LatLon[] | null)[];
    onAlt?: (i: number) => void;
    /** Which set of results the map fits (else every pin), and the search they belong to: it fits them once per
     *  search, and a place picked, filtered or added later never changes the zoom. */
    fitKey?: string;
    fitFor?: string;
    /** Results listed nearest first from this point: the map fits it and the nearest ones, not the farthest too. */
    around?: LatLon;
    /** How the route is travelled: each way has its own line. */
    mode?: Mode;
    /** The parts of a public transport journey: each ride in its line's colour, the walks as dots. */
    legs?: Leg[];
    /** The bare map was pressed at a point (not a pin, not a drag, not the first half of a double press). */
    onTap?: (at: LatLon) => void;
    /** A point the reader pressed: a red balloon, moved clear of a card `dropRoom` high at the bottom. */
    drop?: LatLon | null;
    dropRoom?: number;
}) {
    const pins = useMemo(() => results.filter((r) => r.geo), [results]);
    const box = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ w: 0, h: 0 });
    const [view, setView] = useState<View | null>(null);
    const [pois, setPois] = useState<Poi[]>([]);
    const [placeNames, setPlaceNames] = useState<PlaceName[]>([]);
    const viewRef = useRef(view);
    viewRef.current = view;
    const anim = useRef(0);
    const touched = useRef(false);
    const [picker, setPicker] = useState(false);
    const [glFailed, setGlFailed] = useState(false); // no WebGL: the raster tiles stand in
    const vec = !!vector && style === "sade" && !glFailed;
    const [, bump] = useState(0); // a tile finished loading: it may now stand in for another zoom
    // While the map glides or the wheel turns, no new tiles are asked for: the ones already here are
    // stretched. Only where it comes to rest are tiles fetched, so a zoom across six levels costs one set.
    const [moving, setMoving] = useState(false);
    const farPois = useFarPois(
        view,
        size,
        moving,
        vec && !!onPoi && vector!.schema === "openmaptiles",
        lang,
        !!tor,
    );
    const rest = useRef(0);
    const settleSoon = (ms = 180) => {
        setMoving(true);
        clearTimeout(rest.current);
        rest.current = window.setTimeout(() => setMoving(false), ms);
    };

    useLayoutEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
        ro.observe(el);
        setSize({ w: el.clientWidth, h: el.clientHeight });
        return () => ro.disconnect();
    }, []);

    const goal = useRef<View | null>(null); // where a glide under way ends
    const stop = () => {
        cancelAnimationFrame(anim.current);
        goal.current = null;
        setMoving(false);
    };
    const held = useRef<string | null>(null); // the picked place kept in the middle
    const touch = () => {
        touched.current = true;
        held.current = null;
        stop();
    };
    /** Glides to `to`; zoom and centre move together, as one motion. */
    const glide = useCallback((to: View, ms = 320) => {
        stop();
        const from = viewRef.current;
        if (!from) {
            setView(to);
            return;
        }
        goal.current = to;
        const t0 = performance.now();
        const step = (now: number) => {
            const t = Math.min(1, (now - t0) / ms),
                k = ease(t);
            setView({
                z: from.z + (to.z - from.z) * k,
                cx: from.cx + (to.cx - from.cx) * k,
                cy: from.cy + (to.cy - from.cy) * k,
            });
            if (t < 1) anim.current = requestAnimationFrame(step);
            else {
                goal.current = null;
                setMoving(false);
            }
        };
        if (Math.abs(to.z - from.z) > 0.01) {
            setMoving(true);
            clearTimeout(rest.current);
        }
        anim.current = requestAnimationFrame(step);
    }, []);

    // On phones the sheet under the map grows once a place or a route is open (to half the window): what is brought
    // into view is placed above that height from the start.
    const room = (): Inset => ({
        l: inset?.l,
        b: inset?.b === undefined ? undefined : Math.max(inset.b, size.h / 2),
    });
    const pinKey = pins.map((p) => p.url).join("|"),
        key = fitKey ?? pinKey;
    const lineKey = line?.length ? `${line[0]}|${line[line.length - 1]}|${line.length}` : "";
    const insetKey = `${inset?.l ?? 0}|${inset?.b ?? 0}`;
    const fitAll = useCallback(
        (animate: boolean, every = false) => {
            const pts: LatLon[] = line?.length
                ? line
                : every
                  ? pins.map((p) => p.geo!)
                  : around && pins.length
                    ? [around, ...pins.slice(0, NEAREST).map((p) => p.geo!)]
                    : together(pins.map((p) => p.geo!));
            if (!size.w) return;
            // Nothing to show yet: where the reader last left the map, else the world.
            if (!pts.length) {
                if (!viewRef.current) setView((remember && savedView()) || { z: 3, cx: 0.5, cy: 0.38 });
                return;
            }
            const v = fit(pts, size.w, size.h, line?.length ? room() : inset);
            if (animate) glide(v, 450);
            else {
                stop();
                setView(v);
            }
        },
        [pinKey, lineKey, insetKey, size.w, size.h, glide],
    ); // eslint-disable-line react-hooks/exhaustive-deps
    // A new route: the map zooms only when the route does not fit on it, or would be a speck.
    useEffect(() => {
        if (!lineKey || !line || !size.w) return;
        touched.current = true;
        const v = viewRef.current,
            r = room();
        if (v) {
            const W = world(v.z),
                pad = 40,
                f = fit(line, size.w, size.h, r);
            const whole = line.every((p) => {
                const x = (nx(p[1]) - v.cx) * W + size.w / 2,
                    y = (ny(p[0]) - v.cy) * W + size.h / 2;
                return x > (r.l ?? 0) + pad && x < size.w - pad && y > pad && y < size.h - (r.b ?? 0) - pad;
            });
            if (whole && f.z - v.z < 1.5) return;
        }
        fitAll(!!v);
    }, [lineKey]); // eslint-disable-line react-hooks/exhaustive-deps
    // The reader's own position, a step of the route or the place a search names: the map goes there, near enough to see it.
    const aimed = useRef(-1e4); // a place the map is already sent to is not panned to as well
    useEffect(() => {
        const cur = viewRef.current;
        if (!focus || !cur) return;
        aimed.current = performance.now();
        held.current = null;
        touched.current = true;
        const z = Math.max(cur.z, 16),
            r = room();
        glide(
            { z, cx: nx(focus[1]) - (r.l ?? 0) / 2 / world(z), cy: ny(focus[0]) + (r.b ?? 0) / 2 / world(z) },
            450,
        );
    }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
    // Until the reader moves the map or picks something, it keeps fitting the results: also when its box settles.
    const fitted = useRef(""),
        drawn = useRef("");
    useEffect(() => {
        if (key && fitted.current !== (fitFor ?? key)) {
            fitted.current = fitFor ?? key;
            touched.current = false;
        }
        const fresh = drawn.current !== key;
        drawn.current = key;
        if (!touched.current || !viewRef.current) fitAll(fresh && !!viewRef.current);
    }, [key, size.w, size.h, insetKey]); // eslint-disable-line react-hooks/exhaustive-deps

    /** The view after zooming to z while the world point under (px, py) stays where it is. */
    const zoomedAt = (v: View, z: number, px: number, py: number): View => {
        z = clampZ(z);
        const dx = px - size.w / 2,
            dy = py - size.h / 2;
        const wx = v.cx + dx / world(v.z),
            wy = v.cy + dy / world(v.z);
        return { z, cx: wx - dx / world(z), cy: wy - dy / world(z) };
    };

    // A picked place goes to the middle of the visible part, at the zoom the map has. It stays there while the sheet
    // under the map changes its height, until the reader moves the map.
    const hasPick = pins.some((p) => p.url === selected),
        picked = useRef<string | null>(null);
    useEffect(() => {
        const v = goal.current ?? viewRef.current,
            p = pins.find((p) => p.url === selected);
        if (!p) {
            picked.current = null;
            return;
        }
        if (!v || !size.w) return;
        const fresh = picked.current !== p.url;
        if (!fresh && held.current !== p.url) return;
        picked.current = held.current = p.url;
        touched.current = true;
        if (fresh && performance.now() - aimed.current < 300) return;
        const W = world(v.z),
            l = inset?.l ?? 0,
            b = inset?.b ?? 0;
        glide(
            { z: v.z, cx: nx(p.geo![1]) - l / 2 / W, cy: ny(p.geo![0]) + (b / 2 - (popup ? 60 : 18)) / W },
            450,
        );
    }, [selected, hasPick, insetKey]); // eslint-disable-line react-hooks/exhaustive-deps

    // A pressed point that the card at the bottom would cover: the map moves up by as much as is missing.
    useEffect(() => {
        const v = viewRef.current;
        if (!drop || !v || !size.h) return;
        const W = world(v.z),
            y = (ny(drop[0]) - v.cy) * W + size.h / 2,
            low = size.h - (inset?.b ?? 0) - dropRoom - 24;
        if (y > low) glide({ ...v, cy: v.cy + (y - low) / W }, 300);
    }, [drop?.[0], drop?.[1], dropRoom, insetKey]); // eslint-disable-line react-hooks/exhaustive-deps

    // The visible centre (beside the panel), told once the map rests.
    useEffect(() => {
        const v = viewRef.current;
        if (!(onRest || remember) || !v || moving || !size.w) return;
        const t = setTimeout(() => {
            if (remember)
                try {
                    localStorage.setItem(
                        VIEW_KEY,
                        JSON.stringify({ z: +v.z.toFixed(2), cx: +v.cx.toFixed(6), cy: +v.cy.toFixed(6) }),
                    );
                } catch {
                    /* storage full or off */
                }
            if (!onRest) return;
            const W = world(v.z);
            onRest([
                latOf(wrap01(v.cy - (inset?.b ?? 0) / 2 / W)),
                wrap01(v.cx + (inset?.l ?? 0) / 2 / W) * 360 - 180,
            ]);
        }, 250);
        return () => clearTimeout(t);
    }, [view, moving, size.w]); // eslint-disable-line react-hooks/exhaustive-deps

    // Pointers: one drags (and flicks), two pinch.
    const ptrs = useRef(new Map<number, { x: number; y: number }>());
    const gesture = useRef<{
        v: View;
        x: number;
        y: number;
        d?: number;
        moved: boolean;
        trail: { x: number; y: number; t: number }[];
    } | null>(null);
    const local = (e: { clientX: number; clientY: number }) => {
        const b = box.current!.getBoundingClientRect();
        return { x: e.clientX - b.left, y: e.clientY - b.top };
    };
    const startGesture = () => {
        const v = viewRef.current;
        if (!v) return;
        const ps = [...ptrs.current.values()];
        const c = ps.length > 1 ? { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 } : ps[0];
        gesture.current = {
            v,
            x: c.x,
            y: c.y,
            d: ps.length > 1 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : undefined,
            moved: false,
            trail: [],
        };
    };
    const tap = useRef(0);
    useEffect(() => () => clearTimeout(tap.current), []);
    const onDown = (e: React.PointerEvent) => {
        clearTimeout(tap.current);
        setPicker(false);
        if (e.button !== 0) return;
        touch();
        box.current!.setPointerCapture(e.pointerId);
        ptrs.current.set(e.pointerId, local(e));
        startGesture();
    };
    const onMove = (e: React.PointerEvent) => {
        if (!ptrs.current.has(e.pointerId)) return;
        ptrs.current.set(e.pointerId, local(e));
        const g = gesture.current;
        if (!g) return;
        const ps = [...ptrs.current.values()];
        const c = ps.length > 1 ? { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 } : ps[0];
        if (Math.hypot(c.x - g.x, c.y - g.y) > 3) g.moved = true;
        let v = { ...g.v, cx: g.v.cx - (c.x - g.x) / world(g.v.z), cy: g.v.cy - (c.y - g.y) / world(g.v.z) };
        if (g.d && ps.length > 1) {
            g.moved = true;
            settleSoon(250);
            v = zoomedAt(
                v,
                g.v.z + Math.log2(Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) / g.d),
                c.x,
                c.y,
            );
        }
        g.trail.push({ x: c.x, y: c.y, t: performance.now() });
        if (g.trail.length > 6) g.trail.shift();
        setView(v);
    };
    const onUp = (e: React.PointerEvent) => {
        if (!ptrs.current.delete(e.pointerId)) return;
        const g = gesture.current;
        if (ptrs.current.size) {
            startGesture();
            return;
        }
        gesture.current = null;
        if (!g) return;
        if (!g.moved && e.target === e.currentTarget) {
            // A tap on the map itself closes the open place; with none open it asks what is there, once it is clear
            // that no second press (a zoom) follows.
            if (selected) {
                onPick?.(null);
                return;
            }
            const v = viewRef.current,
                W = v ? world(v.z) : 0;
            if (v && onTap && e.type === "pointerup") {
                const at: LatLon = [
                    latOf(wrap01(v.cy + (g.y - size.h / 2) / W)),
                    wrap01(v.cx + (g.x - size.w / 2) / W) * 360 - 180,
                ];
                tap.current = window.setTimeout(() => onTap(at), 260);
            }
            return;
        }
        // Flick: keep moving with the release speed, slowing down.
        const a = g.trail[0],
            b = g.trail[g.trail.length - 1];
        if (!a || !b || b.t - a.t <= 0 || performance.now() - b.t > 60) return;
        let vx = (b.x - a.x) / (b.t - a.t),
            vy = (b.y - a.y) / (b.t - a.t),
            last = performance.now();
        const step = (now: number) => {
            const dt = now - last;
            last = now;
            const f = 0.995 ** dt;
            vx *= f;
            vy *= f;
            const v = viewRef.current;
            if (!v) return;
            setView({ ...v, cx: v.cx - (vx * dt) / world(v.z), cy: v.cy - (vy * dt) / world(v.z) });
            if (Math.hypot(vx, vy) > 0.02) anim.current = requestAnimationFrame(step);
        };
        anim.current = requestAnimationFrame(step);
    };

    // Wheel and trackpad pinch zoom around the pointer. A non-passive listener, so the page does not scroll.
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const wheel = (e: WheelEvent) => {
            const v = viewRef.current;
            if (!v) return;
            e.preventDefault();
            touch();
            const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
            const { x, y } = local(e);
            setView(zoomedAt(v, v.z - d * (e.ctrlKey ? 0.012 : 0.004), x, y));
            settleSoon();
        };
        el.addEventListener("wheel", wheel, { passive: false });
        return () => el.removeEventListener("wheel", wheel);
    }); // fresh closure each render: zoomedAt reads the current size

    const zoomBy = (d: number, at?: { x: number; y: number }) => {
        const v = viewRef.current;
        if (!v) return;
        touched.current = true;
        glide(
            zoomedAt(
                v,
                Math.round(v.z + d),
                at?.x ?? (size.w + (inset?.l ?? 0)) / 2,
                at?.y ?? (size.h - (inset?.b ?? 0)) / 2,
            ),
            260,
        );
    };

    const v = view;
    const ready = !!v && size.w > 0;
    const W = v ? world(v.z) : 0;
    const left = v ? v.cx * W - size.w / 2 : 0,
        top = v ? v.cy * W - size.h / 2 : 0;

    /** Tiles of zoom level tz covering the view, `only` limits them to ones already loaded. */
    const layer = (tz: number, only: boolean) => {
        if (!v || tz < 0 || tz > MAX_Z) return [];
        const n = 2 ** tz,
            ts = W / n,
            out: { k: string; src: string; x: number; y: number; s: number }[] = [];
        for (let ty = Math.floor(top / ts); ty <= Math.floor((top + size.h) / ts); ty++) {
            if (ty < 0 || ty >= n) continue;
            for (let tx = Math.floor(left / ts); tx <= Math.floor((left + size.w) / ts); tx++) {
                const q = [style === "sat" && "l=sat", tor && "tor=1"].filter(Boolean).join("&");
                const src = `/tile/${tz}/${((tx % n) + n) % n}/${ty}.${style === "sat" ? "jpg" : "png"}${q ? "?" + q : ""}`;
                if (only && !loaded.has(src)) continue;
                out.push({ k: `${tz}/${tx}/${ty}`, src, x: tx * ts - left, y: ty * ts - top, s: ts });
            }
        }
        return out;
    };
    const tz = v ? Math.max(0, Math.min(style === "sat" ? satMax : MAX_Z, Math.round(v.z))) : 0;
    // Under the current level: coarser tiles already here (and finer ones, after zooming out).
    const under =
        ready && !vec ? [tz - 4, tz - 3, tz - 2, tz - 1, tz + 1].flatMap((z) => layer(z, true)) : [];
    const tiles = ready && !vec ? layer(tz, moving) : [];
    const sel = pins.find((p) => p.url === selected);
    const low = inset?.b && inset.b + (drop ? dropRoom - 12 : 0); // scale and credits stay over the sheet and the card
    const bar = v ? scaleBar((40075016.686 * Math.cos((latOf(wrap01(v.cy)) * Math.PI) / 180)) / W) : null;
    const px = (p: LatLon) => ({
        x: (nx(p[1]) - (v?.cx ?? 0)) * W + size.w / 2,
        y: (ny(p[0]) - (v?.cy ?? 0)) * W + size.h / 2,
    });
    const at = (r: Result) => px(r.geo!);
    // A route as one SVG path, projected for this view; points closer than a pixel are skipped.
    const toPath = (pts?: LatLon[] | null) => {
        let d = "";
        if (!ready || !pts || pts.length < 2) return d;
        let lx = Infinity,
            ly = Infinity;
        pts.forEach((p, i) => {
            const q = px(p);
            if (i && i < pts.length - 1 && Math.abs(q.x - lx) < 1 && Math.abs(q.y - ly) < 1) return;
            d += `${d ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
            lx = q.x;
            ly = q.y;
        });
        return d;
    };
    const path = toPath(line);
    // Arrow heads along a drive, every 90px, in the direction of travel (not while zooming: they would slide).
    const arrows: { x: number; y: number; a: number }[] = [];
    if (path && mode === "car" && !moving) {
        let left = 60,
            a = px(line![0]);
        for (const p of line!.slice(1)) {
            const b = px(p),
                d = Math.hypot(b.x - a.x, b.y - a.y);
            const seen =
                Math.max(a.x, b.x) > 0 &&
                Math.min(a.x, b.x) < size.w &&
                Math.max(a.y, b.y) > 0 &&
                Math.min(a.y, b.y) < size.h;
            if (!seen) left = (((left - d) % 90) + 90) % 90;
            else {
                let at = left;
                // Only on a piece long enough for its direction to be the line's; one due on a short piece waits for the next.
                if (d < 6) {
                    left = Math.max(0, left - d);
                    a = b;
                    continue;
                }
                for (; at <= d; at += 90)
                    arrows.push({
                        x: a.x + ((b.x - a.x) * at) / d,
                        y: a.y + ((b.y - a.y) * at) / d,
                        a: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
                    });
                left = at - d;
            }
            a = b;
        }
    }
    // From the point asked for to where the road starts, when they are apart: small grey dots.
    const links = path
        ? (
              [
                  [ends?.from, line![0]],
                  [line![line!.length - 1], ends?.to],
              ] as const
          ).flatMap(([p, q]) => {
              if (!p || !q) return [];
              const a = px(p),
                  b = px(q);
              return Math.hypot(a.x - b.x, a.y - b.y) > 14
                  ? [`M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`]
                  : [];
          })
        : [];
    const altPaths = path ? (alts ?? []).map((a, i) => ({ i, d: toPath(a) })).filter((x) => x.d) : [];

    // Pins grouped on screen: the picked one, the hovered one, then the results in order each take their
    // place; a pin closer than 30px to one already placed joins it.
    const groups: { head: Result; more: Result[]; p: { x: number; y: number } }[] = [];
    if (ready) {
        const order = [...pins].sort(
            (a, b) =>
                Number(b.url === selected) - Number(a.url === selected) ||
                Number(b.url === hovered) - Number(a.url === hovered),
        );
        for (const r of order) {
            const p = at(r);
            if (p.x < -60 || p.y < -60 || p.x > size.w + 60 || p.y > size.h + 60) continue;
            const g =
                r.url === selected
                    ? undefined
                    : groups.find(
                          (g) => g.head.url !== selected && Math.hypot(g.p.x - p.x, g.p.y - p.y) < 30,
                      );
            if (g) g.more.push(r);
            else groups.push({ head: r, more: [], p });
        }
    }
    // The base map's own places, as smaller pins under the results: not on a route, not where a result
    // already is, and only at street level.
    const names = new Set(pins.map((r) => r.title.toLocaleLowerCase()));
    // Names on the base map: pins stay off the towns' while the view is wide, and no pin's name runs over any of them.
    const nameBoxes =
        ready && !path && v && v.z - 1 >= FAR_Z
            ? placeNames.map((n) => {
                  const p = px([n.lat, n.lon]),
                      w = Math.min(n.chars * (n.town ? 8.6 : 6.4), n.town ? 130 : 90) / 2,
                      h = n.town ? 9 : 7;
                  return { x0: p.x - w, y0: p.y - h, x1: p.x + w, y1: p.y + h, town: n.town };
              })
            : [];
    // The base map's places, the best known first; one too close to a better one waits for a deeper zoom.
    const poiPins: { q: Poi; p: { x: number; y: number } }[] = [];
    if (ready && !path && v && v.z - 1 >= FAR_Z) {
        const wide = v.z - 1 < POI_Z - 1,
            gap = v.z - 1 < FAR_Z + 1 ? 42 : wide ? 34 : v.z - 1 < POI_Z + 1.5 ? 27 : 24,
            had = new Set<string>();
        for (const q of [...farPois, ...(v.z - 1 >= POI_Z - 1.5 ? pois : [])]) {
            if (poiPins.length >= 170) break;
            const p = px([q.lat, q.lon]),
                low = q.name.toLocaleLowerCase();
            if (
                p.x < -60 ||
                p.y < -60 ||
                p.x > size.w + 60 ||
                p.y > size.h + 60 ||
                names.has(low) ||
                had.has(q.key) ||
                had.has(low)
            )
                continue;
            if (
                groups.some((g) => Math.hypot(g.p.x - p.x, g.p.y - p.y) < 26) ||
                poiPins.some((o) => Math.hypot(o.p.x - p.x, o.p.y - p.y) < gap)
            )
                continue;
            if (
                wide &&
                nameBoxes.some(
                    (b) => b.town && p.x > b.x0 - 9 && p.x < b.x1 + 9 && p.y > b.y0 - 9 && p.y < b.y1 + 9,
                )
            )
                continue;
            had.add(q.key);
            if ((q.score ?? 0) > 5) had.add(low); // a famous place is often mapped twice, as a building and as a museum
            poiPins.push({ q, p });
        }
    }
    // Names beside the pins (right, else left) where they fit: the results' first, then the base map's.
    const labels = new Map<string, { text: string; side: "r" | "l" | "b" }>();
    {
        const boxes: { x0: number; y0: number; x1: number; y1: number }[] = [
            ...groups.map((g) =>
                g.head.url === selected
                    ? { x0: g.p.x - 24, y0: g.p.y - 58, x1: g.p.x + 24, y1: g.p.y + 8 }
                    : { x0: g.p.x - 16, y0: g.p.y - 16, x1: g.p.x + 16, y1: g.p.y + 16 },
            ),
            ...poiPins.map(({ p }) => ({ x0: p.x - 11, y0: p.y - 11, x1: p.x + 11, y1: p.y + 11 })),
            ...nameBoxes,
        ];
        const free = (b: { x0: number; y0: number; x1: number; y1: number }) =>
            !boxes.some((o) => o.x0 < b.x1 && b.x0 < o.x1 && o.y0 < b.y1 && b.y0 < o.y1);
        const place = (key: string, text: string, x: number, y: number, r: number, below: boolean) => {
            const w = Math.min(140, text.length * 6.6 + 4);
            const tries: ["r" | "l" | "b", { x0: number; y0: number; x1: number; y1: number }][] = below
                ? [["b", { x0: x - w / 2, y0: y + 10, x1: x + w / 2, y1: y + 26 }]]
                : [
                      ["r", { x0: x + r + 3, y0: y - 8, x1: x + r + 3 + w, y1: y + 8 }],
                      ["l", { x0: x - r - 3 - w, y0: y - 8, x1: x - r - 3, y1: y + 8 }],
                  ];
            for (const [side, b] of tries)
                if (free(b)) {
                    boxes.push(b);
                    labels.set(key, { text, side });
                    return;
                }
        };
        for (const g of groups)
            place(
                g.head.url,
                g.more.length ? `${g.head.title} ${T("+{n} tane daha", { n: g.more.length })}` : g.head.title,
                g.p.x,
                g.p.y,
                15,
                g.head.url === selected,
            );
        for (const { q, p } of poiPins) place("poi:" + q.key, q.name, p.x, p.y, 11, false);
    }
    const zoomTo = (rs: Result[]) => {
        touched.current = true;
        const f = fit(
            rs.map((r) => r.geo!),
            size.w,
            size.h,
            inset,
        );
        const cur = viewRef.current;
        glide(cur && f.z <= cur.z ? { ...f, z: Math.min(MAX_Z, cur.z + 2) } : f, 400);
    };

    const ctl =
        "grid size-9 place-items-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand";
    return (
        <div
            ref={box}
            data-map
            role="application"
            aria-label={T("Harita")}
            tabIndex={0}
            className={cn(
                "relative isolate cursor-grab touch-none select-none overflow-clip bg-[#f6f6f7] outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-brand",
                className,
            )}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onDoubleClick={(e) => {
                clearTimeout(tap.current);
                if (e.target === e.currentTarget || (e.target as Element).tagName === "IMG")
                    zoomBy(1, local(e));
            }}
            onKeyDown={(e) => {
                const cur = viewRef.current;
                if (!cur) return;
                const s = 120 / world(cur.z),
                    m: Record<string, [number, number]> = {
                        ArrowLeft: [-s, 0],
                        ArrowRight: [s, 0],
                        ArrowUp: [0, -s],
                        ArrowDown: [0, s],
                    };
                if (m[e.key]) {
                    e.preventDefault();
                    touched.current = true;
                    held.current = null;
                    glide({ ...cur, cx: cur.cx + m[e.key][0], cy: cur.cy + m[e.key][1] }, 180);
                } else if (e.key === "+" || e.key === "=") zoomBy(1);
                else if (e.key === "-") zoomBy(-1);
                else if (e.key === "Escape" && selected) onPick?.(null);
            }}
        >
            {/* Tiles, toned for the style and the theme. */}
            {vec && (
                <VectorLayer
                    view={v}
                    lang={lang}
                    schema={vector!.schema}
                    max={vector!.max}
                    tor={!!tor}
                    onFail={() => setGlFailed(true)}
                    onPois={
                        onPoi
                            ? (p, n) => {
                                  setPois(p);
                                  setPlaceNames(n);
                              }
                            : undefined
                    }
                />
            )}
            <div className={cn("pointer-events-none absolute inset-0", TONE[style])}>
                {[...under, ...tiles].map((t, i) => (
                    <img
                        key={(i < under.length ? "u" : "t") + t.k}
                        src={t.src}
                        alt=""
                        draggable={false}
                        onLoad={() => {
                            if (!loaded.has(t.src)) {
                                loaded.add(t.src);
                                if (i >= under.length) bump((n) => n + 1);
                            }
                        }}
                        className="absolute max-w-none"
                        style={{ left: t.x, top: t.y, width: t.s + 0.5, height: t.s + 0.5 }}
                    />
                ))}
            </div>

            {/* The route, each way of travel with its own line, all edged in the page colour: a drive is a solid line
          with arrow heads, a ride a line with a dashed lane in it, a walk a row of dots. The other ways are
          grey under it, pressable. */}
            {path && (
                <svg
                    aria-hidden
                    data-route={mode}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none absolute inset-0 z-[5] size-full overflow-visible"
                >
                    {altPaths.map(({ i, d }) => (
                        <g
                            key={i}
                            className="pointer-events-auto cursor-pointer"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => onAlt?.(i)}
                        >
                            <path d={d} stroke="transparent" strokeWidth={22} />
                            <path d={d} strokeWidth={8} className={EDGE} />
                            <path d={d} strokeWidth={4.5} className="stroke-[#a3aab1]" />
                        </g>
                    ))}
                    {links.map((d) => (
                        <g key={d}>
                            <path d={d} strokeWidth={6.5} strokeDasharray="0 9" className={EDGE} />
                            <path d={d} strokeWidth={4} strokeDasharray="0 9" className="stroke-[#8e959c]" />
                        </g>
                    ))}
                    {legs ? (
                        <>
                            {legs
                                .map((l, i) => ({ l, i, d: toPath(l.line) }))
                                .filter((x) => x.d)
                                .sort((a, b) => +(b.l.kind === "walk") - +(a.l.kind === "walk"))
                                .map(({ l, i, d }) =>
                                    l.kind === "walk" ? (
                                        <g key={i}>
                                            <path
                                                d={d}
                                                strokeWidth={9}
                                                strokeDasharray="0 10"
                                                className={EDGE}
                                            />
                                            <path
                                                d={d}
                                                strokeWidth={5.5}
                                                strokeDasharray="0 10"
                                                className="stroke-[#6b727a]"
                                            />
                                        </g>
                                    ) : (
                                        <g key={i}>
                                            <path d={d} strokeWidth={10.5} className={EDGE} />
                                            <path d={d} strokeWidth={7} stroke={l.color ?? LEG_HUE[l.kind]} />
                                        </g>
                                    ),
                                )}
                            {/* Where to get on and off. */}
                            {legs
                                .filter((l) => l.kind !== "walk")
                                .flatMap((l, i) =>
                                    [l.from, l.to].map((s, n) => {
                                        const q = px(s.at);
                                        return (
                                            <circle
                                                key={`${i}-${n}`}
                                                cx={q.x}
                                                cy={q.y}
                                                r={5}
                                                strokeWidth={3}
                                                fill="#fff"
                                                stroke={l.color ?? LEG_HUE[l.kind]}
                                            />
                                        );
                                    }),
                                )}
                        </>
                    ) : mode === "foot" ? (
                        <>
                            <path d={path} strokeWidth={11} strokeDasharray="0 13" className={EDGE} />
                            <path
                                d={path}
                                strokeWidth={7.5}
                                strokeDasharray="0 13"
                                className="stroke-brand"
                            />
                        </>
                    ) : (
                        <>
                            <path d={path} strokeWidth={mode === "bike" ? 10.5 : 11} className={EDGE} />
                            <path d={path} strokeWidth={mode === "bike" ? 7 : 7.5} className="stroke-brand" />
                            {mode === "bike" && (
                                <path
                                    d={path}
                                    strokeWidth={1.75}
                                    strokeDasharray="7 8"
                                    className="stroke-brand-ink"
                                />
                            )}
                            {arrows.map((p, i) => (
                                <path
                                    key={i}
                                    d="M-1.8-2.9 1.4 0-1.8 2.9"
                                    strokeWidth={2}
                                    transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.a.toFixed(0)})`}
                                    className="stroke-brand-ink"
                                />
                            ))}
                        </>
                    )}
                </svg>
            )}
            {/* Start: a white dot ringed in the accent. End: a red balloon with a flag, unless a result pin is there. */}
            {ready &&
                ends?.from &&
                (() => {
                    const p = px(ends.from);
                    return (
                        <span
                            aria-hidden
                            className="absolute z-[6] size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[4px] border-brand bg-white shadow-[0_1px_4px_rgb(0_0_0/0.35)]"
                            style={{ left: p.x, top: p.y }}
                        />
                    );
                })()}
            {ready &&
                ends?.to &&
                !pins.some((r) => r.geo && r.geo[0] === ends.to![0] && r.geo[1] === ends.to![1]) &&
                (() => {
                    const p = px(ends.to);
                    return (
                        <span
                            aria-hidden
                            className="absolute z-[6] grid size-9 place-items-center rounded-full rounded-bl-none border-[2.5px] border-white bg-[#e0574f] text-white shadow-[0_2px_8px_rgb(0_0_0/0.3)] [transform:translate(-50%,calc(-100%-4px))_rotate(-45deg)]"
                            style={{ left: p.x, top: p.y }}
                        >
                            <Flag className="size-4 rotate-45" strokeWidth={2.5} />
                        </span>
                    );
                })()}

            {ready &&
                me &&
                (() => {
                    const p = px(me);
                    return (
                        <span
                            aria-label={T("Konumun")}
                            className="absolute z-[7] size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-[#3b82f6] shadow-[0_0_0_6px_rgb(59_130_246/0.18)]"
                            style={{ left: p.x, top: p.y }}
                        />
                    );
                })()}

            {/* The base map's places: small round pins in their kind's hue, the name beside in the same hue. */}
            {poiPins.map(({ q, p }) => {
                const k = kindOf(q.type),
                    Icon = KIND_ICON[k],
                    hue = KIND_HUE[k] ?? "#8e8e93",
                    label = labels.get("poi:" + q.key);
                return (
                    <div key={q.key} className="absolute z-[8]" style={{ left: p.x, top: p.y }}>
                        <button
                            type="button"
                            aria-label={q.name}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => onPoi?.(q)}
                            style={{ backgroundColor: hue }}
                            className="absolute grid size-[22px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[1.5px] border-white text-white shadow-[0_1px_3px_rgb(0_0_0/0.3)] transition-[width,height] hover:size-[26px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                            <Icon aria-hidden className="size-3" strokeWidth={2.5} />
                        </button>
                        {label && <Label text={label.text} side={label.side} r={11} color={deeper(hue)} />}
                    </div>
                );
            })}

            {/* Results: a round pin in the kind's hue with a white glyph and a white ring, the name beside it;
          pins that would overlap fold into the first one (a count), which zooms in on them when pressed.
          The picked one is a balloon with its name under it. */}
            {ready &&
                groups.map(({ head: r, more, p }) => {
                    const on = r.url === selected,
                        hot = r.url === hovered,
                        end =
                            !!path &&
                            [ends?.from, ends?.to].some((p) => p && p[0] === r.geo![0] && p[1] === r.geo![1]),
                        dim = (!!path || !!selected) && !on && !hot && !end;
                    const k = kindOf((r as Result & { place?: { type?: string } }).place?.type);
                    const Icon = KIND_ICON[k],
                        hue = KIND_HUE[k];
                    const label = labels.get(r.url);
                    return (
                        <div
                            key={r.url}
                            className={cn("absolute", on ? "z-20" : hot ? "z-[12]" : "z-10")}
                            style={{ left: p.x, top: p.y, opacity: dim ? 0.55 : undefined }}
                        >
                            <button
                                type="button"
                                aria-label={more.length ? `${r.title} +${more.length}` : r.title}
                                aria-pressed={on}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() =>
                                    more.length && !on ? zoomTo([r, ...more]) : onPick?.(on ? null : r)
                                }
                                style={hue ? { backgroundColor: hue } : undefined}
                                className={cn(
                                    "absolute grid place-items-center border-2 border-white shadow-[0_1px_4px_rgb(0_0_0/0.3)] transition-[width,height] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                    hue ? "text-white" : "bg-brand text-brand-ink",
                                    on
                                        ? "size-12 rounded-full rounded-bl-none border-[3px] shadow-[0_3px_10px_rgb(0_0_0/0.3)] [transform:translate(-50%,calc(-100%-6px))_rotate(-45deg)]"
                                        : cn(
                                              "rounded-full [transform:translate(-50%,-50%)]",
                                              hot ? "size-[34px]" : "size-[30px]",
                                          ),
                                )}
                            >
                                <Icon
                                    aria-hidden
                                    className={cn(on ? "size-[22px] rotate-45" : "size-4")}
                                    strokeWidth={2.25}
                                />
                                {more.length > 0 && !on && (
                                    <span
                                        aria-hidden
                                        className="absolute -right-2 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full border-[1.5px] border-white bg-foreground px-1 text-[10.5px] font-semibold tabular-nums text-background shadow-sm"
                                    >
                                        {more.length + 1}
                                    </span>
                                )}
                            </button>
                            {label && (
                                <Label
                                    text={label.text}
                                    side={label.side}
                                    r={15}
                                    color={hue && deeper(hue)}
                                />
                            )}
                        </div>
                    );
                })}

            {/* The picked place: a ring on the ground under its pin. */}
            {ready &&
                sel &&
                (() => {
                    const p = at(sel),
                        hue = KIND_HUE[kindOf((sel as Result & { place?: { type?: string } }).place?.type)];
                    return (
                        <span
                            aria-hidden
                            className={cn(
                                "absolute z-[15] size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow",
                                !hue && "bg-brand",
                            )}
                            style={{ left: p.x, top: p.y, backgroundColor: hue }}
                        />
                    );
                })()}

            {/* A point pressed on the bare map. */}
            {ready &&
                drop &&
                (() => {
                    const p = px(drop);
                    return (
                        <span aria-hidden data-drop className="absolute z-20" style={{ left: p.x, top: p.y }}>
                            <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#ea4335] shadow" />
                            <span className="absolute grid size-9 place-items-center rounded-full rounded-bl-none border-[2.5px] border-white bg-[#ea4335] shadow-[0_2px_8px_rgb(0_0_0/0.3)] [transform:translate(-50%,calc(-100%-6px))_rotate(-45deg)]">
                                <span className="size-2.5 rounded-full bg-white" />
                            </span>
                        </span>
                    );
                })()}

            {/* The picked place, in a card over its pin. */}
            {ready &&
                sel &&
                popup &&
                (() => {
                    const p = at(sel);
                    const w = Math.min(300, size.w - 24),
                        x = Math.max(12 + w / 2, Math.min(size.w - 12 - w / 2, p.x));
                    return (
                        <div
                            role="dialog"
                            aria-label={sel.title}
                            onPointerDown={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                            className="absolute z-30 cursor-auto select-text rounded-2xl border bg-card p-4 pr-10 text-left shadow-lg [transform:translate(-50%,calc(-100%-52px))]"
                            style={{ left: x, top: p.y, width: w }}
                        >
                            <button
                                type="button"
                                aria-label={T("Kapat")}
                                onClick={() => onPick?.(null)}
                                className="absolute right-2 top-2 grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            >
                                <X className="size-4" />
                            </button>
                            {popup(sel)}
                        </div>
                    );
                })()}

            <div
                className="absolute right-3 top-3 z-40 flex flex-col overflow-hidden rounded-xl border bg-card shadow-sm"
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
            >
                <button
                    type="button"
                    aria-label={T("Yakınlaştır")}
                    title={T("Yakınlaştır")}
                    onClick={() => zoomBy(1)}
                    disabled={!!v && v.z >= MAX_Z}
                    className={cn(ctl, "disabled:opacity-40")}
                >
                    <Plus className="size-4" />
                </button>
                <button
                    type="button"
                    aria-label={T("Uzaklaştır")}
                    title={T("Uzaklaştır")}
                    onClick={() => zoomBy(-1)}
                    disabled={!!v && v.z <= MIN_Z}
                    className={cn(ctl, "border-t disabled:opacity-40")}
                >
                    <Minus className="size-4" />
                </button>
                {(pins.length > 1 || !!path) && (
                    <button
                        type="button"
                        aria-label={path ? T("Rotanın tamamını göster") : T("Tüm yerleri göster")}
                        title={path ? T("Rotanın tamamını göster") : T("Tüm yerleri göster")}
                        onClick={() => {
                            touched.current = true;
                            fitAll(true, true);
                        }}
                        className={cn(ctl, "border-t")}
                    >
                        <Focus className="size-4" />
                    </button>
                )}
                {onLocate && (
                    <button
                        type="button"
                        aria-label={T("Konumumu göster")}
                        title={T("Konumumu göster")}
                        onClick={onLocate}
                        className={cn(ctl, "border-t", me && "text-brand-text")}
                    >
                        {locating ? (
                            <Loader2 className="size-4 animate-spin" />
                        ) : (
                            <LocateFixed className="size-4" />
                        )}
                    </button>
                )}
                {onStyle && styles && styles.length > 1 && (
                    <button
                        type="button"
                        aria-label={T("Harita stili")}
                        title={T("Harita stili")}
                        aria-expanded={picker}
                        onClick={() => setPicker((o) => !o)}
                        className={cn(ctl, "border-t", picker && "text-foreground")}
                    >
                        <Layers className="size-4" />
                    </button>
                )}
            </div>
            {picker && onStyle && styles && (
                <div
                    role="menu"
                    aria-label={T("Harita stili")}
                    className="absolute right-[60px] top-3 z-40 w-40 rounded-xl border bg-popover p-1 shadow-lg"
                    onPointerDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                >
                    {styles.map((s) => (
                        <button
                            key={s}
                            type="button"
                            role="menuitemradio"
                            aria-checked={s === style}
                            onClick={() => {
                                onStyle(s);
                                setPicker(false);
                            }}
                            className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] transition-colors hover:bg-accent"
                        >
                            <span
                                aria-hidden
                                className={cn(
                                    "size-5 shrink-0 rounded-md border",
                                    s === "std"
                                        ? "bg-[#f2efe9]"
                                        : s === "sade"
                                          ? "bg-[#92d8ee]"
                                          : "bg-[#3d5a3a]",
                                )}
                            />
                            <span className="flex-1">{T(STYLE_NAMES[s])}</span>
                            {s === style && <Check className="size-4 text-brand-text" />}
                        </button>
                    ))}
                </div>
            )}

            {/* Bottom left: the "Encriva Maps" mark, as maps sign their own tiles. A white outline keeps it readable on any tile. */}
            <span
                aria-label="Encriva Maps"
                className="pointer-events-none absolute bottom-2 left-3 z-10 inline-flex items-center gap-1.5 font-display text-[15px] font-semibold leading-none tracking-[-0.01em] text-[#3c4043] [text-shadow:-1.5px_0_#fff,1.5px_0_#fff,0_-1.5px_#fff,0_1.5px_#fff,-1px_-1px_#fff,1px_1px_#fff,-1px_1px_#fff,1px_-1px_#fff]"
                style={{ marginBottom: low, marginLeft: inset?.l }}
            >
                <LogoMark className="size-[1.35em] shrink-0 drop-shadow-[0_0_1.5px_#fff]" />
                <span aria-hidden>
                    Encriva <span className="font-medium text-[#5f6368]">Maps</span>
                </span>
            </span>
            {/* Bottom right: the scale over the credits, outlined in white like the mark. */}
            <div
                className="absolute bottom-0 right-0 z-10 flex flex-col items-end gap-1"
                style={{ marginBottom: low && low + 4 }}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
            >
                {bar && (
                    <div
                        aria-hidden
                        className="pointer-events-none mr-2 border-x-2 border-b-2 border-[#3c4043] px-1 text-right text-[11px] font-medium leading-4 text-[#3c4043] shadow-[0_1px_0_#fff,1px_0_0_#fff,-1px_0_0_#fff] [text-shadow:-1px_0_#fff,1px_0_#fff,0_-1px_#fff,0_1px_#fff]"
                        style={{ width: bar.px }}
                    >
                        {bar.label}
                    </div>
                )}
                <MapCredits style={style} credit={credit} vector={vec ? vector!.credit : null} />
            </div>
        </div>
    );
}
