// Science and reference engines. Each was written from the service's own public API documentation
// (NCBI E-utilities, Semantic Scholar Graph API, BASE HTTP API, PDBe Solr search, Wolfram|Alpha
// Full Results API) or from the site's own search page as it answers today.
import { engine, qs, clean, abs, offset, lang2, type CatalogEngine } from './kit.js';

const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const BROWSER = {
    'user-agent': UA,
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

/** Years back for a d | w | m | y filter; scholarly indexes only resolve to the year. */
const sinceYear = (t: unknown) =>
    t === 'y'
        ? new Date().getFullYear() - 1
        : t === 'm' || t === 'w' || t === 'd'
          ? new Date().getFullYear()
          : undefined;
const DAYS: Record<string, number> = { d: 1, w: 7, m: 31, y: 365 };

const env = (k: string) => (typeof process !== 'undefined' ? process.env[k] : undefined) || '';

/** Names joined, cut after a few. */
const names = (list: unknown[], n = 4) => {
    const a = list.map((x) => clean(x)).filter(Boolean);
    return a.length > n ? `${a.slice(0, n).join(', ')} et al.` : a.join(', ');
};

const strip = (s: unknown) =>
    clean(
        String(s ?? '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\u00ad/g, ''),
    );

export const SCIENCE: CatalogEngine[] = [
    engine({
        id: 'pubmed',
        name: 'PubMed',
        weight: 0.9,
        cat: 'science',
        time: (t) => (DAYS[t] ? t : null),
        // E-utilities: ESearch gives the ids, ESummary the records. The first call happens here.
        request: async (q, o) => {
            const t = typeof o.time === 'string' ? DAYS[o.time] : undefined;
            const s = await fetch(
                `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${qs({ db: 'pubmed', term: q, retmode: 'json', retmax: 10, retstart: offset(o), sort: 'relevance', reldate: t, datetype: t ? 'pdat' : undefined, tool: 'encriva' })}`,
                { signal: AbortSignal.timeout(4000) },
            );
            const ids: string[] = ((await s.json()) as any)?.esearchresult?.idlist ?? [];
            if (!ids.length) return null;
            return {
                url: `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?${qs({ db: 'pubmed', id: ids.join(','), retmode: 'json', tool: 'encriva' })}`,
            };
        },
        response: (r) => {
            const res = (r.json() as any)?.result ?? {};
            return (res.uids ?? []).map((id: string) => {
                const d = res[id] ?? {};
                const doi = (d.articleids ?? []).find((x: any) => x.idtype === 'doi')?.value;
                return {
                    url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
                    title: strip(d.title),
                    content: [
                        names((d.authors ?? []).map((a: any) => a.name)),
                        d.fulljournalname || d.source,
                        d.pubdate,
                    ]
                        .filter(Boolean)
                        .join(' · '),
                    authors: (d.authors ?? []).map((a: any) => a.name),
                    journal: d.fulljournalname || d.source,
                    date: d.sortpubdate
                        ? new Date(d.sortpubdate.replace(/\//g, '-').slice(0, 10)).toISOString()
                        : undefined,
                    doi,
                };
            });
        },
    }),

    engine({
        id: 'semantic_scholar',
        name: 'Semantic Scholar',
        weight: 0.9,
        cat: 'science',
        // Unauthenticated calls share one rate-limited pool and often get 429; SEMANTIC_SCHOLAR_KEY lifts that.
        time: (t) => (sinceYear(t) ? t : null),
        request: (q, o) => {
            const y = sinceYear(o.time),
                key = env('SEMANTIC_SCHOLAR_KEY');
            return {
                url: `https://api.semanticscholar.org/graph/v1/paper/search?${qs({ query: q, offset: offset(o), limit: 10, year: y ? `${y}-` : undefined, fields: 'title,url,abstract,year,authors,venue,externalIds,openAccessPdf,publicationDate,citationCount' })}`,
                headers: key ? { 'x-api-key': key } : undefined,
            };
        },
        response: (r) => {
            if (r.status !== 200) return [];
            const j = r.json() as any;
            return (j?.data ?? []).map((p: any) => ({
                url: p.url || `https://www.semanticscholar.org/paper/${p.paperId}`,
                title: p.title,
                content:
                    clean(p.abstract) ||
                    [names((p.authors ?? []).map((a: any) => a.name)), p.venue, p.year]
                        .filter(Boolean)
                        .join(' · '),
                authors: (p.authors ?? []).map((a: any) => a.name),
                journal: p.venue || undefined,
                date: p.publicationDate ? new Date(p.publicationDate).toISOString() : undefined,
                doi: p.externalIds?.DOI,
                pdf: p.openAccessPdf?.url || undefined,
                citations: p.citationCount,
            }));
        },
    }),

    engine({
        id: 'base',
        name: 'BASE',
        weight: 0.6,
        cat: 'science',
        // blocked from here: the BASE HTTP API only answers allow-listed IPs, and the website sits behind
        // an Anubis proof-of-work page. Written to the documented API (func=PerformSearch, format=json).
        time: (t) => (sinceYear(t) ? t : null),
        request: (q, o) => {
            const y = sinceYear(o.time);
            return {
                url: `https://api.base-search.net/cgi-bin/BaseHttpSearchInterface.fcgi?${qs({ func: 'PerformSearch', query: y ? `${q} dcyear:[${y} TO *]` : q, format: 'json', hits: 10, offset: offset(o) })}`,
            };
        },
        response: (r) => {
            if (r.status !== 200 || !r.text.trim().startsWith('{')) return [];
            const docs = (r.json() as any)?.response?.docs ?? [];
            const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
            return docs.map((d: any) => ({
                url:
                    one(d.dcidentifier) && /^https?:/.test(one(d.dcidentifier))
                        ? one(d.dcidentifier)
                        : one(d.dclink),
                title: strip(one(d.dctitle)),
                content: strip(one(d.dcdescription)).slice(0, 400),
                authors: [].concat(d.dcperson ?? d.dccreator ?? []),
                date: d.dcyear ? new Date(`${d.dcyear}-01-01`).toISOString() : undefined,
                doi: one(d.dcdoi),
            }));
        },
    }),

    engine({
        id: 'google_scholar',
        name: 'Google Scholar',
        weight: 1,
        cat: 'science',
        maxPage: 50,
        // blocked from here: scholar.google.com serves its "Verifying..." interstitial to this network.
        // Best effort from the layout of the public results page.
        time: (t) => (sinceYear(t) ? t : null),
        request: (q, o) => ({
            url: `https://scholar.google.com/scholar?${qs({ q, hl: lang2(o) || 'en', start: offset(o) || undefined, as_ylo: sinceYear(o.time), as_sdt: '0,5' })}`,
            headers: BROWSER,
        }),
        response: (r) => {
            const $ = r.$();
            return $('div.gs_r.gs_or')
                .get()
                .map((div) => {
                    const el = $(div),
                        a = el.find('h3.gs_rt a').first();
                    const meta = clean(el.find('.gs_a').text());
                    const year = /\b(19|20)\d{2}\b/.exec(meta)?.[0];
                    return {
                        url: a.attr('href'),
                        title: clean(a.text()),
                        content: clean(el.find('.gs_rs').text()) || meta,
                        authors: meta
                            ? meta.split(' - ')[0]!.split(',').map(clean).filter(Boolean)
                            : undefined,
                        date: year ? new Date(`${year}-01-01`).toISOString() : undefined,
                        pdf: el.find('.gs_or_ggsm a').attr('href') || undefined,
                    };
                });
        },
    }),

    engine({
        id: 'goodreads',
        name: 'Goodreads',
        weight: 0.6,
        cat: 'science',
        // The search page sits behind an AWS WAF JavaScript check; the JSON its own search box asks as
        // you type (/book/auto_complete) does not. One page of matches, best first.
        request: (q, o) =>
            o.page > 1
                ? null
                : {
                      url: `https://www.goodreads.com/book/auto_complete?${qs({ format: 'json', q })}`,
                      headers: {
                          ...BROWSER,
                          accept: 'application/json',
                          'accept-language': 'en-US,en;q=0.5',
                      },
                  },
        response: (r) => {
            if (r.status !== 200 || !r.text.trim().startsWith('[')) return [];
            return (r.json() as any[]).map((b: any) => ({
                url: abs(b.bookUrl, 'https://www.goodreads.com/'),
                title: clean(b.title),
                content: [
                    clean(b.author?.name),
                    b.avgRating
                        ? `${b.avgRating}★ (${Number(b.ratingsCount || 0).toLocaleString('en')} ratings)`
                        : '',
                    b.numPages ? `${b.numPages} pages` : '',
                    strip(b.description?.html).slice(0, 300),
                ]
                    .filter(Boolean)
                    .join(' · '),
                authors: b.author?.name ? [b.author.name] : undefined,
                thumb: b.imageUrl || undefined,
            }));
        },
    }),

    engine({
        id: 'bpb',
        name: 'bpb',
        weight: 0.4,
        cat: 'science',
        langs: ['de'],
        // The endpoint the site's search page (/themen/suche/) asks: its <bpb-api-endpoint> sends these
        // parameters flattened as sort[direction]=..., query[term]=..., payload[nid]=... (qs, indices).
        request: (q, o) => ({
            url: `https://www.bpb.de/bpbapi/filter/search?${qs({ page: Math.max(1, o.page) - 1, limit: 10, 'sort[direction]': 'descending', language: 'de', 'query[term]': q, 'payload[nid]': 65350, 'payload[category]': 'themes' })}`,
            headers: { ...BROWSER, accept: 'application/json', Referer: 'https://www.bpb.de/themen/suche/' },
        }),
        response: (r) => {
            const j = r.text.trim().startsWith('{') ? (r.json() as any) : null;
            return (j?.teaser ?? []).map((x: any) => {
                const t = x.teaser ?? x,
                    img = t.image?.sources?.[0]?.url;
                return {
                    url: abs(t.link?.url, 'https://www.bpb.de/'),
                    title: strip(t.title),
                    content: strip(t.text),
                    date: x.meta?.creationDate
                        ? new Date(x.meta.creationDate * 1000).toISOString()
                        : undefined,
                    thumb: img ? abs(img, 'https://www.bpb.de/') : undefined,
                };
            });
        },
    }),

    engine({
        id: 'destatis',
        name: 'Destatis',
        weight: 0.4,
        cat: 'science',
        langs: ['de'],
        request: (q, o) =>
            o.page > 1
                ? null
                : {
                      url: `https://www.destatis.de/SiteGlobals/Forms/Suche/Expertensuche_Formular.html?${qs({ templateQueryString: q })}`,
                      headers: BROWSER,
                  },
        response: (r) => {
            const $ = r.$();
            return $('div.c-result')
                .get()
                .map((div) => {
                    const el = $(div),
                        a = el.find('.c-result__heading a').first();
                    const href = a.attr('href') ?? '';
                    return {
                        url: abs(
                            href.replace(/[?&]templateQueryString=[^&]*/, ''),
                            'https://www.destatis.de/',
                        ),
                        title: clean(a.text()),
                        content: clean(
                            el.find('.c-result__heading').nextAll('p').text() || el.find('p').last().text(),
                        ),
                        kind: clean(el.find('.c-result__doctype p').text()) || undefined,
                    };
                });
        },
    }),

    engine({
        id: 'duden',
        name: 'Duden',
        weight: 0.5,
        cat: 'science',
        langs: ['de'],
        request: (q, o) => ({
            url: `https://www.duden.de/suchen/dudenonline/${encodeURIComponent(q)}${o.page > 1 ? `?page=${o.page - 1}` : ''}`,
            headers: BROWSER,
        }),
        response: (r) => {
            const $ = r.$();
            return $('section.vignette')
                .get()
                .map((s) => {
                    const el = $(s),
                        a = el.find('a.vignette__label').first();
                    return {
                        url: abs(a.attr('href'), 'https://www.duden.de/'),
                        title: strip(a.text()),
                        content: strip(el.find('.vignette__snippet').text()),
                    };
                });
        },
    }),

    engine({
        id: 'pdbe',
        name: 'PDBe',
        weight: 0.4,
        cat: 'science',
        maxPage: 1,
        // PDBe's Solr search service; one document per entry.
        request: (q) => ({
            url: `https://www.ebi.ac.uk/pdbe/search/pdb/select?${qs({ q, wt: 'json', rows: 20, group: 'true', 'group.field': 'pdb_id', 'group.ngroups': 'false', fl: 'pdb_id,title,citation_title,journal,citation_year,experimental_method,resolution,release_date,entry_authors,organism_scientific_name' })}`,
        }),
        response: (r) => {
            const groups = (r.json() as any)?.grouped?.pdb_id?.groups ?? [];
            return groups.map((g: any) => {
                const d = g.doclist?.docs?.[0] ?? {};
                const id = String(d.pdb_id ?? g.groupValue ?? '');
                const bits = [
                    [].concat(d.experimental_method ?? []).join(', '),
                    d.resolution ? `${d.resolution} Å` : '',
                    [].concat(d.organism_scientific_name ?? [])[0] ?? '',
                    d.citation_title
                        ? `${d.citation_title}${d.journal ? ` (${d.journal}${d.citation_year ? ` ${d.citation_year}` : ''})` : ''}`
                        : '',
                ];
                return {
                    url: `https://www.ebi.ac.uk/pdbe/entry/pdb/${id}`,
                    title: `${id.toUpperCase()}: ${clean(d.title)}`,
                    content: bits.filter(Boolean).join(' · '),
                    authors: d.entry_authors,
                    date: d.release_date ? new Date(d.release_date).toISOString() : undefined,
                    thumb: id
                        ? `https://www.ebi.ac.uk/pdbe/static/entry/${id}_deposited_chain_front_image-200x200.png`
                        : undefined,
                };
            });
        },
    }),

    engine({
        id: 'wolframalpha',
        name: 'Wolfram|Alpha',
        weight: 0.7,
        cat: 'science',
        maxPage: 1,
        timeout: 6000,
        key: 'WOLFRAM_APPID',
        // Full Results API; needs the operator's AppID (WOLFRAM_APPID). Without it the engine sits out.
        request: (q) => {
            const appid = env('WOLFRAM_APPID');
            if (!appid) return null;
            return {
                url: `https://api.wolframalpha.com/v2/query?${qs({ input: q, appid, output: 'json', format: 'plaintext,image' })}`,
            };
        },
        response: (r) => {
            const res = (r.json() as any)?.queryresult;
            if (!res?.success) return [];
            const url = `https://www.wolframalpha.com/input?${qs({ i: r.reqQuery })}`;
            const pods: any[] = res.pods ?? [];
            const text = (p: any) =>
                (p?.subpods ?? [])
                    .map((s: any) => clean(s.plaintext))
                    .filter(Boolean)
                    .join('; ');
            const input = pods.find((p) => p.id === 'Input'),
                main = pods.find((p) => p.primary) ?? pods.find((p) => p.id !== 'Input');
            const img = main?.subpods?.[0]?.img?.src;
            return [
                {
                    url,
                    title: text(input) || r.reqQuery,
                    content: pods
                        .filter((p) => p.id !== 'Input')
                        .slice(0, 4)
                        .map((p) => `${p.title}: ${text(p)}`)
                        .filter((s) => !s.endsWith(': '))
                        .join(' · '),
                    answer: text(main) || undefined,
                    thumb: img || undefined,
                },
            ];
        },
    }),
];
