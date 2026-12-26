// Directions: asked of our own server (POST, nothing in addresses), which asks the routing service.
import { T, TX, num } from "@/lib/i18n";

export type LatLon = [number, number];
export type Mode = "car" | "transit" | "foot" | "bike";
/** When to travel by public transport: `at` is a datetime-local value on the clock of the place (`tz`), empty for now. */
export type When = { kind: "now" | "leave" | "arrive"; at: string; tz?: string };
/** A moment as a datetime-local value in a time zone (the browser's own when not known). */
export function wallClock(d: Date, tz?: string) {
    const f = (timeZone?: string) =>
        new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" })
            .format(d)
            .replace(" ", "T");
    try {
        return f(tz);
    } catch {
        return f();
    }
}
/** The moment a datetime-local value means in a time zone. */
export function fromWallClock(at: string, tz?: string) {
    const want = Date.parse(at + "Z");
    let t = want;
    for (let i = 0; i < 2; i++) t += want - Date.parse(wallClock(new Date(t), tz) + "Z"); // twice: the first step may cross a clock change
    return new Date(t);
}
export type Spot = { name: string; detail?: string; at: LatLon; mine?: boolean };
export type Step = {
    type: string;
    mod?: string;
    exit?: number;
    name: string;
    ref?: string;
    rotary?: string;
    distance: number;
    at: LatLon;
};
export type Stop = { name: string; at: LatLon; time?: string; track?: string };
/** A part of a public transport journey: a walk, or a ride on one line. */
export type Leg = {
    kind: "walk" | "bus" | "metro" | "tram" | "rail" | "ferry" | "cable" | "plane" | "other";
    duration: number;
    line: LatLon[];
    from: Stop;
    to: Stop;
    distance?: number;
    name?: string;
    color?: string;
    ink?: string;
    headsign?: string;
    agency?: string;
    live?: boolean;
    stops?: Stop[];
};
/** Public transport routes have `legs`, times (ISO, shown in `tz`), and the next departures of the same lines. */
export type Route = {
    distance: number;
    duration: number;
    line: LatLon[];
    steps: Step[];
    alts?: Route[];
    legs?: Leg[];
    start?: string;
    end?: string;
    tz?: string;
    transfers?: number;
    next?: string[];
};

const post = (url: string, body: unknown, signal?: AbortSignal) =>
    fetch(url, {
        method: "POST",
        credentials: "omit",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
    });

export async function findRoute(
    from: LatLon,
    to: LatLon,
    mode: Mode,
    tor: boolean,
    signal?: AbortSignal,
    when?: When,
    onZone?: (tz: string) => void,
): Promise<Route | "none" | "down"> {
    try {
        const time =
            mode === "transit" && when?.at
                ? { time: fromWallClock(when.at, when.tz).toISOString(), arrive: when.kind === "arrive" }
                : {};
        const r = await post("/api/route", { from, to, mode, ...time, ...(tor && { tor: true }) }, signal);
        const j = await r.json();
        if (!r.ok) return "down";
        if (mode === "transit" && j.tz) onZone?.(j.tz);
        return j.error ? "none" : j;
    } catch (e) {
        if ((e as Error).name === "AbortError") throw e;
        return "down";
    }
}

export async function findPlaces(
    q: string,
    lang: string,
    near: LatLon | undefined,
    tor: boolean,
    signal?: AbortSignal,
): Promise<Spot[]> {
    const r = await post(
        "/api/geocode",
        { q, lang, ...(near && { near }), ...(tor && { tor: true }) },
        signal,
    );
    return r.ok ? r.json() : [];
}

/** What is at a point of the map: its name and address, and the OpenStreetMap place when one is right there. */
export type Here = { name: string; detail: string; osm?: string; type?: string; at?: LatLon };
export async function whatIsAt(
    at: LatLon,
    lang: string,
    tor: boolean,
    signal?: AbortSignal,
): Promise<Here | null> {
    const r = await post("/api/reverse", { at, lang, ...(tor && { tor: true }) }, signal);
    const j = await r.json();
    return r.ok && !j.none && !j.error ? j : null;
}

/** The browser's own position. It goes to our server only as the start of a route. */
export const myPlace = () =>
    new Promise<LatLon>((ok, fail) => {
        if (!navigator.geolocation) return fail(new Error("no geolocation"));
        navigator.geolocation.getCurrentPosition((p) => ok([p.coords.latitude, p.coords.longitude]), fail, {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 60000,
        });
    });

export const distanceText = (m: number) =>
    m >= 1000
        ? `${num(m / 1000, { maximumFractionDigits: m >= 10000 ? 0 : 1 })} km`
        : `${num(Math.max(10, Math.round(m / 10) * 10))} m`;
export function durationText(s: number) {
    const min = Math.max(1, Math.round(s / 60));
    if (min < 60) return T("{n} dk", { n: min });
    const h = Math.floor(min / 60),
        m = min % 60;
    return m ? T("{h} sa {m} dk", { h, m }) : T("{h} sa", { h });
}

const TURN: Record<string, string> = {
    left: TX("Sola dön"),
    right: TX("Sağa dön"),
    "slight left": TX("Hafif sola dön"),
    "slight right": TX("Hafif sağa dön"),
    "sharp left": TX("Keskin sola dön"),
    "sharp right": TX("Keskin sağa dön"),
    straight: TX("Düz devam et"),
    uturn: TX("U dönüşü yap"),
};
const SIDE: Record<string, string> = {
    left: TX("sola"),
    right: TX("sağa"),
    "slight left": TX("sola"),
    "slight right": TX("sağa"),
    "sharp left": TX("sola"),
    "sharp right": TX("sağa"),
    straight: TX("düz"),
    uturn: TX("geri"),
};

/** One line of the turn-by-turn list, in the interface language. */
export function stepText(s: Step): { text: string; road?: string } {
    const road = s.name || s.ref || undefined,
        side = s.mod ? T(SIDE[s.mod] ?? "düz") : "";
    let text: string;
    switch (s.type) {
        case "depart":
            text = T("Yola çık");
            break;
        case "arrive":
            text = T("Varış noktasına ulaştın");
            return { text };
        case "roundabout":
        case "rotary":
        case "roundabout turn":
        case "exit roundabout":
        case "exit rotary":
            text = s.exit ? T("Dönel kavşakta {n}. çıkıştan çık", { n: s.exit }) : T("Dönel kavşağa gir");
            break;
        case "fork":
            text = T("Çatalda {side} ilerle", { side });
            break;
        case "end of road":
            text = T("Yolun sonunda {side} dön", { side });
            break;
        case "merge":
            text = T("Yola katıl");
            break;
        case "on ramp":
            text = T("Bağlantı yoluna gir");
            break;
        case "off ramp":
            text = T("Bağlantı yolundan çık");
            break;
        case "new name":
        case "continue":
            text = s.mod && s.mod !== "straight" ? T(TURN[s.mod] ?? "Düz devam et") : T("Düz devam et");
            break;
        default:
            text = T(TURN[s.mod ?? "straight"] ?? "Düz devam et");
    }
    return { text, road };
}
