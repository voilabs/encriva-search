// More about a place opened on the maps tab, gathered by this server from other map and knowledge
// services (the browser asks only us): OpenStreetMap's full tags (Overpass), Wikidata, Wikipedia,
// Wikimedia Commons photos taken nearby and, with an operator key, Foursquare. Each source is optional
// (setting placeSources); one that fails or times out is left out quietly. Every field says where it came from.
import { fetchText } from './http.js';
import { proxied } from './imgproxy.js';
import { commonsThumb } from './place.js';
import { SealedMap } from './vault.js';
import type { Upstream } from './types.js';

/** A place opened on the map: { osm: "node/123", wikidata: "Q1", lat, lon, name }. */
export type PlaceRef = { osm?: string; wikidata?: string; lat?: number; lon?: number; name?: string };
/** What one source said about a place; FIELDS lists the ones the panel shows. */
type Part = Record<string, unknown> & {
    photo?: string;
    photos?: string[];
    credits?: Record<string, string>;
    wikidata?: string;
};
type Json = { timeout?: number; headers?: Record<string, string>; method?: string; body?: string };

const FSQ_KEY = process.env.FOURSQUARE_KEY || '';
const UA = 'Encriva/1.0 (self-hosted metasearch; place details)';

/** The sources, in the order their answers win. `key`: needs an operator key, absent when it is not set. */
export const PLACE_SOURCES: { id: string; name: string; desc: string; key?: string }[] = [
    {
        id: 'osm',
        name: 'OpenStreetMap',
        desc: 'Açılış saatleri, telefon, mutfak ve diğer tüm etiketler (Overpass)',
    },
    { id: 'wikidata', name: 'Wikidata', desc: 'Resmî site, telefon, kuruluş yılı ve kısa tanım' },
    { id: 'wikipedia', name: 'Wikipedia', desc: 'Yerin ansiklopedi özeti' },
    { id: 'commons', name: 'Wikimedia Commons', desc: 'Yakınında çekilmiş fotoğraflar' },
    {
        id: 'foursquare',
        name: 'Foursquare',
        desc: 'Puan, kategori, saatler ve iletişim',
        key: 'FOURSQUARE_KEY',
    },
];
export const placeSources = () =>
    PLACE_SOURCES.filter((s) => !s.key || process.env[s.key]).map(({ id, name, desc }) => ({
        id,
        name,
        desc,
    }));

const str = (v: unknown, max = 300): string | undefined =>
    typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : undefined;
const json = async (url: string, opts: Json = {}): Promise<Upstream> => {
    const r = await fetchText(url, {
        timeout: opts.timeout ?? 5000,
        headers: { accept: 'application/json', 'user-agent': UA, ...opts.headers },
        method: opts.method,
        body: opts.body,
    });
    if (r.status !== 200) throw new Error('status ' + r.status);
    return JSON.parse(r.text);
};
const site = (v: unknown) => {
    const s = str(v);
    if (!s) return;
    const u = /^www\./i.test(s) ? 'https://' + s : s;
    return /^https?:\/\/[^\s]+$/i.test(u) ? u : undefined;
};
const phone = (v: unknown) => {
    const s = str(v, 80);
    return s && /^[+\d][\d\s().;/-]{3,60}$/.test(s) ? s : undefined;
};

/** OSM tags as our fields. Exported for the tests. */
export function fromOsmTags(t: Record<string, string> = {}) {
    const addr = [
        t['addr:street'] && [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '),
        t['addr:district'] || t['addr:suburb'],
        t['addr:city'],
    ]
        .filter(Boolean)
        .join(', ');
    const yes = (k: string) => t[k] === 'yes' || t[k] === 'only';
    // "Good to know" facts, as ids the panel has a label and an icon for.
    const features = [
        ['outdoor', yes('outdoor_seating')],
        ['takeaway', yes('takeaway')],
        ['delivery', yes('delivery')],
        ['wifi', /^(wlan|yes|wifi)$/.test(t.internet_access ?? '')],
        ['reservation', /^(yes|recommended|required)$/.test(t.reservation ?? '')],
        ['toilets', yes('toilets')],
        ['no_smoking', t.smoking === 'no'],
        ['smoking', /^(yes|separated|isolated|outside)$/.test(t.smoking ?? '')],
        ['dogs', /^(yes|leashed)$/.test(t.dog ?? '')],
        ['ac', yes('air_conditioning')],
        ['cards', yes('payment:credit_cards') || yes('payment:cards') || yes('payment:debit_cards')],
        ['vegetarian', /^(yes|only)$/.test(t['diet:vegetarian'] ?? '')],
        ['vegan', /^(yes|only)$/.test(t['diet:vegan'] ?? '')],
        ['kids', yes('changing_table') || yes('highchair') || yes('kids_area')],
        ['free', t.fee === 'no'],
        ['fee', t.fee === 'yes'],
    ]
        .filter(([, on]) => on)
        .map(([id]) => id as string);
    return {
        hours: str(t.opening_hours),
        phone: phone(t.phone || t['contact:phone']),
        website: site(t.website || t['contact:website'] || t.url),
        email: str(t.email || t['contact:email'], 120)?.match(/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i)?.[0],
        cuisine: str(t.cuisine, 120)
            ?.split(';')
            .map((x) => x.trim().replace(/_/g, ' '))
            .filter(Boolean)
            .slice(0, 4)
            .join(', '),
        wheelchair: ['yes', 'no', 'limited', 'designated'].includes(t.wheelchair ?? '')
            ? t.wheelchair
            : undefined,
        address: addr || undefined,
        description: str(t.description, 400),
        features: features.length ? features : undefined,
        wikidata: /^Q\d{1,12}$/.test(t.wikidata ?? '') ? t.wikidata : undefined,
        photo: t.wikimedia_commons?.startsWith('File:')
            ? (commonsThumb(t.wikimedia_commons) ?? undefined)
            : undefined,
    };
}

async function osm({ osm, lat, lon, name }: PlaceRef) {
    let q: string;
    const m = /^(node|way|relation)\/(\d{1,12})$/.exec(osm ?? '');
    if (m) q = `${m[1]}(${m[2]});`;
    else if (name && Number.isFinite(lat) && Number.isFinite(lon))
        q = `nwr(around:40,${lat},${lon})["name"=${JSON.stringify(name.slice(0, 100))}];`;
    else return null;
    const j = await json('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        body: 'data=' + encodeURIComponent(`[out:json][timeout:3];${q}out tags 1;`),
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        timeout: 3500,
    });
    const t = j.elements?.[0]?.tags;
    return t ? fromOsmTags(t) : null;
}

/** Named places around this one (Photon's reverse search over OpenStreetMap: one quick request). */
async function nearby({ lat, lon, name, osm: self }: PlaceRef) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const j = await json(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=20&radius=0.25`, {
        timeout: 2500,
    });
    const T: Record<string, string> = { N: 'node', W: 'way', R: 'relation' },
        seen = new Set([String(name ?? '').toLocaleLowerCase('tr')]);
    const out: { name: string; type: string; lat: number; lon: number; osm: string }[] = [];
    for (const f of j.features ?? []) {
        const p = f.properties ?? {},
            c = f.geometry?.coordinates;
        const n = str(p.name, 80),
            key = n?.toLocaleLowerCase('tr');
        if (
            !n ||
            !key ||
            seen.has(key) ||
            !Array.isArray(c) ||
            !T[p.osm_type] ||
            `${T[p.osm_type]}/${p.osm_id}` === self
        )
            continue;
        if (
            !/^(amenity|tourism|shop|leisure|historic|man_made|building)$/.test(p.osm_key ?? '') ||
            /^(yes|apartments|house|residential|government|bench|waste_basket|toilets|parking_entrance)$/.test(
                p.osm_value ?? '',
            )
        )
            continue;
        seen.add(key);
        out.push({
            name: n,
            type: String(p.osm_value ?? '').replace(/_/g, ' '),
            lat: c[1],
            lon: c[0],
            osm: `${T[p.osm_type]}/${p.osm_id}`,
        });
        if (out.length >= 10) break;
    }
    return out.length ? { nearby: out } : null;
}

async function wikidataEntity(qid: string, lang: string): Promise<Upstream> {
    const j = await json(
        `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=claims|descriptions|sitelinks&languages=${lang}|en&sitefilter=${lang}wiki|enwiki&format=json`,
    );
    return j.entities?.[qid];
}
function fromWikidata(e: Upstream, lang: string): Part {
    const c = (p: string) => e?.claims?.[p]?.[0]?.mainsnak?.datavalue?.value;
    const year = /^\+(\d{3,4})-/.exec(c('P571')?.time ?? '')?.[1];
    const file = c('P18');
    return {
        website: site(c('P856')),
        phone: phone(c('P1329')),
        founded: year,
        description: str(e?.descriptions?.[lang]?.value ?? e?.descriptions?.en?.value, 200),
        photo: typeof file === 'string' ? (commonsThumb(file) ?? undefined) : undefined,
    };
}

async function wikipedia(e: Upstream, lang: string): Promise<Part | null> {
    const link = e?.sitelinks?.[lang + 'wiki'] ?? e?.sitelinks?.enwiki;
    if (!link) return null;
    const wl = link.site.replace(/wiki$/, '');
    const j = await json(
        `https://${wl}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(link.title.replace(/ /g, '_'))}`,
    );
    const text = str(j.extract, 1200);
    return text
        ? {
              summary: text.length > 420 ? text.slice(0, text.lastIndexOf('. ', 420) + 1 || 420) : text,
              wiki: `https://${wl}.wikipedia.org/wiki/${encodeURIComponent(link.title.replace(/ /g, '_'))}`,
          }
        : null;
}

async function commons({ lat, lon }: PlaceRef): Promise<Part | null> {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    // Commons says where each thumbnail is (thumb.wikimedia.org now); building the address ourselves breaks.
    const j = await json(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=80&ggsnamespace=6&ggslimit=15&prop=imageinfo&iiprop=url|mime|extmetadata&iiextmetadatafilter=Artist|LicenseShortName&iiurlwidth=500&format=json`,
    );
    const pages: Upstream[] = Object.values(j.query?.pages ?? {}).sort(
        (a: Upstream, b: Upstream) => (a.index ?? 0) - (b.index ?? 0),
    );
    const photos: { url: string; meta: Upstream }[] = pages
        .filter(
            (p) =>
                /^image\/(jpeg|png|webp)$/.test(p.imageinfo?.[0]?.mime ?? '') &&
                !/\b(map|plan|logo|diagram|harita)\b/i.test(p.title ?? ''),
        )
        .sort((a, b) => Number(/panoramio/i.test(a.title)) - Number(/panoramio/i.test(b.title))) // old phone snapshots last
        .map((p) => ({
            url: String(p.imageinfo[0].thumburl ?? '').replace(/\?.*$/, ''),
            meta: p.imageinfo[0].extmetadata,
        }))
        .filter((x) => /^https:\/\/(thumb|upload)\.wikimedia\.org\/wikipedia\/commons\/thumb\//.test(x.url))
        .slice(0, 4);
    // CC BY / BY-SA ask for the author and the licence next to the photo.
    const text = (v: unknown) =>
        String(v ?? '')
            .replace(/<[^>]*>/g, ' ')
            .replace(/&[a-z#0-9]+;/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 80);
    const credits = Object.fromEntries(
        photos
            .map((x) => [
                x.url,
                [text(x.meta?.Artist?.value), text(x.meta?.LicenseShortName?.value)]
                    .filter(Boolean)
                    .join(' · '),
            ])
            .filter(([, c]) => c),
    );
    return photos.length ? { photos: photos.map((x) => x.url), credits } : null;
}

async function foursquare({ lat, lon, name }: PlaceRef): Promise<Part | null> {
    if (!FSQ_KEY || !name || !Number.isFinite(lat)) return null;
    const head = { authorization: 'Bearer ' + FSQ_KEY, 'x-places-api-version': '2025-06-17' };
    const j = await json(
        `https://places-api.foursquare.com/places/search?ll=${lat},${lon}&radius=150&limit=1&query=${encodeURIComponent(name.slice(0, 100))}&fields=fsq_place_id,name,categories,tel,website,location,hours,rating,stats`,
        { headers: head, timeout: 3000 },
    );
    const p = j.results?.[0];
    if (!p) return null;
    // Tips: short notes people left there, the only reviews we can get without scraping anyone.
    let tips: { text?: string; date?: string }[] | undefined;
    if (/^[\w-]{8,40}$/.test(p.fsq_place_id ?? '')) {
        const t = await json(
            `https://places-api.foursquare.com/places/${p.fsq_place_id}/tips?limit=6&sort=POPULAR`,
            { headers: head, timeout: 3000 },
        ).catch(() => null);
        tips = (Array.isArray(t) ? t : (t?.results ?? []))
            .map((x: Upstream) => ({ text: str(x.text, 400), date: str(x.created_at, 40) }))
            .filter((x: { text?: string }) => x.text)
            .slice(0, 6);
    }
    const count = Number(p.stats?.total_ratings);
    return {
        category: str(p.categories?.[0]?.name, 60),
        phone: phone(p.tel),
        website: site(p.website),
        address: str(p.location?.formatted_address),
        hours: str(p.hours?.display, 200),
        rating:
            typeof p.rating === 'number' && p.rating >= 0 && p.rating <= 10
                ? Math.round(p.rating * 10) / 10
                : undefined,
        ratings: Number.isInteger(count) && count > 0 ? count : undefined,
        tips: tips?.length ? tips : undefined,
    };
}

// Names compared loosely: "Galata Kulesi" and "Galata kulesi (İstanbul)" are the same place.
const norm = (x: unknown) =>
    String(x ?? '')
        .toLocaleLowerCase('tr')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
export const sameName = (a: unknown, b: unknown) => {
    const x = norm(a),
        y = norm(b);
    return (
        x.length >= 3 &&
        y.length >= 3 &&
        (x === y || (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x))))
    );
};

/**
 * Wikipedia's article about the place, found by position (one quick request: the summary and the
 * Wikidata id together), so neither waits for OpenStreetMap to name the item.
 */
async function wikiNear(
    { lat, lon, name, wikidata }: PlaceRef,
    lang: string,
): Promise<{ qid?: string; summary?: string; wiki: string } | null> {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !name) return null;
    const j = await json(
        `https://${lang}.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=400&ggslimit=10&prop=pageprops|extracts&ppprop=wikibase_item&exintro=1&explaintext=1&exlimit=10&exsentences=4&format=json`,
        { timeout: 3000 },
    );
    const pages: Upstream[] = Object.values(j.query?.pages ?? {});
    const p =
        pages.find((x) => wikidata && x.pageprops?.wikibase_item === wikidata) ??
        pages.find((x) => sameName(x.title, name));
    if (!p) return null;
    const text = str(p.extract, 1200);
    return {
        qid: p.pageprops?.wikibase_item,
        summary: text
            ? text.length > 420
                ? text.slice(0, text.lastIndexOf('. ', 420) + 1 || 420)
                : text
            : undefined,
        wiki: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
    };
}

/** The first of these that gives something, or null once all have given nothing. */
const firstOf = <T>(ps: Promise<T | null | undefined>[]) =>
    new Promise<T | null>((done) => {
        let left = ps.length;
        if (!left) done(null);
        for (const p of ps)
            p.then(
                (v) => {
                    if (v) done(v);
                    else if (!--left) done(null);
                },
                () => {
                    if (!--left) done(null);
                },
            );
    });

const FIELDS = [
    'category',
    'address',
    'hours',
    'phone',
    'website',
    'email',
    'cuisine',
    'features',
    'wheelchair',
    'rating',
    'ratings',
    'tips',
    'founded',
    'description',
    'summary',
    'wiki',
    'nearby',
];
const ORDER = PLACE_SOURCES.map((s) => s.id);

/** What the sources said so far, merged: per field the first source in PLACE_SOURCES' order wins. */
export type Details = {
    fields: Record<string, { value: unknown; from: string }>;
    answered: string[];
    photos: { src: string | null; from: string; page?: string; credit?: string }[];
};
function merge(parts: Record<string, Part>, tor: boolean): Details {
    const fields: Details['fields'] = {},
        photos: { url: string; from: string }[] = [],
        answered: string[] = [];
    for (const id of ORDER) {
        const v = parts[id];
        if (!v) continue;
        answered.push(id);
        for (const k of FIELDS)
            if (v[k] !== undefined && v[k] !== '' && !fields[k]) fields[k] = { value: v[k], from: id };
        for (const p of [v.photo, ...(v.photos ?? [])])
            if (p && !photos.some((x) => x.url === p) && photos.length < 5) photos.push({ url: p, from: id });
    }
    const credits: Record<string, string> = Object.assign(
        {},
        ...Object.values(parts).map((v) => v.credits ?? {}),
    );
    return {
        fields,
        answered,
        photos: photos
            .map((p) => ({
                src: proxied(p.url, tor),
                from: p.from,
                ...(commonsPage(p.url) && { page: commonsPage(p.url)! }),
                ...(credits[p.url] && { credit: credits[p.url] }),
            }))
            .filter((p) => p.src),
    };
}

/** The Commons page of a Commons thumbnail (author and licence are there), or null. */
export function commonsPage(url: unknown): string | null {
    const m =
        /^https:\/\/(?:thumb|upload)\.wikimedia\.org\/wikipedia\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+)\//.exec(
            String(url),
        );
    return m ? `https://commons.wikimedia.org/wiki/File:${m[1]}` : null;
}

// Finished answers per place, for half an hour: opening a place twice asks nobody twice. Sealed like the
// search cache (src/vault.ts): the operator cannot read which places were looked at.
const done = new SealedMap<string, { at: number; value: Details }>();
const CACHE_MS = 30 * 60_000;

/**
 * Asks the chosen sources all at once, each with its own short timeout, and merges their answers;
 * every field carries the id of the source it came from. `onUpdate` gets the merged state each time a
 * source answers, so the panel can show OpenStreetMap at once and fill in the rest as it comes.
 * place: { osm: "node/123", wikidata: "Q1", lat, lon, name }.
 */
export async function placeDetails(
    place: PlaceRef,
    { sources = ORDER, lang = 'tr', tor = false }: { sources?: string[]; lang?: string; tor?: boolean } = {},
    onUpdate?: (d: Details) => void,
): Promise<Details> {
    const on = new Set(sources.filter((s) => placeSources().some((x) => x.id === s)));
    const l = /^[a-z]{2}$/.test(lang) ? lang : 'en';
    const key = JSON.stringify([
        place.osm,
        place.wikidata,
        place.lat?.toFixed?.(5),
        place.lon?.toFixed?.(5),
        place.name,
        l,
        [...on].sort(),
        !!tor,
    ]);
    const hit = done.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) {
        onUpdate?.(hit.value);
        return hit.value;
    }
    const parts: Record<string, Part> = {};
    const settle = <T>(p: Promise<T>): Promise<T | null> =>
        p.then(
            (v) => v,
            () => null,
        );
    const put =
        (id: string) =>
        <T extends Part | null | undefined>(v: T): T => {
            if (v) {
                parts[id] = { ...parts[id], ...v };
                onUpdate?.(merge(parts, tor));
            }
            return v;
        };
    const osmP = on.has('osm') ? settle(osm(place)).then(put('osm')) : Promise.resolve(null);
    const wantWiki = on.has('wikidata') || on.has('wikipedia');
    const nearP = wantWiki ? settle(wikiNear(place, l)) : Promise.resolve(null);
    // The Wikidata item: the place's own, else whichever of OpenStreetMap and Wikipedia names it first.
    const qidP: Promise<string | null | undefined> = place.wikidata
        ? Promise.resolve(place.wikidata)
        : firstOf<string>([osmP.then((o) => o?.wikidata), nearP.then((n) => n?.qid)]);
    const entityP = wantWiki
        ? qidP.then((q) => (q && /^Q\d{1,12}$/.test(q) ? settle(wikidataEntity(q, l)) : null))
        : Promise.resolve(null);
    await Promise.all([
        osmP,
        on.has('wikidata')
            ? entityP.then((e) => (e ? fromWikidata(e, l) : null)).then(put('wikidata'))
            : null,
        on.has('wikipedia')
            ? nearP
                  .then((n): Part | null | Promise<Part | null> =>
                      n?.summary ? n : entityP.then((e) => (e ? settle(wikipedia(e, l)) : null)),
                  )
                  .then(put('wikipedia'))
            : null,
        on.has('commons') ? settle(commons(place)).then(put('commons')) : null,
        // Places around it come from OpenStreetMap too (through Photon), so they follow that switch.
        on.has('osm') ? settle(nearby(place)).then(put('osm')) : null,
        on.has('foursquare') ? settle(foursquare(place)).then(put('foursquare')) : null,
    ]);
    const value = merge(parts, tor);
    if (done.size > 500) done.delete(done.keys().next().value!);
    done.set(key, { at: Date.now(), value });
    return value;
}
