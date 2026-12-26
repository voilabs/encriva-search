// Place details for the maps tab: what the map engines know about a place (phone, website, opening hours,
// wheelchair access, a photo), carried as fields instead of folded into the text. Photos come only from
// Wikimedia Commons and only through our /img proxy, so the browser never fetches one itself.
import { createHash } from 'node:crypto';
import { fetchText } from './http.js';
import { proxied } from './imgproxy.js';

const KEYS = ['type', 'address', 'hours', 'website', 'phone', 'wheelchair', 'wikidata', 'commons', 'image'];
const str = (v: unknown, max = 300) =>
    typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : undefined;

/** A Commons file name ("File:Park.jpg" or "Park.jpg") as a 500px thumbnail URL on upload.wikimedia.org. */
// Wikimedia serves only its standard thumbnail widths (500 and 960 work; 640 is refused).
export function commonsThumb(file: unknown, width = 500): string | null {
    let name = String(file || '')
        .replace(/^(File|Image|Dosya):/i, '')
        .trim()
        .replace(/ /g, '_');
    if (
        !name ||
        name.length > 240 ||
        /[\\/#?<>[\]{}|]/.test(name) ||
        !/\.(jpe?g|png|webp|gif|tiff?)$/i.test(name)
    )
        return null;
    name = name.charAt(0).toUpperCase() + name.slice(1);
    const h = createHash('md5').update(name).digest('hex'),
        e = encodeURIComponent(name);
    const ext = /\.tiff?$/i.test(name) ? '.jpg' : '';
    return `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h.slice(0, 2)}/${e}/${width}px-${e}${ext}`;
}

/**
 * The details an engine sent, kept to known fields and plain short strings. `photo` is a signed /img
 * path when the place names a Commons file or an image on an allowlisted host; a Wikidata id stays
 * for /api/placeimg to look up only when the place is opened.
 */
export type PlaceInfo = {
    type?: string;
    address?: string;
    hours?: string;
    website?: string;
    phone?: string;
    wheelchair?: string;
    wikidata?: string;
    photo?: string;
};
export function cleanPlace(p: unknown, tor = false): PlaceInfo | undefined {
    if (!p || typeof p !== 'object') return undefined;
    const out: Record<string, string> = {};
    for (const k of KEYS) {
        const v = str((p as Record<string, unknown>)[k], k === 'image' ? 600 : 300);
        if (v) out[k] = v;
    }
    if (out.website && !/^https?:\/\//i.test(out.website))
        out.website = /^www\./i.test(out.website) ? 'https://' + out.website : '';
    if (!out.website || out.website.length > 300) delete out.website;
    if (out.phone && !/^[+\d][\d\s().;/-]{3,60}$/.test(out.phone)) delete out.phone;
    if (out.wikidata && !/^Q\d{1,12}$/.test(out.wikidata)) delete out.wikidata;
    if (out.wheelchair && !['yes', 'no', 'limited', 'designated'].includes(out.wheelchair))
        delete out.wheelchair;
    // A Commons file page given as `image` (".../wiki/File:X.jpg") is the same as a `wikimedia_commons` tag.
    const page = out.image?.match(
        /^https:\/\/commons\.wikimedia\.org\/wiki\/(?:File|Dosya):([^/?#]+)$/i,
    )?.[1];
    let file = out.commons;
    if (!file && page)
        try {
            file = decodeURIComponent(page);
        } catch {
            /* not a real file name */
        }
    const photo =
        (file && proxied(commonsThumb(file), tor)) ||
        (out.image?.startsWith('https://') && proxied(out.image, tor)) ||
        undefined;
    delete out.commons;
    delete out.image;
    if (photo) out.photo = photo;
    return Object.keys(out).length ? out : undefined;
}

const cache = new Map<string, string>(); // Q id -> photo path or '' (none); a few thousand entries at most
/** The Commons photo (Wikidata P18) of a place, as a signed /img path, or null. Fetched through Tor when asked. */
export async function placeImage(qid: string, tor = false): Promise<string | null> {
    if (!/^Q\d{1,12}$/.test(qid)) return null;
    const k = qid + (tor ? '|t' : '');
    if (cache.has(k)) return cache.get(k) || null;
    const r = await fetchText(
        `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${qid}&property=P18&format=json`,
        {
            timeout: tor ? 9000 : 4000,
            headers: {
                accept: 'application/json',
                'user-agent': 'Encriva/1.0 (self-hosted metasearch; place photos)',
            },
        },
    );
    if (r.status !== 200) return null;
    let file: unknown;
    try {
        file = JSON.parse(r.text).claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    } catch {
        return null;
    }
    const photo = (file ? proxied(commonsThumb(file), tor) : null) || '';
    if (cache.size > 5000) cache.delete(cache.keys().next().value!);
    cache.set(k, photo);
    return photo || null;
}
