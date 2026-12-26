// The info panel beside the results. Brave and Yahoo already put one on the result page that the
// engines fetch, so reading it costs no extra request. Nothing of their markup survives: plain
// text, http(s) links and images that go through our own /img proxy.
import { load as loadHtml, type AnyNode, type Query } from './lib/html.js';
import type { Upstream } from './types.js';
import { proxied } from './imgproxy.js';

const clean = (s: unknown) =>
    String(s ?? '')
        .replace(/\[\d+\]/g, '')
        .replace(/\s+/g, ' ')
        .replace(/\s+([,.;)])/g, '$1')
        .trim();
const fold = (s: unknown) =>
    clean(s)
        .toLocaleLowerCase('tr')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/ı/g, 'i');
const web = (u: unknown): string | undefined => {
    try {
        const x = new URL(String(u));
        return /^https?:$/.test(x.protocol) ? x.href : undefined;
    } catch {
        return undefined;
    }
};
const cut = (s: string, n: number) =>
    s.length > n
        ? s.slice(0, s.lastIndexOf(' ', n) > n / 2 ? s.lastIndexOf(' ', n) : n).replace(/[\s,;.…]+$/, '') +
          '…'
        : s;

/** Reads one JavaScript literal (object, array, string, number) at s[i] without running it. */
export function readLiteral(s: string, i = 0): Upstream {
    let depth = 0;
    const ws = () => {
        while (/\s/.test(s[i] ?? '')) i++;
    };
    const str = () => {
        const q = s[i];
        let j = i + 1;
        while (s[j] !== q) {
            if (j >= s.length) throw new Error('unterminated string');
            j += s[j] === '\\' ? 2 : 1;
        }
        const r = s.slice(i + 1, j);
        i = j + 1;
        return r.replace(/\\(u[0-9a-f]{4}|x[0-9a-f]{2}|[\s\S])/gi, (_, c: string) =>
            c.length > 1
                ? String.fromCharCode(parseInt(c.slice(1), 16))
                : (({ n: '\n', t: '\t', r: '', b: '', f: '', v: '' } as Record<string, string>)[c] ?? c),
        );
    };
    const val = (): Upstream => {
        if (++depth > 40) throw new Error('too deep');
        ws();
        let out: Upstream;
        const c = s[i];
        if (c === '"' || c === "'") out = str();
        else if (c === '[' || c === '{') {
            const arr = c === '[',
                end = arr ? ']' : '}';
            out = arr ? [] : Object.create(null);
            i++;
            for (ws(); s[i] !== end; ws()) {
                if (i >= s.length) throw new Error('unterminated');
                if (arr) out.push(val());
                else {
                    let k: string | undefined;
                    if (s[i] === '"' || s[i] === "'") k = str();
                    else {
                        k = /^[\w$]+/.exec(s.slice(i, i + 80))?.[0];
                        if (!k) throw new Error('bad key');
                        i += k.length;
                    }
                    ws();
                    if (s[i++] !== ':') throw new Error('bad object');
                    out[k] = val();
                }
                ws();
                if (s[i] === ',') i++;
                else if (s[i] !== end) throw new Error('bad separator');
            }
            i++;
        } else {
            const m = /^(void 0|-?\d*\.?\d+(?:e[+-]?\d+)?|new Date\([^)]*\)|[\w$]+)/i.exec(
                s.slice(i, i + 80),
            );
            if (!m) throw new Error('bad literal');
            i += m[0].length;
            out =
                m[0] === 'true'
                    ? true
                    : m[0] === 'false'
                      ? false
                      : /^-?[\d.]/.test(m[0])
                        ? Number(m[0])
                        : undefined;
        }
        depth--;
        return out;
    };
    return val();
}

/** "<a>Larry Page</a><br>Sergey Brin (CEO)" -> [{t:'Larry Page',q:true},{t:', Sergey Brin (CEO)'}]; q: searchable. */
type Fact = { t: string; q?: boolean };
function factValue(html: unknown): Fact[] {
    const $ = loadHtml(String(html).replace(/<br\s*\/?>|<\/li>/gi, ' · '));
    $('style,script,sup').remove();
    const out: Fact[] = [];
    let n = 0;
    const add = (t: string, q: boolean) => {
        t = t.replace(/\[\d+\]/g, '').replace(/\s+/g, ' ');
        if (!t || n > 110) return;
        if (n + t.length > 130) t = cut(t, 130 - n);
        n += t.length;
        const last = out.at(-1);
        if (!q && last && !last.q) last.t += t;
        else out.push(q ? { t, q: true } : { t });
    };
    const walk = (el: AnyNode, q: boolean): void => {
        if (el.type === 'text') add(el.data, q);
        else if ('children' in el)
            for (const c of el.children) walk(c, q || ('name' in el && el.name === 'a'));
    };
    $.root()
        .contents()
        .each((_, el) => walk(el, false));
    while (out.length && !out[0]!.t.replace(/[\s·]/g, '')) out.shift();
    while (out.length && !out.at(-1)!.t.replace(/[\s·]/g, '')) out.pop();
    if (out.length) {
        out[0]!.t = out[0]!.t.replace(/^[\s·]+/, '');
        out.at(-1)!.t = out.at(-1)!.t.replace(/[\s·]+$/, '');
    }
    return out.map((x) => ({ ...x, t: x.t.replace(/(\s*·\s*)+\(/g, ' (').replace(/(\s*·\s*)+/g, ', ') }));
}
// What people look for first; a politician's or a company's box can start with a dozen minor rows.
const FIRST =
    /^(doğum|born|ölüm|died|kuruluş|founded|established|kurucu|founder|genel merkez|headquarters|sahibi|owner|parent|bağlı|ceo|çalışan|(number of )?employees|meslek|occupation|eş|evli|spouse|çocuk|children|ülke|country|başkent|capital|nüfus|population|yüzölçümü|alan|area|yönetmen|direct|oyuncu|starring|yazar|author|yayın|release|geliştirici|developer)/i;
const MINOR = /^(yerine ge|preceded|succeeded|başkan$|president$|görev|in office|önceki|sonraki)/i;
const rank = (k: string) => (FIRST.test(k) ? 0 : MINOR.test(k) ? 2 : 1);
// An office someone held, named after the office itself.
type Row = { k: string; v: Fact[] };
const rankOf = (f: Row) => (/^(görev süresi|in office|assumed office)/i.test(f.v[0]!.t) ? 2 : rank(f.k));
function tidyFacts(list: Row[], title: string): Row[] {
    const seen = new Set([fold(title)]);
    return list
        .filter((f) => {
            const k = fold(f.k);
            if (!k || /^\d/.test(k) || !f.v.length || SKIP.test(f.k) || seen.has(k)) return false;
            seen.add(k);
            return true;
        })
        .map((f, i) => ({ f, i }))
        .sort((a, b) => rankOf(a.f) - rankOf(b.f) || a.i - b.i)
        .slice(0, 12)
        .map((x) => x.f);
}
// Shown elsewhere in the panel, or meaningless without the page around it.
const SKIP =
    /^(resm[iî] (web )?site(si)?|official (web)?site|web ?site(si)?|website|url|internet sitesi|resim|image|logo|imza|signature|harita|map|koordinat|coordinates?|references?|kaynakça)/i;

export type Panel = {
    title: string;
    desc: string;
    extract: string;
    url?: string;
    source?: string;
    site?: string;
    img?: string;
    logo: boolean;
    facts: Row[];
    profiles: { name: string; url?: string; img?: string }[];
    ratings: { name: string; url?: string; value: number; best: number; count: number }[];
    related: { title: string; img?: string }[];
    from: string[];
};

function brave(html: string, $: Query, tor: boolean): Panel | null {
    const at = html.indexOf(',infobox:{');
    if (at < 0) return null;
    const r = readLiteral(html, at + 9)?.results?.[0];
    if (!r?.title) return null;
    const img = r.images?.[0];
    // Pictures used twice on the page are variables in the data; the markup has their address.
    const icon = new Map(
        $('#infobox .infobox-profiles-body a[href]')
            .map((_, a) => [[web($(a).attr('href')), $(a).find('img').attr('src')] as const])
            .get(),
    );
    const main = $('#infobox .infobox-header-thumbnail img, #infobox .infobox-thumbnail img')
        .first()
        .attr('src');
    return {
        title: clean(r.title),
        desc: clean(r.description),
        extract: cut(clean(loadHtml(String(r.long_desc ?? '')).text()), 420),
        url: web(r.url),
        source: clean(r.providers?.[0]?.name) || undefined,
        site: web(r.website_url),
        img: proxied(img?.src, tor) || proxied(img?.original, tor) || proxied(main, tor) || undefined,
        logo: !!img?.logo,
        facts: tidyFacts(
            (r.attributes ?? [])
                .filter((a: Upstream) => Array.isArray(a) && a[0] && a[1])
                .map(([k, v]: Upstream) => ({ k: clean(k).replace(/:$/, ''), v: factValue(v) })),
            r.title,
        ),
        profiles: (r.profiles ?? [])
            .map((p: Upstream) => ({
                name: clean(p.name),
                url: web(p.url),
                img: proxied(p.img || icon.get(web(p.url)), tor) || undefined,
            }))
            .filter((p: Panel['profiles'][number]) => p.name && p.url)
            .slice(0, 10),
        ratings: (r.ratings ?? [])
            .filter((x: Upstream) => x.ratingValue > 0 && x.bestRating > 0)
            .map((x: Upstream) => ({
                name: clean(x.profile?.name),
                url: web(x.profile?.url),
                value: x.ratingValue,
                best: x.bestRating,
                count: x.reviewCount || 0,
            }))
            .filter((x: Panel['ratings'][number]) => x.name)
            .slice(0, 3),
        related: [],
        from: ['Brave'],
    };
}

const unwrapY = (u: string | undefined) => {
    const m = /\/RU=([^/]+)/.exec(u || '');
    try {
        return web(m ? decodeURIComponent(m[1]!) : u);
    } catch {
        return undefined;
    }
};
function yahoo($: Query, tor: boolean): Panel | null {
    const box = $('#right .catKG').first();
    const title = clean(box.find('.sb-header-desktop h2').first().text()).replace(/ \([^)]*\)$/, ''); // "Tarkan (singer)"
    if (!title) return null;
    const about = box.find('.attribution-text').first().clone(),
        link = about.find('a').last();
    const source = clean(link.text()),
        url = unwrapY(link.attr('href'));
    if (source) about.html((about.html() ?? '').replace(/<a\b[\s\S]*$/, ''));
    about.find('a').closest('span').remove();
    about.find('a').remove();
    const facts = box
        .find('.info-list h5')
        .map((_, h) => {
            const v = $(h)
                .nextAll('p')
                .map((_, p) => $(p).html())
                .get()
                .join('');
            return { k: clean($(h).text()).replace(/:$/, ''), v: factValue(v) };
        })
        .get();
    const head = box.find('.related-single-tile-list').first();
    return {
        title,
        desc: clean(box.find('.sb-header-desktop p').first().text()),
        extract: cut(clean(about.text()), 420),
        url,
        source: source || undefined,
        site: unwrapY(box.find('a.website').attr('href')),
        img: proxied(box.find('.sb-header-desktop img').attr('src'), tor) || undefined,
        logo: true,
        facts: tidyFacts(facts, title),
        profiles: box
            .find('.social-media-tile-list a[href]')
            .map((_, a) => ({ name: clean($(a).text()), url: unwrapY($(a).attr('href')) }))
            .get()
            .filter((p) => p.name && p.url)
            .slice(0, 10),
        ratings: [],
        related: head
            .find('li')
            .map((_, li) => ({
                title: clean($(li).find('p').first().text() || $(li).find('img').attr('alt')),
                img: proxied($(li).find('img').attr('src'), tor) || undefined,
            }))
            .get()
            .filter((x) => x.title)
            .slice(0, 10),
        from: ['Yahoo'],
    };
}

/** The panel on an engine's result page, or null. A changed page must never break the search. */
export function panelFrom(id: string, html: string, $: () => Query, tor = false): Panel | null {
    try {
        return id === 'brave' ? brave(html, $(), tor) : id === 'yahoo' ? yahoo($(), tor) : null;
    } catch {
        return null;
    }
}

/** One panel out of what the engines had: Brave leads (it answers in the user's language), Yahoo fills the gaps. */
export function mergePanels(found: Record<string, Panel | undefined>): Panel | null {
    const a = found.brave,
        b = found.yahoo;
    if (!a || !b) return a || b || null;
    const x = fold(a.title),
        y = fold(b.title);
    if (x !== y && !x.includes(y) && !y.includes(x)) return a; // two different things: do not mix them
    const have = new Set(a.profiles.map((p) => fold(p.name)));
    return {
        ...a,
        desc: a.desc || b.desc,
        extract: a.extract || b.extract,
        url: a.url || b.url,
        source: a.source || b.source,
        site: a.site || b.site,
        ...(!a.img && b.img && { img: b.img, logo: b.logo }),
        facts: a.facts.length ? a.facts : b.facts,
        profiles: [
            ...a.profiles,
            ...b.profiles.filter((p) => !have.has(fold(p.name)) && fold(p.name) !== 'wiki'),
        ].slice(0, 10),
        related: b.related,
        from: ['Brave', 'Yahoo'],
    };
}
