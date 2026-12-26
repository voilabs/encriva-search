// What the maps tab works out about places on its own, in the browser: which one a search names,
// what kind of place each is (for its icon), whether it is open now, how far it is.
import type { Result } from "@/lib/search";

/** Names compared loosely: case, accents of punctuation and "(İstanbul)" asides do not count. */
export const norm = (x: string) =>
    x
        .toLocaleLowerCase("tr")
        .replace(/\([^)]*\)/g, " ")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();

/**
 * The place a search clearly names, to open at once: the only result (when its name is in the search), or a first result whose name
 * is the query (give or take a district or a few letters) while no other result is called that too.
 * Generic searches ("benzin", "kadıköy kafe": a kind of place) name no place, so none is opened.
 */
// Words that ask for a kind of place, not one place: a search with one of them opens nothing, even
// when a café happens to be called "Kadıköy Kafe".
const GENERIC = new Set(
    (
        "kafe cafe kahve kahveci restoran restaurant lokanta yemek benzin benzinlik akaryakıt petrol istasyon eczane nöbetçi otel hotel pansiyon hostel " +
        "market süpermarket bakkal bar pub meyhane atm banka hastane klinik okul park otopark durak cami kuaför berber fırın pastane pizza burger döner kebap " +
        "mağaza avm alışveriş sinema spor salonu yakın yakınımda near cafes restaurants"
    ).split(" "),
);

export function autoPick(q: string, results: Result[]): Result | null {
    const geo = results.filter((r) => r.geo);
    if (!geo.length) return null;
    const want = norm(q);
    if (want.split(" ").some((w) => GENERIC.has(w))) return null;
    // A lone result opens only when its name shares a word with the search: "benzin avcılar" finding one
    // bar somewhere else is no answer.
    if (geo.length === 1) {
        const w = new Set(want.split(" ").filter((x) => x.length >= 3));
        return norm(geo[0].title)
            .split(" ")
            .some((x) => w.has(x))
            ? geo[0]
            : null;
    }
    if (want.length < 4) return null;
    const close = (t: string) => {
        const n = norm(t);
        if (!n) return false;
        if (n === want) return true;
        // "galata kulesi beyoğlu" names "Galata Kulesi"; "kadıköy kafe" does not name "Kadıköy" (one word
        // plus a kind of place is a search for places there), nor "galata" "Galata Kulesi Müzesi".
        const words = n.split(" ").length;
        return words >= 2 && want.startsWith(n + " ") && want.split(" ").length - words <= 1;
    };
    const top = geo[0];
    if (!close(top.title)) return null;
    // A chain ("Shell", "Starbucks") has many places with the same name: that is not one place.
    if (geo.slice(1).some((r) => norm(r.title) === norm(top.title))) return null;
    return top;
}

/** Kinds of place with an icon of their own, from OSM's type ("fuel", "fast food", "museum"…). */
export type Kind =
    | "fuel"
    | "cafe"
    | "food"
    | "bar"
    | "museum"
    | "sight"
    | "park"
    | "health"
    | "pharmacy"
    | "school"
    | "hotel"
    | "shop"
    | "worship"
    | "transit"
    | "parking"
    | "bank"
    | "sport"
    | "area"
    | "place";
const KINDS: [Kind, RegExp][] = [
    ["fuel", /^(fuel|charging station)$/],
    ["cafe", /^(cafe|coffee|tea|ice cream|bakery|pastry|confectionery)$/],
    ["food", /^(restaurant|fast food|food court|bbq|kebab|food)$/],
    ["bar", /^(bar|pub|biergarten|nightclub|wine|beer|alcohol shop)$/],
    ["museum", /^(museum|gallery|art gallery|arts centre|theatre|cinema|library)$/],
    [
        "sight",
        /^(attraction|zoo|theme park|aquarium|tower|monument|memorial|castle|viewpoint|ruins|archaeological site|fort|city gate|palace|artwork|landmark|historic)$/,
    ],
    ["park", /^(park|garden|nature reserve|forest|wood|playground|beach|dog park|grass)$/],
    ["health", /^(hospital|clinic|doctors|doctor|dentist|healthcare|veterinary)$/],
    ["pharmacy", /^(pharmacy|chemist)$/],
    ["school", /^(school|university|college|kindergarten)$/],
    ["hotel", /^(hotel|hostel|motel|guest house|apartment|lodging)$/],
    [
        "worship",
        /^(place of worship|mosque|church|synagogue|cathedral|chapel|temple|religion|muslim|christian|jewish|buddhist|shinto|hindu|sikh|taoist)$/,
    ],
    [
        "transit",
        /^(station|bus stop|bus station|bus|railway|subway|tram|ferry|ferry terminal|aerialway|halt|tram stop|subway entrance|aerodrome|airport|platform|stop position|harbor)$/,
    ],
    ["parking", /^(parking|parking space|bicycle parking)$/],
    ["bank", /^(bank|atm|bureau de change)$/],
    ["sport", /^(stadium|sports centre|fitness centre|fitness|pitch|swimming pool|swimming|track|golf)$/],
    [
        "area",
        /^(city|town|village|suburb|neighbourhood|quarter|administrative|county|state|country|province|district|hamlet|residential|road|street|primary|secondary|tertiary|residential area)$/,
    ],
    [
        "shop",
        /^(supermarket|convenience|mall|department store|clothes|shoes|books|electronics|hardware|marketplace|kiosk|butcher|greengrocer|florist|jewelry|mobile phone|furniture|shop|optician|beauty|hairdresser|car|car repair|grocery|clothing store|gift|bag|music|toys|cosmetics|perfumery|stationery|art|antiques|interior decoration|tobacco|variety store|bicycle|sports|outdoor|pet|deli|chocolate|alcohol|beverages|tobacco|nuts|doityourself|tyres|dry cleaning|laundry|tailor)$/,
    ],
];
export const kindOf = (type?: string): Kind => {
    const t = (type ?? "").toLowerCase().replace(/_/g, " ").trim();
    return KINDS.find(([, re]) => re.test(t))?.[0] ?? "place";
};
/** Category chips worth offering for a set of places: kinds with at least two members, most common first. */
export function kindChips(kinds: Kind[]): Kind[] {
    const n = new Map<Kind, number>();
    for (const k of kinds) if (k !== "place" && k !== "area") n.set(k, (n.get(k) ?? 0) + 1);
    return [...n]
        .filter(([, c]) => c >= 2)
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k)
        .slice(0, 4);
}

// ---- Opening hours (the common part of OSM's opening_hours: days, times, "off", "24/7") ----
export const DAY = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const dayIdx = (d: Date) => (d.getDay() + 6) % 7; // Monday 0
const mins = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
};

function daysOf(spec: string): Set<number> | null {
    const out = new Set<number>();
    for (const part of spec.split(",")) {
        const m = /^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/.exec(part.trim());
        if (!m) return null;
        const a = DAY.indexOf(m[1]),
            b = m[2] ? DAY.indexOf(m[2]) : a;
        for (let i = a; ; i = (i + 1) % 7) {
            out.add(i);
            if (i === b) break;
        }
    }
    return out;
}

/**
 * Open at `now`? true / false, or null when the hours say something this does not read (public
 * holidays, months, "sunset"): then nothing is claimed. Later rules win for the days they name.
 */
export function openNow(hours: string | undefined, now = new Date()): boolean | null {
    const h = hours?.trim();
    if (!h) return null;
    if (h === "24/7") return true;
    const today = dayIdx(now),
        yest = (today + 6) % 7,
        t = now.getHours() * 60 + now.getMinutes();
    // Per day, its time ranges (minutes); a range past midnight also covers the next morning.
    const ranges: ([number, number][] | undefined)[] = Array(7).fill(undefined);
    for (const raw of h.split(";")) {
        const rule = raw.trim();
        if (!rule) continue;
        const m =
            /^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)?\s*(.*)$/.exec(
                rule,
            );
        if (!m) return null;
        const days = m[1] ? daysOf(m[1]) : new Set([0, 1, 2, 3, 4, 5, 6]);
        if (!days) return null;
        const rest = m[2].trim();
        let rs: [number, number][];
        if (/^(off|closed)$/i.test(rest)) rs = [];
        else if (rest === "24/7" || rest === "00:00-24:00") rs = [[0, 1440]];
        else {
            rs = [];
            for (const span of rest.split(",")) {
                const s = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})\+?$/.exec(span.trim());
                if (!s) return null;
                rs.push([mins(s[1]), mins(s[2])]);
            }
        }
        for (const d of days) ranges[d] = rs;
    }
    const inToday = (ranges[today] ?? []).some(([a, b]) => (b > a ? t >= a && t < b : t >= a));
    const fromYesterday = (ranges[yest] ?? []).some(([a, b]) => b <= a && t < b);
    if (ranges[today] === undefined && ranges[yest] === undefined) return null;
    return inToday || fromYesterday;
}

/** Metres between two points. */
export function metres(a: [number, number], b: [number, number]) {
    const r = Math.PI / 180,
        dLat = (b[0] - a[0]) * r,
        dLon = (b[1] - a[1]) * r;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.sqrt(s));
}

const DAY_TR: Record<string, string> = {
    Mo: "Pzt",
    Tu: "Sal",
    We: "Çar",
    Th: "Per",
    Fr: "Cum",
    Sa: "Cmt",
    Su: "Paz",
};
/** The words of the rows, in the interface language (this file knows no dictionary). */
export type HoursWords = { day: (d: string) => string; every: string; always: string; closed: string };
const TR: HoursWords = { day: (d) => DAY_TR[d], every: "Her gün", always: "24 saat açık", closed: "Kapalı" };
/**
 * Opening hours as rows to read ("Her gün" · "08:30 – 23:00"), or null when they are in a form this
 * does not read (then the raw text is shown).
 */
export function hoursRows(
    hours: string | undefined,
    w: HoursWords = TR,
): { days: string; times: string }[] | null {
    const h = hours?.trim();
    if (!h) return null;
    if (h === "24/7") return [{ days: w.every, times: w.always }];
    const rows: { days: string; times: string }[] = [];
    for (const raw of h.split(";")) {
        const rule = raw.trim();
        if (!rule) continue;
        const m =
            /^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)?\s*(.*)$/.exec(
                rule,
            );
        if (!m) return null;
        const spec = m[1] ?? "";
        const days =
            !spec || spec === "Mo-Su"
                ? w.every
                : spec
                      .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, w.day)
                      .replace(/-/g, " – ")
                      .replace(/,/g, ", ");
        const rest = m[2].trim();
        if (/^(off|closed)$/i.test(rest)) {
            rows.push({ days, times: w.closed });
            continue;
        }
        if (!/^\d{1,2}:\d{2}-\d{1,2}:\d{2}\+?(\s*,\s*\d{1,2}:\d{2}-\d{1,2}:\d{2}\+?)*$/.test(rest))
            return null;
        rows.push({
            days,
            times: rest
                .split(",")
                .map((x) => x.trim().replace("+", "").replace("-", " – "))
                .join(", "),
        });
    }
    return rows.length ? rows : null;
}
