// The maps tab, laid out like a map app: the map under the whole window, a floating panel (a sheet at the
// bottom on phones) with its own search box, the places, or the directions. Picking a place shows it on
// the map, in our page: nothing is opened on OpenStreetMap unless "OpenStreetMap'te aç" is pressed.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
    Accessibility,
    Armchair,
    ArrowLeft,
    Baby,
    Bath,
    Bike,
    CalendarCheck,
    Car,
    Check,
    Cigarette,
    CigaretteOff,
    Clock3,
    Compass,
    Copy,
    CornerUpRight,
    CreditCard,
    Dog,
    ExternalLink,
    Leaf,
    Loader2,
    MapPin,
    Phone,
    Route as RouteIcon,
    Share2,
    ShoppingBag,
    Snowflake,
    Sprout,
    Star,
    Ticket,
    Wifi,
    X,
    type LucideIcon,
} from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import AreaPicker from "@/components/AreaPicker";
import { byDistance, saveArea, type Area, type NearState } from "@/lib/nearby";
import { SnapSheet, type Snap } from "@/components/ui/drawer";
import MapView, { type MapStyle, type Poi } from "@/components/MapView";
import Directions, { type RouteState } from "@/components/Directions";
import { applyTheme } from "@/lib/settings";
import PointCard, { POINT_CARD } from "@/components/PointCard";
import {
    distanceText,
    durationText,
    findRoute,
    myPlace,
    type LatLon,
    type Mode,
    type Route,
    type Spot,
    type When,
} from "@/lib/directions";
import { autoPick, DAY, hoursRows, kindChips, kindOf, metres, openNow, type Kind } from "@/lib/places";
import { KIND_HUE, KIND_ICON, KIND_NAME } from "@/components/PlaceIcon";
import type { Result } from "@/lib/search";
import { T, num, TX, locale, uiLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** What the map engines put in `content` ("address · type · hours · site · lat, lon"), taken apart. */
export function placeOf(r: Result) {
    const out: { type?: string; address?: string; hours?: string; site?: string } = {};
    for (const part of r.content
        .split(" · ")
        .map((s) => s.trim())
        .filter(Boolean)) {
        if (/^-?\d+(\.\d+)?, ?-?\d+(\.\d+)?$/.test(part)) continue; // the coordinates: we have them as numbers
        if (!out.site && /^(https?:\/\/|www\.)\S+$/i.test(part))
            out.site = /^www\./i.test(part) ? "https://" + part : part;
        else if (!out.hours && /(\d{1,2}:\d{2}|24\/7|\b(Mo|Tu|We|Th|Fr|Sa|Su)\b)/.test(part))
            out.hours = part;
        else if (!out.address && part.includes(",")) out.address = part;
        else if (!out.type && part.length <= 40)
            out.type = part.charAt(0).toLocaleUpperCase() + part.slice(1);
        else if (!out.address) out.address = part;
    }
    return out;
}

const coords = (r: Result) =>
    `${num(r.geo![0], { maximumFractionDigits: 5 })}, ${num(r.geo![1], { maximumFractionDigits: 5 })}`;

const ROUND_BTN =
    "grid size-9 place-items-center rounded-full bg-foreground/[0.06] text-foreground/80 transition-colors hover:bg-foreground/[0.1] hover:text-foreground dark:bg-white/[0.08] dark:hover:bg-white/[0.12]";
const CHIP_ON = "bg-brand/15 text-brand-text hover:bg-brand/20 dark:bg-brand/20 dark:hover:bg-brand/25";
const CHIP =
    "inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground/[0.06] px-3 text-[13px] text-foreground/85 transition-colors hover:bg-foreground/[0.1] hover:text-foreground dark:bg-white/[0.07] dark:hover:bg-white/[0.11]";

/** What the server knows about a place beyond its text (src/place.ts). */
type Place = {
    type?: string;
    address?: string;
    hours?: string;
    website?: string;
    phone?: string;
    wheelchair?: string;
    wikidata?: string;
    photo?: string;
};
const placeData = (r: Result): Place => {
    const t = placeOf(r);
    return {
        type: t.type,
        address: t.address,
        hours: t.hours,
        website: t.site,
        ...(r as Result & { place?: Place }).place,
    };
};

// OSM opening hours ("Mo-Fr 09:00-17:00; Sa off") in the interface language; the day names come from the browser.
const dayName = (d: string) =>
    new Intl.DateTimeFormat(locale(), { weekday: "short", timeZone: "UTC" }).format(
        Date.UTC(2024, 0, 1 + DAY.indexOf(d)),
    ); // 1 January 2024: a Monday
const first = (s: string) => s.charAt(0).toLocaleUpperCase(locale()) + s.slice(1);
/** A day without opening hours ("kapalı" alone is a switch that is off in the dictionaries). */
const shut = () => T("kapalı (gün)").replace(" (gün)", "");
const hoursWords = () => ({
    day: dayName,
    every: T("Her gün"),
    always: T("24 saat açık"),
    closed: first(shut()),
});
const hoursText = (h: string) =>
    h
        .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, dayName)
        .replace(/\bPH\b/g, T("Resmî tatil"))
        .replace(/\b(off|closed)\b/g, shut())
        .replace(/;\s*/g, " · ");
// OSM's place types arrive in English ("tower", "fast food"): the common ones in the interface language.
const TYPES: Record<string, string> = {
    park: TX("Park"),
    tower: TX("Kule"),
    museum: TX("Müze"),
    cafe: TX("Kafe"),
    restaurant: TX("Restoran"),
    "fast food": TX("Fast food"),
    bar: TX("Bar"),
    pub: TX("Bar"),
    hotel: TX("Otel"),
    school: TX("Okul"),
    university: TX("Üniversite"),
    hospital: TX("Hastane"),
    clinic: TX("Klinik"),
    pharmacy: TX("Eczane"),
    mosque: TX("Cami"),
    "place of worship": TX("İbadet yeri"),
    church: TX("Kilise"),
    library: TX("Kütüphane"),
    supermarket: TX("Süpermarket"),
    bakery: TX("Fırın"),
    bank: TX("Banka"),
    atm: TX("ATM"),
    fuel: TX("Akaryakıt istasyonu"),
    parking: TX("Otopark"),
    playground: TX("Oyun alanı"),
    garden: TX("Bahçe"),
    stadium: TX("Stadyum"),
    attraction: TX("Gezilecek yer"),
    viewpoint: TX("Manzara noktası"),
    monument: TX("Anıt"),
    memorial: TX("Anıt"),
    castle: TX("Kale"),
    mall: TX("Alışveriş merkezi"),
    station: TX("İstasyon"),
    "bus stop": TX("Otobüs durağı"),
    ferry_terminal: TX("İskele"),
    "ferry terminal": TX("İskele"),
    beach: TX("Plaj"),
    cinema: TX("Sinema"),
    theatre: TX("Tiyatro"),
    "internet cafe": TX("İnternet kafe"),
    books: TX("Kitapçı"),
    residential: TX("Yerleşim yeri"),
    suburb: TX("Semt"),
    city: TX("Şehir"),
    town: TX("İlçe"),
    village: TX("Köy"),
    neighbourhood: TX("Mahalle"),
    administrative: TX("İdari bölge"),
    road: TX("Yol"),
    street: TX("Sokak"),
    alcohol: TX("Tekel"),
    convenience: TX("Bakkal"),
    beverages: TX("İçecek"),
    tobacco: TX("Tütün"),
    pastry: TX("Pastane"),
    confectionery: TX("Şekerleme"),
    coffee: TX("Kahve"),
    greengrocer: TX("Manav"),
    butcher: TX("Kasap"),
    nuts: TX("Kuruyemiş"),
    "ice cream": TX("Dondurmacı"),
    nightclub: TX("Gece kulübü"),
    dentist: TX("Diş hekimi"),
    doctors: TX("Doktor"),
    veterinary: TX("Veteriner"),
    "charging station": TX("Şarj istasyonu"),
    "car wash": TX("Oto yıkama"),
    "car repair": TX("Oto tamir"),
    tyres: TX("Lastikçi"),
    "bureau de change": TX("Döviz bürosu"),
    "post office": TX("Postane"),
    police: TX("Polis"),
    notary: TX("Noter"),
    hostel: TX("Hostel"),
    "guest house": TX("Pansiyon"),
    kindergarten: TX("Anaokulu"),
    hairdresser: TX("Kuaför"),
    beauty: TX("Güzellik salonu"),
    "fitness centre": TX("Spor salonu"),
    "sports centre": TX("Spor merkezi"),
    pitch: TX("Saha"),
    stationery: TX("Kırtasiye"),
    florist: TX("Çiçekçi"),
    pet: TX("Pet shop"),
    optician: TX("Gözlükçü"),
    hardware: TX("Hırdavat"),
    doityourself: TX("Yapı market"),
    "mobile phone": TX("Telefoncu"),
    electronics: TX("Elektronik"),
    jewelry: TX("Kuyumcu"),
    "dry cleaning": TX("Kuru temizleme"),
    laundry: TX("Çamaşırhane"),
    tailor: TX("Terzi"),
    taxi: TX("Taksi durağı"),
    toilets: TX("Tuvalet"),
    kiosk: TX("Büfe"),
};
const typeText = (t: string) => {
    const k = TYPES[t.toLowerCase()];
    return k ? T(k) : first(t.replace(/_/g, " "));
};
const WHEEL: Record<string, string> = {
    yes: TX("Tekerlekli sandalyeyle girilebilir"),
    designated: TX("Tekerlekli sandalyeyle girilebilir"),
    limited: TX("Tekerlekli sandalye için kısmen uygun"),
    no: TX("Tekerlekli sandalyeye uygun değil"),
};

/** Place detail sources (src/placeinfo.ts), by id: their names show next to what they told us. */
const SOURCE_NAME: Record<string, string> = {
    osm: "OpenStreetMap",
    wikidata: "Wikidata",
    wikipedia: "Wikipedia",
    commons: "Wikimedia Commons",
    foursquare: "Foursquare",
};
const SOURCES = Object.keys(SOURCE_NAME);
type Field<T = string> = { value: T; from: string };
export type Nearby = { name: string; type: string; lat: number; lon: number; osm: string };
type More = {
    fields: Partial<
        Record<
            | "category"
            | "address"
            | "hours"
            | "phone"
            | "website"
            | "email"
            | "cuisine"
            | "wheelchair"
            | "founded"
            | "description"
            | "summary"
            | "wiki",
            Field
        >
    > & {
        features?: Field<string[]>;
        rating?: Field<number>;
        ratings?: Field<number>;
        tips?: Field<{ text: string; date?: string }[]>;
        nearby?: Field<Nearby[]>;
    };
    photos: { src: string; from: string; page?: string; credit?: string }[];
};

/** Where a value came from, said quietly after it. */
const From = ({ id }: { id?: string }) =>
    id ? (
        <span className="ml-1.5 whitespace-nowrap text-[11.5px] text-muted-foreground/80">
            · {SOURCE_NAME[id] ?? id}
        </span>
    ) : null;

// "Good to know" facts from OpenStreetMap's tags (src/placeinfo.ts gives their ids).
const FACTS: Record<string, [string, LucideIcon]> = {
    outdoor: [TX("Açık alanda oturma"), Armchair],
    takeaway: [TX("Paket servis"), ShoppingBag],
    delivery: [TX("Eve servis"), Bike],
    wifi: [TX("Wi-Fi"), Wifi],
    reservation: [TX("Rezervasyon alır"), CalendarCheck],
    toilets: [TX("Tuvalet var"), Bath],
    no_smoking: [TX("Sigara içilmez"), CigaretteOff],
    smoking: [TX("Sigara içilebilir"), Cigarette],
    dogs: [TX("Köpek dostu"), Dog],
    ac: [TX("Klima"), Snowflake],
    cards: [TX("Kartla ödeme"), CreditCard],
    vegetarian: [TX("Vejetaryen seçenek"), Leaf],
    vegan: [TX("Vegan seçenek"), Sprout],
    kids: [TX("Çocuklar için uygun"), Baby],
    free: [TX("Giriş ücretsiz"), Ticket],
    fee: [TX("Giriş ücretli"), Ticket],
};

const TINT = "bg-foreground/[0.045] dark:bg-white/[0.06]";
const H3 = "mb-2 mt-7 text-[19px] font-medium";
const Stars = ({ of10 }: { of10: number }) => (
    <span aria-hidden className="inline-flex gap-px text-brand-text">
        {[0, 1, 2, 3, 4].map((i) => (
            <Star
                key={i}
                className={cn(
                    "size-3.5",
                    of10 / 2 >= i + 0.75
                        ? "fill-current"
                        : of10 / 2 >= i + 0.25
                          ? "fill-current opacity-60"
                          : "opacity-40",
                )}
            />
        ))}
    </span>
);

/**
 * The picked place, laid out like a map app's place card: name and kind, action tiles, a strip of
 * facts, photos, about, ratings, good to know, places around it, details. A part with nothing in it
 * is left out; ratings and reviews come only from a source that has them (Foursquare, with a key).
 */
function PlaceView({
    r,
    href,
    newTab,
    onOpen,
    onRoute,
    onNearby,
    tor,
    lang,
    off,
    eta,
    from,
}: {
    r: Result;
    href: (u: string) => string;
    newTab: boolean;
    onOpen: (r: Result) => void;
    onRoute: (r: Result) => void;
    onNearby: (n: Nearby) => void;
    tor: boolean;
    lang: string;
    off: string[];
    eta?: number;
    from?: LatLon | null;
}) {
    const p = placeData(r);
    const [more, setMore] = useState<More | null>(null);
    const [asking, setAsking] = useState(false);
    const [bad, setBad] = useState<string[]>([]);
    const [longAbout, setLongAbout] = useState(false);
    const [copied, setCopied] = useState(false);
    // More about the place from the sources the user keeps on, asked only now and only through our server.
    useEffect(() => {
        setMore(null);
        setBad([]);
        setLongAbout(false);
        const sources = SOURCES.filter((s) => !off.includes(s));
        if (!sources.length) return;
        const ac = new AbortController();
        const osm = /openstreetmap\.org\/(node|way|relation)\/(\d+)/.exec(r.url);
        setAsking(true);
        fetch("/api/place", {
            method: "POST",
            signal: ac.signal,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                osm: osm ? `${osm[1]}/${osm[2]}` : undefined,
                wikidata: p.wikidata,
                lat: r.geo?.[0],
                lon: r.geo?.[1],
                name: r.title.slice(0, 120),
                lang: uiLang(),
                sources,
                tor,
            }),
        })
            .then(async (x) => {
                // One JSON line per source that answers: what is known so far, shown at once.
                if (!x.ok || !x.body) return;
                const rd = x.body.getReader(),
                    dec = new TextDecoder();
                let buf = "";
                for (;;) {
                    const { value, done } = await rd.read();
                    if (done) break;
                    buf += dec.decode(value, { stream: true });
                    let nl;
                    while ((nl = buf.indexOf("\n")) >= 0) {
                        const line = buf.slice(0, nl);
                        buf = buf.slice(nl + 1);
                        try {
                            const j = JSON.parse(line);
                            if (j?.fields)
                                setMore({
                                    fields: j.fields,
                                    photos: (j.photos ?? [])
                                        .filter(
                                            (x: { src?: unknown }) =>
                                                typeof x.src === "string" && x.src.startsWith("/img?"),
                                        )
                                        .map(
                                            (x: {
                                                src: string;
                                                from: string;
                                                page?: unknown;
                                                credit?: unknown;
                                            }) => ({
                                                src: x.src,
                                                from: x.from,
                                                ...(typeof x.page === "string" &&
                                                    x.page.startsWith(
                                                        "https://commons.wikimedia.org/wiki/File:",
                                                    ) && { page: x.page }),
                                                ...(typeof x.credit === "string" && {
                                                    credit: x.credit.slice(0, 80),
                                                }),
                                            }),
                                        ),
                                });
                        } catch {
                            /* a broken line: skip it */
                        }
                    }
                }
            })
            .catch(() => {})
            .finally(() => {
                if (!ac.signal.aborted) setAsking(false);
            });
        return () => ac.abort();
    }, [r.url]); // eslint-disable-line react-hooks/exhaustive-deps

    const f = more?.fields ?? {};
    // What the search engine sent wins; the sources fill what it did not have.
    const get = (k: keyof More["fields"], own?: string): Field | undefined =>
        own ? { value: own, from: "" } : (f[k] as Field | undefined);
    const photos = [
        ...(p.photo ? [{ src: p.photo, from: "" }] : []),
        ...(more?.photos ?? []).filter((x) => x.src !== p.photo),
    ].filter((x) => !bad.includes(x.src));
    const type = p.type ? typeText(p.type) : (f.category?.value as string | undefined);
    const address = get("address", p.address),
        hours = get("hours", p.hours),
        website = get("website", p.website),
        phone = get("phone", p.phone);
    const wheel = p.wheelchair ?? (f.wheelchair?.value as string | undefined);
    const about = f.summary ?? f.description;
    const open = openNow(hours?.value),
        rows = hoursRows(hours?.value, hoursWords());
    const rating = f.rating?.value,
        far = from && r.geo ? metres(from, r.geo) : null;
    const facts = [
        ...(f.features?.value ?? []).filter((x) => FACTS[x]),
        ...(wheel === "yes" || wheel === "designated"
            ? ["wheel"]
            : wheel === "limited"
              ? ["wheel_limited"]
              : []),
    ];
    const site = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
    const copyGeo = () =>
        navigator.clipboard?.writeText(`${r.geo![0]}, ${r.geo![1]}`).then(
            () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
            },
            () => {},
        );
    const ext = { target: newTab ? "_blank" : undefined, rel: "noopener noreferrer" };

    // Action tiles: only those we have something for.
    const tile =
        "flex h-[62px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-[12.5px] font-medium transition-colors";
    const actions: ReactNode[] = [];
    if (r.geo)
        actions.push(
            <button
                key="go"
                type="button"
                onClick={() => onRoute(r)}
                className={cn(tile, "bg-primary text-primary-foreground hover:opacity-90")}
            >
                <Car className="size-[19px]" />
                <span className="truncate tabular-nums">
                    {eta !== undefined ? durationText(eta) : T("Yol tarifi")}
                </span>
            </button>,
        );
    if (phone)
        actions.push(
            <a
                key="tel"
                href={`tel:${phone.value.split(";")[0].replace(/[^\d+]/g, "")}`}
                className={cn(tile, TINT, "text-brand-text hover:bg-foreground/[0.08]")}
            >
                <Phone className="size-[19px]" />
                <span className="max-w-full truncate text-foreground/85">
                    {T("Ara (telefon)").replace(" (telefon)", "")}
                </span>
            </a>,
        );
    if (website)
        actions.push(
            <a
                key="web"
                href={href(website.value)}
                {...ext}
                className={cn(tile, TINT, "text-brand-text hover:bg-foreground/[0.08]")}
            >
                <Compass className="size-[19px]" />
                <span className="max-w-full truncate text-foreground/85">{T("Web sitesi")}</span>
            </a>,
        );
    actions.push(
        <a
            key="osm"
            href={href(r.url)}
            {...ext}
            onClick={() => onOpen(r)}
            title={T("Siteye yönlendirir")}
            className={cn(tile, TINT, "text-brand-text hover:bg-foreground/[0.08]")}
        >
            <ExternalLink className="size-[19px]" />
            <span className="max-w-full truncate text-foreground/85">
                {/openstreetmap\.org/.test(r.url) ? "OpenStreetMap" : r.host.replace(/^www\./, "")}
            </span>
        </a>,
    );

    // The strip of facts under the actions.
    const stats: { label: string; value: ReactNode }[] = [];
    if (open !== null)
        stats.push({
            label: T("Çalışma saatleri"),
            value: (
                <span className={open ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}>
                    {hours?.value === "24/7" ? T("24 saat açık") : open ? T("Şu an açık") : T("Şu an kapalı")}
                </span>
            ),
        });
    if (typeof rating === "number")
        stats.push({
            label: f.ratings
                ? `${SOURCE_NAME[f.rating!.from]} (${num(f.ratings.value)})`
                : SOURCE_NAME[f.rating!.from],
            value: (
                <span className="inline-flex items-center gap-1">
                    <Star className="size-3.5 fill-current text-brand-text" />
                    {num(rating, { maximumFractionDigits: 1 })}
                    <span className="text-[12.5px] font-normal text-muted-foreground">/10</span>
                </span>
            ),
        });
    if (far !== null) stats.push({ label: T("Mesafe"), value: distanceText(far) });
    if (f.founded) stats.push({ label: T("Kuruluş"), value: f.founded.value });
    if (f.cuisine)
        stats.push({
            label: T("Mutfak"),
            value: <span className="first-letter:uppercase">{f.cuisine.value}</span>,
        });

    const tips = f.tips?.value ?? [];
    const nearby = f.nearby?.value ?? [];
    const row =
        "flex gap-3 border-t border-foreground/[0.07] px-4 py-3 first:border-t-0 dark:border-white/[0.08]";
    const lab = "block text-[12.5px] text-muted-foreground";
    return (
        <article aria-label={r.title} className="pb-3">
            <h2 className="font-display text-[26px] font-medium leading-tight tracking-[-0.01em]">
                {r.title}
            </h2>
            {type && <p className="mt-0.5 text-[15px] text-muted-foreground">{type}</p>}

            <div
                className="mt-4 grid gap-2"
                style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}
            >
                {actions}
            </div>

            {stats.length > 0 && (
                <div className="-mx-4 mt-4 flex overflow-x-auto px-4 [scrollbar-width:none] lg:-mx-5 lg:px-5">
                    {stats.map((x, i) => (
                        <div
                            key={i}
                            className={cn(
                                "shrink-0 pr-4",
                                i > 0 && "border-l border-foreground/[0.1] pl-4 dark:border-white/[0.12]",
                            )}
                        >
                            <span className="block whitespace-nowrap text-[12px] text-muted-foreground">
                                {x.label}
                            </span>
                            <span className="mt-0.5 block whitespace-nowrap text-[15px] font-medium tabular-nums">
                                {x.value}
                            </span>
                        </div>
                    ))}
                </div>
            )}

            {photos.length > 0 && (
                <>
                    <div className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:-mx-5 lg:px-5">
                        {photos.map((x, i) => {
                            const img = (
                                <img
                                    src={x.src}
                                    alt=""
                                    loading={i > 1 ? "lazy" : undefined}
                                    onError={() => setBad((b) => [...b, x.src])}
                                    className={cn(
                                        "h-52 rounded-2xl bg-foreground/[0.05] object-cover",
                                        i === 0 ? "w-60" : "w-40",
                                    )}
                                />
                            );
                            // Commons photos are CC BY / BY-SA: the author and licence (or the page that has them) go with each one.
                            return (
                                <figure key={x.src} className={cn("shrink-0", i === 0 ? "w-60" : "w-40")}>
                                    {x.page ? (
                                        <a
                                            href={x.page}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title={x.credit}
                                        >
                                            {img}
                                        </a>
                                    ) : (
                                        img
                                    )}
                                    {x.page && (
                                        <figcaption className="mt-1 truncate text-[11px] text-muted-foreground">
                                            {x.credit || "Wikimedia Commons"}
                                        </figcaption>
                                    )}
                                </figure>
                            );
                        })}
                    </div>
                    {photos.some((x) => x.from) && (
                        <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                            {T("Fotoğraflar")}:{" "}
                            {[...new Set(photos.map((x) => SOURCE_NAME[x.from]).filter(Boolean))].join(", ")}
                        </p>
                    )}
                </>
            )}

            {about && (
                <section>
                    <h3 className={H3}>{T("Hakkında (yer)").replace(" (yer)", "")}</h3>
                    <div
                        className={cn(
                            "rounded-2xl p-4 text-[14.5px] leading-relaxed text-foreground/85",
                            TINT,
                        )}
                    >
                        <p className={cn(!longAbout && "line-clamp-4")}>{about.value}</p>
                        {!longAbout && about.value.length > 200 && (
                            <button
                                type="button"
                                onClick={() => setLongAbout(true)}
                                className="mt-1 text-[14px] font-medium text-brand-text hover:underline"
                            >
                                {T("Daha fazla")}
                            </button>
                        )}
                    </div>
                    {f.wiki && about === f.summary ? (
                        <p className="mt-1.5 text-[12.5px] text-muted-foreground">
                            {T("Daha fazla bilgi için")}:{" "}
                            <a href={href(f.wiki.value)} {...ext} className="text-brand-text hover:underline">
                                Wikipedia
                            </a>
                        </p>
                    ) : (
                        <p className="mt-1.5 text-[12.5px] text-muted-foreground">
                            {T("Kaynak")}: {SOURCE_NAME[about.from]}
                        </p>
                    )}
                </section>
            )}

            {(typeof rating === "number" || tips.length > 0) && (
                <section>
                    <h3 className={H3}>{T("Puan ve yorum")}</h3>
                    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:-mx-5 lg:px-5">
                        {typeof rating === "number" && (
                            <div
                                className={cn(
                                    "flex w-44 shrink-0 flex-col justify-between rounded-2xl p-4",
                                    TINT,
                                )}
                            >
                                <span className="text-[14px] font-medium">{SOURCE_NAME[f.rating!.from]}</span>
                                <span className="mt-3 block">
                                    <Stars of10={rating} />
                                </span>
                                <span className="mt-1 text-[13px] tabular-nums text-muted-foreground">
                                    {num(rating, { maximumFractionDigits: 1 })}/10
                                    {f.ratings && ` (${num(f.ratings.value)})`}
                                </span>
                            </div>
                        )}
                        {tips.map((x, i) => (
                            <figure
                                key={i}
                                className={cn(
                                    "flex w-64 shrink-0 flex-col justify-between rounded-2xl p-4",
                                    TINT,
                                )}
                            >
                                <blockquote className="line-clamp-5 text-[14px] leading-snug text-foreground/85">
                                    {x.text}
                                </blockquote>
                                <figcaption className="mt-3 text-[12px] text-muted-foreground">
                                    {SOURCE_NAME[f.tips!.from]}
                                    {x.date && ` · ${x.date.slice(0, 10)}`}
                                </figcaption>
                            </figure>
                        ))}
                    </div>
                </section>
            )}

            {facts.length > 0 && (
                <section>
                    <h3 className={H3}>{T("Bilinmesi yararlı bilgiler")}</h3>
                    <ul className="flex flex-wrap gap-2">
                        {facts.map((id) => {
                            const [label, Icon] =
                                id === "wheel"
                                    ? ([WHEEL.yes, Accessibility] as const)
                                    : id === "wheel_limited"
                                      ? ([WHEEL.limited, Accessibility] as const)
                                      : FACTS[id];
                            return (
                                <li
                                    key={id}
                                    className={cn(
                                        "inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13.5px] text-foreground/85",
                                        TINT,
                                    )}
                                >
                                    <Icon className="size-4 text-brand-text" />
                                    {T(label)}
                                </li>
                            );
                        })}
                    </ul>
                    {f.features && (
                        <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                            {T("Kaynak")}: {SOURCE_NAME[f.features.from]}
                        </p>
                    )}
                </section>
            )}

            {nearby.length > 0 && (
                <section>
                    <h3 className={H3}>{T("Ayrıca bu lokasyonda")}</h3>
                    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:-mx-5 lg:px-5">
                        {nearby.map((n) => {
                            const k = kindOf(n.type),
                                Icon = KIND_ICON[k];
                            return (
                                <button
                                    key={n.osm}
                                    type="button"
                                    onClick={() => onNearby(n)}
                                    className={cn(
                                        "flex w-36 shrink-0 flex-col items-start rounded-2xl p-3 text-left transition-colors hover:bg-foreground/[0.08]",
                                        TINT,
                                    )}
                                >
                                    <span
                                        aria-hidden
                                        style={{ backgroundColor: KIND_HUE[k] }}
                                        className={cn(
                                            "grid size-9 place-items-center rounded-full",
                                            KIND_HUE[k] ? "text-white" : "bg-brand text-brand-ink",
                                        )}
                                    >
                                        <Icon className="size-4" strokeWidth={2.25} />
                                    </span>
                                    <span className="mt-2 line-clamp-2 text-[14px] font-medium leading-snug">
                                        {n.name}
                                    </span>
                                    {n.type && (
                                        <span className="mt-0.5 line-clamp-1 text-[12.5px] text-muted-foreground">
                                            {typeText(n.type)}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </section>
            )}

            {(rows || hours || website || phone || f.email || address || r.geo) && (
                <section>
                    <h3 className={H3}>{T("Ayrıntılar")}</h3>
                    <div className="flex flex-col gap-2">
                        {hours && (
                            <div className={cn("rounded-2xl px-4 py-3", TINT)}>
                                <span className={lab}>
                                    {T("Çalışma saatleri")}
                                    <From id={hours.from} />
                                </span>
                                {rows ? (
                                    rows.map((x, i) => (
                                        <p key={i} className="mt-1 flex justify-between gap-4 text-[14.5px]">
                                            <span>{x.days}</span>
                                            <span className="tabular-nums text-foreground/85">{x.times}</span>
                                        </p>
                                    ))
                                ) : (
                                    <p className="mt-1 break-words text-[14.5px]">{hoursText(hours.value)}</p>
                                )}
                                {open !== null && (
                                    <p
                                        className={cn(
                                            "mt-1 text-[14px] font-medium",
                                            open ? "text-emerald-600 dark:text-emerald-400" : "text-red-500",
                                        )}
                                    >
                                        {open ? T("Şu an açık") : T("Şu an kapalı")}
                                    </p>
                                )}
                            </div>
                        )}
                        {(website || phone || f.email) && (
                            <div className={cn("overflow-hidden rounded-2xl", TINT)}>
                                {website && (
                                    <div className={row}>
                                        <span className="min-w-0">
                                            <span className={lab}>
                                                {T("Web sitesi")}
                                                <From id={website.from} />
                                            </span>
                                            <a
                                                href={href(website.value)}
                                                {...ext}
                                                className="block truncate text-[14.5px] text-link hover:underline"
                                            >
                                                {site(website.value)}
                                            </a>
                                        </span>
                                    </div>
                                )}
                                {phone && (
                                    <div className={row}>
                                        <span className="min-w-0">
                                            <span className={lab}>
                                                {T("Telefon")}
                                                <From id={phone.from} />
                                            </span>
                                            {phone.value.split(";").map((n, i) => (
                                                <a
                                                    key={i}
                                                    href={`tel:${n.replace(/[^\d+]/g, "")}`}
                                                    className="mr-3 text-[14.5px] text-link hover:underline"
                                                >
                                                    {n.trim()}
                                                </a>
                                            ))}
                                        </span>
                                    </div>
                                )}
                                {f.email && (
                                    <div className={row}>
                                        <span className="min-w-0">
                                            <span className={lab}>
                                                {T("E-posta")}
                                                <From id={f.email.from} />
                                            </span>
                                            <a
                                                href={`mailto:${f.email.value}`}
                                                className="block truncate text-[14.5px] text-link hover:underline"
                                            >
                                                {f.email.value}
                                            </a>
                                        </span>
                                    </div>
                                )}
                            </div>
                        )}
                        {address && (
                            <div className={cn("rounded-2xl px-4 py-3", TINT)}>
                                <span className={lab}>
                                    {T("Adres")}
                                    <From id={address.from} />
                                </span>
                                <p className="mt-0.5 text-[14.5px] leading-snug">{address.value}</p>
                            </div>
                        )}
                        {r.geo && (
                            <div
                                className={cn(
                                    "flex items-center justify-between gap-3 rounded-2xl px-4 py-3",
                                    TINT,
                                )}
                            >
                                <span>
                                    <span className={lab}>{T("Koordinatlar")}</span>
                                    <span className="font-mono text-[13.5px] text-foreground/85">
                                        {coords(r)}
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    onClick={copyGeo}
                                    aria-label={T("Koordinatları kopyala")}
                                    title={T("Koordinatları kopyala")}
                                    className="grid size-9 place-items-center rounded-full text-brand-text transition-colors hover:bg-foreground/[0.08]"
                                >
                                    {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                                </button>
                            </div>
                        )}
                    </div>
                </section>
            )}
            {asking && (
                <p className="flex items-center gap-2 pt-3 text-[12.5px] text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" />
                    {T("Başka kaynaklardan ayrıntı getiriliyor")}
                </p>
            )}
        </article>
    );
}

/** Matches a media query, kept current. */
function useMedia(q: string) {
    const [on, setOn] = useState(() => typeof matchMedia !== "undefined" && matchMedia(q).matches);
    useEffect(() => {
        const m = matchMedia(q),
            f = () => setOn(m.matches);
        f();
        m.addEventListener("change", f);
        return () => m.removeEventListener("change", f);
    }, [q]);
    return on;
}

const spotOf = (r: Result): Spot => ({ name: r.title, detail: placeOf(r).address, at: r.geo! });

// Round buttons inside the search bar.
// Kinds of place a press finds around the reader, as a typed search would ("eczane"): the words are in nearkinds.ts.
const NEAR_CHIPS: { label: string; tr: string; en: string; kind: Kind }[] = [
    { label: TX("Restoranlar"), tr: "restoran", en: "restaurant", kind: "food" },
    { label: TX("Oteller"), tr: "otel", en: "hotel", kind: "hotel" },
    { label: TX("Yapılacaklar"), tr: "gezilecek yer", en: "things to do", kind: "sight" },
    { label: TX("Müzeler"), tr: "müze", en: "museum", kind: "museum" },
    { label: TX("Toplu taşıma"), tr: "toplu taşıma", en: "public transport", kind: "transit" },
    { label: TX("Eczaneler"), tr: "eczane", en: "pharmacy", kind: "pharmacy" },
    { label: TX("ATM'ler"), tr: "atm", en: "atm", kind: "bank" },
];
const BAR_BTN =
    "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand";

export default function MapsPage({
    results: given,
    selected,
    onSelect,
    href,
    newTab,
    tor,
    onOpen,
    lang,
    placeOff = [],
    q,
    loading,
    failed,
    near,
    onArea,
    onSearch,
    onBack,
}: {
    results: Result[];
    selected: string | null;
    onSelect: (url: string | null, auto?: boolean) => void;
    href: (u: string) => string;
    newTab: boolean;
    tor: boolean;
    onOpen: (r: Result) => void;
    lang: string;
    /** Place detail sources the user turned off (setting placeOff). */
    placeOff?: string[];
    q: string;
    loading: boolean;
    failed?: boolean;
    /** A search for a kind of place: where it looked, or that the area is still to be chosen. */
    near: NearState | null;
    onArea: (a: Area) => void;
    /** Runs a maps search for what is typed into the panel's box. */
    onSearch: (q: string) => void;
    /** "Aramaya dön": back to the web results for the same words. */
    onBack: () => void;
}) {
    // While a new search runs, the places found before stay on the map instead of an empty one.
    const last = useRef<Result[]>([]);
    if (given.some((r) => r.geo)) last.current = given;
    const found = given.some((r) => r.geo) || !loading ? given : last.current;
    // Places opened from "Ayrıca bu lokasyonda": not in the search's list, but they open like one of it.
    // `trail` is what was open before, so the back button steps back through them.
    const [extra, setExtra] = useState<Result[]>([]);
    const [trail, setTrail] = useState<string[]>([]);
    useEffect(() => {
        setExtra([]);
        setTrail([]);
    }, [q]);
    const results = extra.length
        ? [...found, ...extra.filter((x) => !found.some((r) => r.url === x.url))]
        : found;
    const [hovered, setHovered] = useState<string | null>(null);
    // Filters over the places found: open now, and one kind of place.
    const [openOnly, setOpenOnly] = useState(false);
    const [kind, setKind] = useState<Kind | null>(null);
    useEffect(() => {
        setOpenOnly(false);
        setKind(null);
    }, [q]);
    const geoAll = results.filter((r) => r.geo);
    const kinds = geoAll.map((r) => kindOf(placeData(r).type));
    const chips = kindChips(kinds);
    const anyHours = geoAll.some((r) => openNow(placeData(r).hours) !== null);
    const around = near?.place; // nearest first, whatever order the results page gave
    const shown = (around ? byDistance(found, around.at) : found).filter(
        (r) =>
            !r.geo ||
            ((!openOnly || openNow(placeData(r).hours) === true) &&
                (!kind || kindOf(placeData(r).type) === kind)),
    );
    // The reader's position, only once they press locate; distances count from it, else from the map's centre.
    const [me, setMe] = useState<LatLon | null>(null);
    const [locating, setLocating] = useState(false);
    const [centre, setCentre] = useState<LatLon | null>(null);
    const locate = () => {
        setLocating(true);
        myPlace()
            .then(
                (p) => {
                    setMe(p);
                    setFocus([...p] as LatLon);
                },
                () => {},
            )
            .finally(() => setLocating(false));
    };
    // Map style: kept in this browser only. The server says which styles it offers.
    // Nothing picked yet: our own vector style when the server has it, else OpenStreetMap's tiles.
    const [style, setStyleState] = useState<MapStyle | null>(() => {
        try {
            const v = localStorage.getItem("ose.mapStyle");
            return v === "std" || v === "sade" || v === "sat" ? v : null;
        } catch {
            return null;
        }
    });
    const setStyle = (v: MapStyle) => {
        setStyleState(v);
        try {
            localStorage.setItem("ose.mapStyle", v);
        } catch {
            /* private mode */
        }
    };
    const [layers, setLayers] = useState<
        { id: string; max: number; credit: string; schema?: "openmaptiles" | "protomaps" }[] | null
    >(null);
    useEffect(() => {
        fetch("/api/maplayers")
            .then((x) => (x.ok ? x.json() : null))
            .then(
                (j) => Array.isArray(j) && setLayers(j),
                () => {},
            );
    }, []);
    const sat = layers?.find((l) => l.id === "sat"),
        std = layers?.find((l) => l.id === "std"),
        vec = layers?.find((l) => l.id === "vec");
    const styles: MapStyle[] = vec
        ? ["sade", "std", ...(sat ? ["sat" as const] : [])]
        : ["std", "sade", ...(sat ? ["sat" as const] : [])];
    const picked0: MapStyle = style ?? (vec ? "sade" : "std");
    const shownStyle: MapStyle = picked0 === "sat" && layers && !sat ? "std" : picked0;
    // Places around a point are measured from that point.
    const from0 = around?.at ?? me ?? centre;
    useEffect(() => {
        if (around?.mine) setMe(around.at);
    }, [around]);
    const wide = useMedia("(min-width: 1024px)");

    // The map app is light in every theme (the script in index.astro knows /maps); the page gets its own back after it.
    useLayoutEffect(() => {
        applyTheme();
        return () => {
            setTimeout(applyTheme, 0);
        };
    }, []);

    // The map is the whole window: the page under it does not scroll.
    useEffect(() => {
        const was = document.documentElement.style.overflow;
        document.documentElement.style.overflow = "hidden";
        return () => {
            document.documentElement.style.overflow = was;
        };
    }, []);

    // On phones the panel is a sheet at the bottom, as high as the reader drags it: the map keeps its points above it.
    const scroller = useRef<HTMLDivElement>(null);
    const [sheet, setSheet] = useState(0),
        [snap, setSnap] = useState<Snap>("half");
    /** Something new to see on the map: a sheet that hides it, or shows only its head, goes to the middle. */
    const showBoth = () =>
        setSnap((s) =>
            s === "peek" ||
            s === "full" ||
            (typeof s === "number" && (s > innerHeight * 0.65 || s < innerHeight * 0.25))
                ? "half"
                : s,
        );

    // Directions: null while the places are shown.
    const [dir, setDir] = useState<{ from?: Spot; to?: Spot } | null>(null);
    const [mode, setMode] = useState<Mode>("car");
    const [when, setWhen] = useState<When>({ kind: "now", at: "" }); // public transport only
    const [route, setRoute] = useState<Route | null>(null);
    const [state, setState] = useState<RouteState>("idle");
    const [focus, setFocus] = useState<LatLon | null>(null);
    // Which of the ways the router offered is chosen (0: the best), and how long each way of travel takes.
    const [alt, setAlt] = useState(0);
    const [times, setTimes] = useState<Partial<Record<Mode, number>>>({});
    const from = dir?.from?.at,
        to = dir?.to?.at;
    useEffect(() => {
        setRoute(null);
        setFocus(null);
        setAlt(0);
        if (!from || !to) {
            setState("idle");
            return;
        }
        const ac = new AbortController();
        setState("loading");
        // A time being typed changes with every digit: asked once it rests.
        const wait = mode === "transit" && when.at ? 500 : 0;
        const timer = setTimeout(
            () =>
                findRoute(from, to, mode, tor, ac.signal, when, (tz) => {
                    if (!ac.signal.aborted) setWhen((w) => (w.tz === tz ? w : { ...w, tz }));
                }).then(
                    (r) => {
                        if (r === "none" || r === "down") setState(r);
                        else {
                            setRoute(r);
                            setState("idle");
                            setTimes((t) => ({ ...t, [mode]: r.duration }));
                        }
                    },
                    () => {},
                ),
            wait,
        );
        return () => {
            clearTimeout(timer);
            ac.abort();
        };
    }, [
        from?.[0],
        from?.[1],
        to?.[0],
        to?.[1],
        mode,
        tor,
        mode === "transit" ? when.kind + when.at + (when.at && when.tz) : "",
    ]); // eslint-disable-line react-hooks/exhaustive-deps
    // The times on the other ways of travel: asked once the shown route is in, one after the other. Not public
    // transport: its service is run by volunteers and is asked only when the reader wants it.
    useEffect(() => {
        setTimes({});
        if (!from || !to) return;
        const ac = new AbortController();
        const t = setTimeout(async () => {
            for (const m of ["car", "foot", "bike"] as Mode[]) {
                if (m === mode || ac.signal.aborted) continue;
                const r = await findRoute(from, to, m, tor, ac.signal).catch(() => null);
                if (r && typeof r === "object") setTimes((x) => ({ ...x, [m]: r.duration }));
            }
        }, 600);
        return () => {
            clearTimeout(t);
            ac.abort();
        };
    }, [from?.[0], from?.[1], to?.[0], to?.[1], tor]); // eslint-disable-line react-hooks/exhaustive-deps
    const ways = route ? [route, ...(route.alts ?? [])] : [];
    const way = ways[alt] ?? ways[0] ?? null;
    const startRoute = (r?: Result) => {
        setDir({
            from: me ? { name: T("Konumun"), at: me, mine: true } : undefined,
            to: r?.geo ? spotOf(r) : undefined,
        });
        onSelect(null);
    };
    const closeRoute = () => {
        setDir(null);
        setRoute(null);
        setState("idle");
        setFocus(null);
    };

    // A search that names one place ("Galata Kulesi") opens it at once, centred; "benzin" opens none.
    const autoFor = useRef("");
    useEffect(() => {
        if (loading || dir || !q || autoFor.current === q || !given.some((r) => r.geo)) return;
        autoFor.current = q;
        // A place named in the address (?yer=…) is already picked: the map goes to it.
        const named = selected ? given.find((x) => x.url === selected && x.geo) : undefined;
        if (named) {
            setFocus([...named.geo!] as LatLon);
            return;
        }
        if (near) return; // a kind of place names no single one
        const r = autoPick(q, given);
        if (r && !selected) {
            onSelect(r.url, true);
            setFocus([...r.geo!] as LatLon);
        }
    }, [loading, q, given]); // eslint-disable-line react-hooks/exhaustive-deps

    // Drive times on the first rows, only once the reader's position is known (one route each, through our server).
    const [eta, setEta] = useState<Record<string, number>>({});
    const etaFor = () => {
        const p = results.find((r) => r.url === selected && r.geo);
        return [...(p ? [p] : []), ...shown.filter((r) => r.geo && r !== p).slice(0, 5)];
    };
    const etaKey = etaFor()
        .map((r) => r.url)
        .join("|");
    useEffect(() => {
        if (!me || dir) return;
        const ac = new AbortController();
        (async () => {
            for (const r of etaFor()) {
                if (ac.signal.aborted) return;
                if (eta[r.url] !== undefined) continue;
                const rt = await findRoute(me, r.geo!, "car", tor, ac.signal).catch(() => null);
                if (rt && typeof rt === "object") setEta((e) => ({ ...e, [r.url]: rt.duration }));
            }
        })();
        return () => ac.abort();
    }, [me?.[0], me?.[1], etaKey, dir]); // eslint-disable-line react-hooks/exhaustive-deps

    // The box searches as you type: after a short pause, from two letters on. A newer search cancels the
    // older one (the results page aborts it); the places stay on the map until the new ones arrive.
    const [text, setText] = useState(q);
    const sent = useRef(q);
    useEffect(() => {
        if (q !== sent.current) {
            sent.current = q;
            setText(q);
            closeRoute();
        }
    }, [q]);
    useEffect(() => {
        const v = text.trim();
        if (v.length < 2 || v === sent.current) return;
        const t = setTimeout(() => {
            sent.current = v;
            closeRoute();
            onSearch(v);
        }, 450);
        return () => clearTimeout(t);
    }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
    const quick = shown.filter((r) => r.geo).map(spotOf);

    // A place picked on the map scrolls its row into view in the list.
    useEffect(() => {
        if (selected)
            document
                .querySelector(`[data-place="${CSS.escape(selected)}"]`)
                ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, [selected]);

    // No area known for a kind of place: the question comes up by itself once typing has paused (the rest may
    // name the area: "kafe kadıköy"), at once with Enter, and stays in the list for whoever closed it.
    const asking = !!near && !around && !loading && !failed;
    const [choosing, setChoosing] = useState(false);
    // A chip looks around the reader: the browser is asked for the position; without it the area question opens at once.
    const askNow = useRef(false);
    useEffect(() => {
        if (asking && askNow.current) {
            askNow.current = false;
            setChoosing(true);
        }
    }, [asking]);
    const [chipBusy, setChipBusy] = useState<string | null>(null);
    const nearMe = async (word: string) => {
        setChipBusy(word);
        setText(word);
        sent.current = word;
        setPoint(null);
        try {
            setMe(await myPlace());
            saveArea({ mine: true });
        } catch {
            askNow.current = true;
        }
        setChipBusy(null);
        onSearch(word);
    };
    useEffect(() => {
        if (!asking || text.trim() !== q) return;
        const t = setTimeout(() => setChoosing(true), 1100);
        return () => clearTimeout(t);
    }, [asking, text, q]);
    const none = !!q && !loading && !asking && !shown.some((r) => r.geo);
    const picked = !dir ? results.find((r) => r.url === selected && r.geo) : undefined;
    // Nothing searched yet: only the search bar floats over the map.
    const listing = !dir && !picked,
        bare = listing && !q;
    const back = dir
        ? T("Yerlere dön")
        : picked
          ? trail.length
              ? T("Geri")
              : T("Listeye dön")
          : q
            ? T("Aramaya dön")
            : T("Ana sayfaya dön");
    const goBack = () => {
        if (dir) return closeRoute();
        if (!picked) return onBack();
        const prev = trail[trail.length - 1];
        setTrail((t) => t.slice(0, -1));
        onSelect(prev ?? null);
    };
    // A place opened from the card's "Ayrıca bu lokasyonda" (back returns to the card) or from the base map
    // (it simply opens, as a search result would). A point with no OSM id is known by where it is.
    const openNearby = (n: Nearby | Poi, fromMap = false) => {
        const url = n.osm
            ? `https://www.openstreetmap.org/${n.osm}`
            : `https://www.openstreetmap.org/?mlat=${n.lat}&mlon=${n.lon}#map=19/${n.lat}/${n.lon}`;
        const r = {
            url,
            title: n.name,
            content: "",
            engines: ["openstreetmap"],
            score: 0,
            host: "www.openstreetmap.org",
            geo: [n.lat, n.lon],
            place: { type: n.type },
        } as unknown as Result;
        setExtra((x) => (x.some((y) => y.url === url) ? x : [...x, r]));
        if (picked && !fromMap) setTrail((t) => [...t, picked.url]);
        if (fromMap) setTrail([]);
        onSelect(url); // the map brings it into view at the zoom it has
    };
    // A point pressed on the bare map: a card at the bottom says what is there. Anything else that opens closes it.
    const [point, setPoint] = useState<LatLon | null>(null);
    useEffect(() => {
        setPoint(null);
    }, [q, selected, !!dir]);
    const tapped = (at: LatLon) => {
        setPoint(at);
        if (!wide && !bare) setSnap("peek");
    };
    const [shared, setShared] = useState(false);
    const share = (r: Result) => {
        const text = `${r.title}\n${r.geo ? coords(r) + "\n" : ""}${r.url}`;
        // The phone's own share sheet when there is one, else the clipboard.
        if (navigator.share) navigator.share({ title: r.title, text, url: r.url }).catch(() => {});
        else
            navigator.clipboard?.writeText(text).then(
                () => {
                    setShared(true);
                    setTimeout(() => setShared(false), 1500);
                },
                () => {},
            );
    };
    // A place opened or closed: the panel starts from its top.
    useEffect(() => {
        scroller.current?.scrollTo({ top: 0 });
    }, [picked?.url, !!dir]);
    useEffect(() => {
        if (picked || route) showBoth();
    }, [picked?.url, !!dir, route]); // eslint-disable-line react-hooks/exhaustive-deps
    // The panel's head (one bar: back, search, directions; or back and share on a place) stays put: only what is under
    // it scrolls.
    const head = (
        <div
            className={cn(
                "relative z-20 shrink-0",
                listing ? "p-1.5" : "pb-3 pt-2.5 lg:pt-3",
                listing && !bare && "-mx-4 lg:-mx-5",
            )}
        >
            {picked ? (
                // A place is open: round back and share, nothing else (the search comes back with the list).
                <div className="flex h-10 items-center justify-between">
                    <button
                        type="button"
                        onClick={goBack}
                        aria-label={back}
                        title={back}
                        className={ROUND_BTN}
                    >
                        <ArrowLeft className="size-[18px]" />
                    </button>
                    <button
                        type="button"
                        onClick={() => share(picked)}
                        aria-label={shared ? T("Kopyalandı") : T("Paylaş")}
                        title={shared ? T("Kopyalandı") : T("Paylaş")}
                        className={ROUND_BTN}
                    >
                        {shared ? <Check className="size-[18px]" /> : <Share2 className="size-[18px]" />}
                    </button>
                </div>
            ) : dir ? (
                <div className="flex h-10 items-center gap-2">
                    <button
                        type="button"
                        onClick={goBack}
                        aria-label={back}
                        title={back}
                        className={cn(BAR_BTN, "-ml-2")}
                    >
                        <ArrowLeft className="size-[18px]" />
                    </button>
                    <h1 className="text-[17px] font-medium">{T("Yol tarifi")}</h1>
                </div>
            ) : (
                <form
                    role="search"
                    className="flex h-11 items-center gap-0.5"
                    onSubmit={(e) => {
                        e.preventDefault();
                        const v = text.trim();
                        if (v && v !== sent.current) {
                            sent.current = v;
                            onSearch(v);
                        } else if (asking) setChoosing(true);
                    }}
                >
                    <button type="button" onClick={goBack} aria-label={back} title={back} className={BAR_BTN}>
                        <ArrowLeft className="size-[18px]" />
                    </button>
                    <input
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onFocus={() => setSnap("full")}
                        enterKeyHint="search"
                        autoComplete="off"
                        spellCheck={false}
                        aria-label={T("Haritada ara")}
                        placeholder={T("Haritada ara")}
                        className="h-full min-w-0 flex-1 bg-transparent px-1 text-[16px] caret-brand outline-none placeholder:text-muted-foreground"
                    />
                    {loading ? (
                        <Loader2
                            aria-label={T("Aranıyor…")}
                            className="mx-3 size-4 shrink-0 animate-spin text-muted-foreground"
                        />
                    ) : (
                        text && (
                            <button
                                type="button"
                                aria-label={T("Temizle")}
                                title={T("Temizle")}
                                onClick={() => setText("")}
                                className={BAR_BTN}
                            >
                                <X className="size-4" />
                            </button>
                        )
                    )}
                    <button
                        type="button"
                        onClick={() => startRoute()}
                        aria-label={T("Yol tarifi")}
                        title={T("Yol tarifi")}
                        className={cn(
                            BAR_BTN,
                            "bg-brand/12 text-brand-text hover:bg-brand/20 hover:text-brand-text dark:hover:bg-brand/25",
                        )}
                    >
                        <RouteIcon className="size-[18px]" />
                    </button>
                </form>
            )}
        </div>
    );
    const body = (
        <ScrollArea
            viewportProps={{ "data-sheet-scroll": "" }}
            viewportRef={scroller}
            hidden={bare}
            className="-mx-4 flex-auto lg:-mx-5"
            viewportClassName="px-4 pt-0.5 pb-[calc(var(--sheet-hidden,0px)+max(1rem,env(safe-area-inset-bottom)))] lg:px-5"
            barClassName="mb-6"
        >
            {dir ? (
                <div
                    onFocus={(e) => {
                        if (e.target instanceof HTMLInputElement) setSnap("full");
                    }}
                >
                    {/* room for the keyboard on a phone */}
                    <Directions
                        from={dir.from}
                        to={dir.to}
                        mode={mode}
                        onMode={setMode}
                        onFrom={(s) => setDir((d) => ({ ...d, from: s }))}
                        onTo={(s) => setDir((d) => ({ ...d, to: s }))}
                        onSwap={() => setDir((d) => ({ from: d?.to, to: d?.from }))}
                        ways={ways}
                        alt={alt}
                        onAlt={setAlt}
                        times={times}
                        state={state}
                        quick={quick}
                        near={to ?? quick[0]?.at}
                        lang={lang}
                        tor={tor}
                        onStep={(at) => setFocus([...at] as LatLon)}
                        when={when}
                        onWhen={setWhen}
                    />
                </div>
            ) : picked ? (
                <PlaceView
                    key={picked.url}
                    r={picked}
                    href={href}
                    newTab={newTab}
                    onOpen={onOpen}
                    onRoute={startRoute}
                    onNearby={openNearby}
                    tor={tor}
                    lang={lang}
                    off={placeOff}
                    eta={eta[picked.url]}
                    from={me}
                />
            ) : (
                <>
                    {asking && (
                        <div className="flex flex-col items-start gap-3 py-5">
                            <div>
                                <p className="text-[16px] font-medium">{T("Nerede arayalım?")}</p>
                                <p className="mt-0.5 text-[13.5px] text-muted-foreground">
                                    {T("Bir il, ilçe ya da mahalle seç. Yerler yakından uzağa sıralanır.")}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setChoosing(true)}
                                className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-[14.5px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
                            >
                                <MapPin className="size-4" />
                                {T("Bölge seç")}
                            </button>
                        </div>
                    )}
                    {around && (
                        <div className="pb-1 pt-1.5">
                            <div className="flex min-h-8 items-center justify-between gap-3">
                                <p className="min-w-0 truncate text-[13.5px] text-muted-foreground">
                                    {around.mine
                                        ? T("Konumuna göre, yakından uzağa")
                                        : T("{place} çevresinde, yakından uzağa", {
                                              place: around.name ?? "",
                                          })}
                                </p>
                                {!around.asked && (
                                    <button
                                        type="button"
                                        onClick={() => setChoosing(true)}
                                        className={cn(CHIP, "shrink-0")}
                                    >
                                        {T("Değiştir")}
                                    </button>
                                )}
                            </div>
                            {near?.duty && (
                                <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                                    {T(
                                        "Harita verisinde nöbet bilgisi yok, çevredeki tüm eczaneler listeleniyor.",
                                    )}
                                </p>
                            )}
                        </div>
                    )}
                    {(anyHours || chips.length > 1) && (
                        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 pt-1.5 [scrollbar-width:none] lg:-mx-5 lg:px-5">
                            {anyHours && (
                                <button
                                    type="button"
                                    aria-pressed={openOnly}
                                    onClick={() => setOpenOnly((o) => !o)}
                                    className={cn(CHIP, "shrink-0", openOnly && CHIP_ON)}
                                >
                                    <Clock3 className="size-3.5" />
                                    {T("Şu an açık")}
                                </button>
                            )}
                            {chips.length > 1 &&
                                chips.map((k) => {
                                    const Icon = KIND_ICON[k];
                                    return (
                                        <button
                                            key={k}
                                            type="button"
                                            aria-pressed={kind === k}
                                            onClick={() => setKind((c) => (c === k ? null : k))}
                                            className={cn(CHIP, "shrink-0", kind === k && CHIP_ON)}
                                        >
                                            <Icon className="size-3.5" />
                                            {T(KIND_NAME[k])}
                                        </button>
                                    );
                                })}
                        </div>
                    )}
                    {none && (
                        <p className="py-6 text-[14px] text-muted-foreground">
                            {failed
                                ? T("Sunucuya ulaşılamadı.")
                                : around
                                  ? T("Çevrede böyle bir yer bulunamadı. Başka bir bölge dene.")
                                  : T(
                                        "Haritada gösterilecek yer bulunamadı. Başka bir yer adı ya da adres dene.",
                                    )}
                        </p>
                    )}
                    <ol
                        aria-label={T("Yerler")}
                        className={cn("flex min-w-0 flex-col transition-opacity", loading && "opacity-60")}
                    >
                        {shown.map((r) => {
                            const on = r.url === selected;
                            if (!r.geo)
                                return (
                                    <li
                                        key={r.url}
                                        data-place={r.url}
                                        data-url={r.url}
                                        className="relative border-t border-foreground/[0.07] py-3.5 first:border-t-0 dark:border-white/[0.1]"
                                    >
                                        <a
                                            href={href(r.url)}
                                            target={newTab ? "_blank" : undefined}
                                            rel="noopener noreferrer"
                                            onClick={() => onOpen(r)}
                                            className="block text-[16px] font-medium leading-snug text-link hover:underline"
                                        >
                                            {r.title}
                                        </a>
                                        <p className="mt-0.5 text-[13.5px] text-foreground/70">{r.content}</p>
                                    </li>
                                );
                            const d = placeData(r),
                                dk = kindOf(d.type),
                                Icon = KIND_ICON[dk],
                                hue = KIND_HUE[dk],
                                open = openNow(d.hours);
                            const far = from0 ? distanceText(metres(from0, r.geo)) : "";
                            const line2 = [far, d.address ?? (d.type && typeText(d.type))]
                                .filter(Boolean)
                                .join(" · ");
                            return (
                                <li
                                    key={r.url}
                                    data-place={r.url}
                                    data-url={r.url}
                                    onPointerEnter={() => setHovered(r.url)}
                                    onPointerLeave={() => setHovered((h) => (h === r.url ? null : h))}
                                    className={cn(
                                        "relative border-t border-foreground/[0.07] py-3 first:border-t-0 dark:border-white/[0.1]",
                                        on &&
                                            "before:absolute before:-inset-x-3 before:inset-y-1 before:-z-10 before:rounded-xl before:bg-brand/10",
                                    )}
                                >
                                    <div className="flex items-center gap-3">
                                        <span
                                            aria-hidden
                                            style={{ backgroundColor: hue }}
                                            className={cn(
                                                "grid size-9 shrink-0 place-items-center rounded-full",
                                                hue ? "text-white" : "bg-brand text-brand-ink",
                                            )}
                                        >
                                            <Icon className="size-4" strokeWidth={2.25} />
                                        </span>
                                        <button
                                            type="button"
                                            aria-pressed={on}
                                            onClick={() => onSelect(on ? null : r.url)}
                                            className="min-w-0 flex-1 text-left focus-visible:outline-none [&:focus-visible_.name]:underline"
                                        >
                                            <span className="name block truncate text-[16px] font-medium leading-snug">
                                                {r.title}
                                            </span>
                                            {line2 && (
                                                <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
                                                    <span className="tabular-nums">{line2}</span>
                                                </span>
                                            )}
                                            {open !== null && (
                                                <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
                                                    <span
                                                        className={
                                                            open ? "text-brand-text" : "text-foreground/70"
                                                        }
                                                    >
                                                        {d.hours === "24/7"
                                                            ? T("24 saat açık")
                                                            : open
                                                              ? T("Şu an açık")
                                                              : T("Şu an kapalı")}
                                                    </span>
                                                    {d.hours !== "24/7" && <> · {hoursText(d.hours!)}</>}
                                                </span>
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => startRoute(r)}
                                            aria-label={T("Yol tarifi")}
                                            title={T("Yol tarifi")}
                                            className="group flex w-12 shrink-0 flex-col items-center gap-0.5"
                                        >
                                            <span className="grid size-9 place-items-center rounded-full bg-brand/12 text-brand-text transition-colors group-hover:bg-brand/20">
                                                <CornerUpRight className="size-[18px]" />
                                            </span>
                                            {eta[r.url] !== undefined && (!around || around.mine) && (
                                                <span className="text-[11.5px] tabular-nums text-muted-foreground">
                                                    {durationText(eta[r.url])}
                                                </span>
                                            )}
                                        </button>
                                    </div>
                                </li>
                            );
                        })}
                    </ol>
                </>
            )}
        </ScrollArea>
    );
    return (
        <div className="fixed inset-0 z-[60] bg-background">
            <MapView
                remember
                onPoi={dir ? undefined : (p) => openNearby(p, true)}
                results={picked && !shown.includes(picked) ? [...shown, picked] : shown}
                selected={selected}
                hovered={hovered}
                tor={tor}
                me={me}
                locating={locating}
                onLocate={locate}
                onRest={setCentre}
                onPick={(r) => onSelect(r?.url ?? null)}
                onTap={dir ? undefined : tapped}
                drop={point}
                dropRoom={POINT_CARD}
                fitKey={found
                    .filter((r) => r.geo)
                    .map((r) => r.url)
                    .join("|")}
                fitFor={around ? `${q}|${around.at}` : q}
                around={around?.at}
                mode={mode}
                line={way?.line}
                legs={way?.legs}
                alts={ways.map((w, i) => (i === alt ? null : w.line))}
                onAlt={setAlt}
                ends={dir ? { from, to } : undefined}
                focus={focus}
                inset={wide ? { l: 404 } : { b: Math.min(sheet, Math.round(innerHeight * 0.6)) }}
                style={shownStyle}
                styles={styles}
                onStyle={setStyle}
                satMax={sat?.max}
                vector={
                    vec ? { schema: vec.schema ?? "openmaptiles", credit: vec.credit, max: vec.max } : null
                }
                lang={locale()}
                credit={(shownStyle === "sat" ? sat?.credit : (std?.credit ?? "osm")) as "osm" | "eox" | ""}
                className="absolute inset-0"
            />

            {wide ? (
                <div
                    data-panel
                    className={cn(
                        "absolute left-3 top-3 z-10 flex max-h-[calc(100%-24px)] w-[380px] min-w-0 flex-col overflow-hidden rounded-[28px] border bg-card shadow-lg",
                        !bare && "px-5",
                    )}
                >
                    {head}
                    {body}
                </div>
            ) : (
                <SnapSheet
                    snap={snap}
                    onSnap={setSnap}
                    onHeight={setSheet}
                    bare={bare}
                    label={T("Yerler")}
                    head={head}
                >
                    {body}
                </SnapSheet>
            )}
            {point && (
                <PointCard
                    key={point.join()}
                    at={point}
                    tor={tor}
                    onClose={() => setPoint(null)}
                    left={wide ? 404 : 0}
                    bottom={wide ? 0 : sheet}
                    onOpen={(h) =>
                        openNearby(
                            {
                                name: h.name,
                                type: h.type ?? "",
                                lat: (h.at ?? point)[0],
                                lon: (h.at ?? point)[1],
                                osm: h.osm!,
                            },
                            true,
                        )
                    }
                    onRoute={(name, detail) =>
                        setDir({
                            from: me ? { name: T("Konumun"), at: me, mine: true } : undefined,
                            to: { name, detail, at: point },
                        })
                    }
                />
            )}
            {listing && (
                // Over the map: right of the panel on a wide screen, along the top on a phone (clear of the map's buttons).
                // Pills that follow the corner setting (Ayarlar → Köşeler), each icon in the colour of its pins.
                <div
                    role="toolbar"
                    aria-label={T("Çevrende ara")}
                    className={cn(
                        "absolute top-3 z-10 flex gap-2 overflow-x-auto py-0.5 [scrollbar-width:none]",
                        wide ? "left-[404px] right-16" : "left-0 right-16 px-3",
                    )}
                >
                    {NEAR_CHIPS.map(({ label, tr, en, kind: k }) => {
                        const word = uiLang() === "tr" ? tr : en,
                            on = q === word,
                            Icon = KIND_ICON[k] ?? MapPin,
                            hue = KIND_HUE[k] ?? "var(--brand)";
                        return (
                            <button
                                key={tr}
                                type="button"
                                onClick={() => nearMe(word)}
                                aria-pressed={on}
                                disabled={!!chipBusy}
                                className={cn(
                                    "inline-flex h-9 shrink-0 items-center gap-2 rounded-(--ctl-r) border px-3.5 text-[13.5px] font-medium shadow-sm transition-colors disabled:cursor-wait",
                                    on
                                        ? "border-brand/40 bg-brand/15 text-brand-text dark:bg-brand/25"
                                        : "bg-card text-foreground/90 hover:bg-accent",
                                )}
                            >
                                {chipBusy === word ? (
                                    <Loader2 className="size-4 animate-spin" />
                                ) : (
                                    <Icon className="size-4" style={{ color: on ? undefined : hue }} />
                                )}
                                {T(label)}
                            </button>
                        );
                    })}
                </div>
            )}
            <AreaPicker
                open={choosing}
                onClose={() => setChoosing(false)}
                onPick={(a) => {
                    setChoosing(false);
                    showBoth();
                    onArea(a);
                }}
                lang={lang}
                tor={tor}
                sheet={!wide}
            />
        </div>
    );
}
