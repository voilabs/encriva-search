// Instant answers computed entirely in the browser: nothing is sent anywhere.
import { locale } from "@/lib/i18n";

export type LocalAnswer =
    | { type: "calc"; expr: string; value: string }
    | { type: "unit"; from: string; to: string; amount: number; value: number }
    | { type: "time"; zone: string; label: string; time: string; date: string }
    | {
          type: "tool";
          label: string;
          input: string;
          value: string;
          rows?: [string, string][];
          swatch?: string;
      };

// ---------- calculator: tiny recursive-descent parser (no eval) ----------
const FUNCS: Record<string, (x: number) => number> = {
    sqrt: Math.sqrt,
    kök: Math.sqrt,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    log: Math.log10,
    ln: Math.log,
    abs: Math.abs,
    round: Math.round,
    floor: Math.floor,
    ceil: Math.ceil,
};
const CONSTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E };

function calc(src: string): number | null {
    const s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/\s+/g, "").replace(/,/g, ".");
    let i = 0;
    const peek = () => s[i];
    function num(): number {
        const m = /^(\d+(\.\d+)?|\.\d+)/.exec(s.slice(i));
        if (m) {
            i += m[0].length;
            return parseFloat(m[0]);
        }
        const w = /^[a-zπök]+/i.exec(s.slice(i));
        if (w) {
            const name = w[0].toLowerCase();
            i += w[0].length;
            if (name in CONSTS) return CONSTS[name];
            if (name in FUNCS && peek() === "(") {
                i++;
                const v = add();
                if (s[i++] !== ")") throw 0;
                return FUNCS[name](v);
            }
        }
        if (peek() === "(") {
            i++;
            const v = add();
            if (s[i++] !== ")") throw 0;
            return v;
        }
        if (peek() === "-") {
            i++;
            return -factor();
        }
        if (peek() === "+") {
            i++;
            return factor();
        }
        throw 0;
    }
    function factor(): number {
        let v = num();
        if (peek() === "%") {
            i++;
            v /= 100;
        }
        if (peek() === "^") {
            i++;
            v = Math.pow(v, factor());
        }
        return v;
    }
    function mul(): number {
        let v = factor();
        while (peek() === "*" || peek() === "/") {
            const op = s[i++];
            const r = factor();
            v = op === "*" ? v * r : v / r;
        }
        return v;
    }
    function add(): number {
        let v = mul();
        while (peek() === "+" || peek() === "-") {
            const op = s[i++];
            const r = mul();
            v = op === "+" ? v + r : v - r;
        }
        return v;
    }
    try {
        const v = add();
        return i === s.length && Number.isFinite(v) ? v : null;
    } catch {
        return null;
    }
}

// ---------- unit conversion ----------
// factor to base unit per dimension
const UNITS: Record<string, [string, number]> = {
    // length (m)
    mm: ["len", 0.001],
    cm: ["len", 0.01],
    m: ["len", 1],
    metre: ["len", 1],
    km: ["len", 1000],
    in: ["len", 0.0254],
    inç: ["len", 0.0254],
    inch: ["len", 0.0254],
    ft: ["len", 0.3048],
    feet: ["len", 0.3048],
    ayak: ["len", 0.3048],
    yd: ["len", 0.9144],
    mil: ["len", 1609.344],
    mile: ["len", 1609.344],
    miles: ["len", 1609.344],
    // mass (kg)
    mg: ["mass", 1e-6],
    g: ["mass", 0.001],
    gram: ["mass", 0.001],
    kg: ["mass", 1],
    ton: ["mass", 1000],
    lb: ["mass", 0.45359237],
    lbs: ["mass", 0.45359237],
    pound: ["mass", 0.45359237],
    oz: ["mass", 0.028349523],
    // volume (l)
    ml: ["vol", 0.001],
    l: ["vol", 1],
    lt: ["vol", 1],
    litre: ["vol", 1],
    gal: ["vol", 3.785411784],
    galon: ["vol", 3.785411784],
    // data (byte)
    b: ["data", 1],
    kb: ["data", 1e3],
    mb: ["data", 1e6],
    gb: ["data", 1e9],
    tb: ["data", 1e12],
    kib: ["data", 1024],
    mib: ["data", 1024 ** 2],
    gib: ["data", 1024 ** 3],
    // speed (m/s)
    "km/h": ["speed", 1 / 3.6],
    kmh: ["speed", 1 / 3.6],
    mph: ["speed", 0.44704],
    "m/s": ["speed", 1],
    knot: ["speed", 0.514444],
    // time (s)
    sn: ["time", 1],
    s: ["time", 1],
    dk: ["time", 60],
    min: ["time", 60],
    saat: ["time", 3600],
    h: ["time", 3600],
    gün: ["time", 86400],
    day: ["time", 86400],
};
const TEMP: Record<string, string> = {
    c: "C",
    "°c": "C",
    celsius: "C",
    santigrat: "C",
    f: "F",
    "°f": "F",
    fahrenheit: "F",
    k: "K",
    kelvin: "K",
};
const UNIT_RE =
    /^\s*(-?\d+(?:[.,]\d+)?)\s*([a-zğüşıöç°/]+)\s*(?:to|in|=|kaç|->|→)?\s*([a-zğüşıöç°/]+)\s*(?:kaç|eder|\?)*\s*$/i;

function toC(v: number, u: string) {
    return u === "C" ? v : u === "F" ? ((v - 32) * 5) / 9 : v - 273.15;
}
function fromC(v: number, u: string) {
    return u === "C" ? v : u === "F" ? (v * 9) / 5 + 32 : v + 273.15;
}

function unit(q: string): LocalAnswer | null {
    const m = UNIT_RE.exec(q);
    if (!m) return null;
    const amount = parseFloat(m[1].replace(",", "."));
    const a = m[2].toLowerCase(),
        b = m[3].toLowerCase();
    if (TEMP[a] && TEMP[b])
        return {
            type: "unit",
            from: "°" + TEMP[a],
            to: "°" + TEMP[b],
            amount,
            value: fromC(toC(amount, TEMP[a]), TEMP[b]),
        };
    const ua = UNITS[a],
        ub = UNITS[b];
    if (!ua || !ub || ua[0] !== ub[0] || a === b) return null;
    return { type: "unit", from: m[2], to: m[3], amount, value: (amount * ua[1]) / ub[1] };
}

// ---------- world time ----------
const ZONES: Record<string, [string, string]> = {
    istanbul: ["Europe/Istanbul", "İstanbul"],
    türkiye: ["Europe/Istanbul", "Türkiye"],
    ankara: ["Europe/Istanbul", "Ankara"],
    londra: ["Europe/London", "Londra"],
    london: ["Europe/London", "London"],
    berlin: ["Europe/Berlin", "Berlin"],
    paris: ["Europe/Paris", "Paris"],
    amsterdam: ["Europe/Amsterdam", "Amsterdam"],
    moskova: ["Europe/Moscow", "Moskova"],
    moscow: ["Europe/Moscow", "Moscow"],
    "new york": ["America/New_York", "New York"],
    newyork: ["America/New_York", "New York"],
    la: ["America/Los_Angeles", "Los Angeles"],
    "los angeles": ["America/Los_Angeles", "Los Angeles"],
    chicago: ["America/Chicago", "Chicago"],
    tokyo: ["Asia/Tokyo", "Tokyo"],
    dubai: ["Asia/Dubai", "Dubai"],
    pekin: ["Asia/Shanghai", "Pekin"],
    beijing: ["Asia/Shanghai", "Beijing"],
    sydney: ["Australia/Sydney", "Sydney"],
    bakü: ["Asia/Baku", "Bakü"],
    baku: ["Asia/Baku", "Baku"],
    utc: ["UTC", "UTC"],
    gmt: ["UTC", "GMT"],
};
const TIME_RE =
    /^\s*(?:saat|time(?: in)?|what time is it in)?\s*([a-zğüşıöçİ ]+?)\s*(?:saat(?:\s*kaç)?|time|saati)?\s*\??\s*$/i;

function time(q: string): LocalAnswer | null {
    if (!/saat|time/i.test(q)) return null;
    const m = TIME_RE.exec(q);
    const z = m && ZONES[m[1].trim().toLocaleLowerCase("tr")];
    if (!z) return null;
    const now = new Date();
    return {
        type: "time",
        zone: z[0],
        label: z[1],
        time: new Intl.DateTimeFormat(locale(), {
            timeZone: z[0],
            hour: "2-digit",
            minute: "2-digit",
        }).format(now),
        date: new Intl.DateTimeFormat(locale(), {
            timeZone: z[0],
            weekday: "long",
            day: "numeric",
            month: "long",
        }).format(now),
    };
}

export function localAnswer(q: string): LocalAnswer | null {
    const t = q.trim();
    if (!t || t.length > 120) return null;
    // calculator: must contain an operator or function, and not be a plain number/year
    if (
        /[\d)]\s*[-+*/^×÷%]|\b(sqrt|kök|sin|cos|tan|log|ln)\s*\(/i.test(t) &&
        !/[a-zğüşıöç]{4,}/i.test(t.replace(/sqrt|kök|sin|cos|tan|log|ln|pi|abs|round|floor|ceil/gi, ""))
    ) {
        const v = calc(t.replace(/=\s*\??$/, ""));
        if (v !== null) return { type: "calc", expr: t, value: fmt(v) };
    }
    return unit(t) ?? time(t) ?? tool(t);
}

// ---------- developer tools: all in the browser, nothing sent ----------
const tl = (
    label: string,
    input: string,
    value: string,
    rows?: [string, string][],
    swatch?: string,
): LocalAnswer => ({ type: "tool", label, input, value, rows, swatch });
const b64enc = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64dec = (s: string) =>
    new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0)),
    );

function hexRgb(h: string): [number, number, number] | null {
    h = h.replace("#", "");
    if (h.length === 3) h = [...h].map((x) => x + x).join("");
    return /^[0-9a-f]{6}$/i.test(h)
        ? ([0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number])
        : null;
}
function colorRows([r, g, b]: [number, number, number]): [string, string][] {
    const hex = "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
    const R = r / 255,
        G = g / 255,
        B = b / 255,
        max = Math.max(R, G, B),
        min = Math.min(R, G, B),
        l = (max + min) / 2,
        d = max - min;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const h = !d
        ? 0
        : max === R
          ? 60 * (((G - B) / d) % 6)
          : max === G
            ? 60 * ((B - R) / d + 2)
            : 60 * ((R - G) / d + 4);
    const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const [lr, lg, lb] = [lin(R), lin(G), lin(B)];
    const L = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb),
        M = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb),
        S = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    const ol = 0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S,
        oa = 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S,
        ob = 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S;
    const oc = Math.hypot(oa, ob),
        oh = ((Math.atan2(ob, oa) * 180) / Math.PI + 360) % 360;
    return [
        ["HEX", hex],
        ["RGB", `rgb(${r}, ${g}, ${b})`],
        ["HSL", `hsl(${Math.round((h + 360) % 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`],
        ["OKLCH", `oklch(${(ol * 100).toFixed(1)}% ${oc.toFixed(3)} ${oh.toFixed(1)})`],
    ];
}

function cidr(q: string): LocalAnswer | null {
    const m = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(q);
    if (!m) return null;
    const oct = m[1].split(".").map(Number),
        bits = +m[2];
    if (oct.some((o) => o > 255) || bits > 32) return null;
    const ip = oct.reduce((a, o) => a * 256 + o, 0),
        size = 2 ** (32 - bits),
        net = ip - (ip % size),
        toIp = (n: number) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");
    const mask = toIp(2 ** 32 - size);
    return tl("CIDR", q, `${toIp(net)} – ${toIp(net + size - 1)}`, [
        ["Ağ", toIp(net)],
        ["Yayın", toIp(net + size - 1)],
        ["Maske", mask],
        ["Adres sayısı", size.toLocaleString(locale())],
        ["Kullanılabilir", Math.max(size - 2, bits >= 31 ? size : 0).toLocaleString(locale())],
    ]);
}

const CRON_F = ["dakika", "saat", "ayın günü", "ay", "haftanın günü"];
const DOW = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
function cronPart(v: string, i: number) {
    if (v === "*") return `her ${CRON_F[i]}`;
    const st = /^\*\/(\d+)$/.exec(v);
    if (st) return `her ${st[1]} ${CRON_F[i]}da bir`;
    const name = (x: string) => (i === 4 && /^\d$/.test(x) ? DOW[+x] : x);
    return `${CRON_F[i]} ${v
        .split(",")
        .map((p) => p.split("-").map(name).join("–"))
        .join(", ")}`;
}
function cron(q: string): LocalAnswer | null {
    const p = q
        .replace(/^cron\s+/i, "")
        .trim()
        .split(/\s+/);
    if (p.length !== 5 || !p.every((x) => /^(\*|\d+)(?:[-/,]\d+)*$|^\*\/\d+$/.test(x))) return null;
    if (!/^cron\s/i.test(q) && !p.includes("*")) return null;
    const [mi, h] = p;
    const at =
        /^\d+$/.test(mi) && /^\d+$/.test(h)
            ? `Saat ${h.padStart(2, "0")}:${mi.padStart(2, "0")}`
            : `${cronPart(mi, 0)}, ${cronPart(h, 1)}`;
    const rest = p
        .slice(2)
        .map((x, k) => (x === "*" ? "" : cronPart(x, k + 2)))
        .filter(Boolean);
    return tl("Cron", p.join(" "), [at, ...rest].join(" · "));
}

function password(len: number): string {
    const cs = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+";
    const r = crypto.getRandomValues(new Uint32Array(len));
    return Array.from(r, (x) => cs[x % cs.length]).join("");
}

function tool(q: string): LocalAnswer | null {
    let m: RegExpExecArray | null;
    if ((m = /^(?:renk\s+|color\s+)?(#[0-9a-f]{3}(?:[0-9a-f]{3})?)$/i.exec(q))) {
        const c = hexRgb(m[1])!;
        const rows = colorRows(c);
        return tl("Renk", m[1], rows[0][1], rows, rows[0][1]);
    }
    if ((m = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(q))) {
        const c = [+m[1], +m[2], +m[3]] as [number, number, number];
        if (c.some((x) => x > 255)) return null;
        const rows = colorRows(c);
        return tl("Renk", q, rows[0][1], rows, rows[0][1]);
    }
    if ((m = /^(?:base64|b64)\s+(?:encode|kodla)\s+([\s\S]+)$/i.exec(q)))
        return tl("Base64 kodla", m[1], b64enc(m[1]));
    if ((m = /^(?:base64|b64)\s+(?:decode|çöz)\s+([A-Za-z0-9+/_=-]+)$/i.exec(q))) {
        try {
            return tl("Base64 çöz", m[1], b64dec(m[1]));
        } catch {
            return null;
        }
    }
    if ((m = /^url\s+(?:encode|kodla)\s+([\s\S]+)$/i.exec(q)))
        return tl("URL kodla", m[1], encodeURIComponent(m[1]));
    if ((m = /^url\s+(?:decode|çöz)\s+([\s\S]+)$/i.exec(q))) {
        try {
            return tl("URL çöz", m[1], decodeURIComponent(m[1]));
        } catch {
            return null;
        }
    }
    if ((m = /^(?:unix|timestamp|epoch)\s*(\d{9,13})?$/i.exec(q)) || (m = /^(\d{10}|\d{13})$/.exec(q))) {
        const raw = m[1] ?? String(Math.floor(Date.now() / 1000)),
            ms = raw.length === 13 ? +raw : +raw * 1000,
            d = new Date(ms);
        return tl(
            "Unix zamanı",
            raw,
            d.toLocaleString(locale(), { dateStyle: "full", timeStyle: "medium" }),
            [
                ["ISO 8601 (UTC)", d.toISOString()],
                ["Saniye", String(Math.floor(ms / 1000))],
                ["Milisaniye", String(ms)],
            ],
        );
    }
    if ((m = /^(?:uuid|guid)$/i.exec(q))) return tl("UUID v4", "", crypto.randomUUID());
    if (
        (m = /^(?:şifre|parola|password)(?:\s+(?:oluştur|üret|generator|generate))?(?:\s+(\d{1,3}))?$/i.exec(
            q,
        ))
    ) {
        const n = Math.min(Math.max(+(m[1] ?? 20), 8), 128);
        return tl("Rastgele şifre", `${n} karakter`, password(n));
    }
    return cidr(q) ?? cron(q);
}

export function fmt(v: number) {
    if (Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-6 && v !== 0)) return v.toExponential(6);
    return new Intl.NumberFormat(locale(), { maximumFractionDigits: 8 }).format(v);
}
