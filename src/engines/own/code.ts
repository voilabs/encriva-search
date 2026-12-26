// Code and package indexes. Each adapter was written from the site's own public API docs or from
// the live page markup, inspected by hand.
import { abs, clean, engine, offset, qs, type CatalogEngine } from './kit.js';

const UA = { 'user-agent': 'encriva-search/1.0', accept: 'application/json' };
const q1 = (s: string) => encodeURIComponent(s);
const cut = (s: unknown, n = 300) => {
    const t = clean(s);
    return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
const join = (...p: unknown[]) => p.map(clean).filter(Boolean).join(' · ');
const iso = (d: unknown) => {
    if (!d) return undefined;
    const t = typeof d === 'number' ? new Date(d < 1e12 ? d * 1000 : d) : new Date(String(d));
    return Number.isNaN(+t) ? undefined : t.toISOString();
};
const arr = (x: unknown): any[] => (Array.isArray(x) ? x : []);

export const CODE: CatalogEngine[] = [
    // pypi.org answers every search page with a JavaScript browser challenge and has no search API, so this
    // asks the public ecosyste.ms package index (https://packages.ecosyste.ms/docs), limited to pypi.org.
    engine({
        id: 'pypi',
        name: 'PyPI',
        weight: 0.8,
        cat: 'code',
        request: (q, o) => ({
            url: `https://packages.ecosyste.ms/api/v1/search?${qs({ q, registry: 'pypi.org', page: o.page, per_page: 20 })}`,
            headers: UA,
        }),
        response: (r) =>
            arr(r.json()?.results)
                .filter((p) => p?.name)
                .map((p) => ({
                    url: `https://pypi.org/project/${q1(p.name)}/`,
                    title: `${p.name} ${p.latest_release_number ?? ''}`.trim(),
                    content: join(
                        cut(p.description),
                        p.dependent_packages_count
                            ? `${Number(p.dependent_packages_count).toLocaleString('en')} dependent packages`
                            : '',
                    ),
                })),
    }),
    engine({
        id: 'metacpan',
        name: 'MetaCPAN',
        weight: 0.5,
        cat: 'code',
        // collapsed=1 gives one hit per distribution; size 10 halves the bytes of a page (each hit carries its docs).
        request: (q, o) => ({
            url: `https://fastapi.metacpan.org/v1/search/web?${qs({ q, size: 10, from: offset(o, 10), collapsed: 1 })}`,
            headers: UA,
        }),
        response: (r) =>
            arr(r.json()?.results).map((g) => {
                const h = g?.hits?.[0];
                if (!h) return null;
                const mod = h.module?.[0]?.name || h.documentation;
                return {
                    url: mod
                        ? `https://metacpan.org/pod/${mod}`
                        : `https://metacpan.org/dist/${h.distribution}`,
                    title: mod || h.distribution,
                    content: cut(h.abstract || h.description),
                    author: h.author,
                    date: iso(h.date),
                };
            }),
    }),
    engine({
        id: 'nuget',
        name: 'NuGet',
        weight: 0.7,
        cat: 'code',
        request: (q, o) => ({
            url: `https://azuresearch-usnc.nuget.org/query?${qs({ q, skip: offset(o, 20), take: 20, prerelease: false, semVerLevel: '2.0.0' })}`,
            headers: UA,
        }),
        response: (r) =>
            arr(r.json()?.data).map((p) => ({
                url: `https://www.nuget.org/packages/${p.id}`,
                title: `${p.id} ${p.version ?? ''}`.trim(),
                content: join(
                    cut(p.description || p.summary),
                    p.totalDownloads != null
                        ? `${Number(p.totalDownloads).toLocaleString('en')} downloads`
                        : '',
                ),
                author: arr(p.authors).join(', ') || undefined,
                thumbnail: p.iconUrl,
            })),
    }),
    engine({
        id: 'pkg_go_dev',
        name: 'pkg.go.dev',
        weight: 0.7,
        cat: 'code',
        maxPage: 1,
        request: (q) => ({ url: `https://pkg.go.dev/search?${qs({ q, m: 'package' })}` }),
        response: (r) => {
            const $ = r.$();
            return $('.SearchSnippet')
                .map(function () {
                    const s = $(this),
                        a = s.find('a[data-test-id="snippet-title"]').first();
                    return {
                        url: abs(a.attr('href'), 'https://pkg.go.dev/'),
                        title: clean(a.text()),
                        content: join(
                            s.find('.SearchSnippet-synopsis').text(),
                            s.find('[data-test-id="snippet-license"]').text(),
                        ),
                        date: iso(clean(s.find('[data-test-id="snippet-published"]').text())),
                    };
                })
                .get();
        },
    }),
    // hex.pm's search page: about 16 KB compressed for a page of 30, where api/packages sends some 370 KB
    // uncompressed (every package with all its releases) for the same results.
    engine({
        id: 'hex',
        name: 'Hex',
        weight: 0.5,
        cat: 'code',
        request: (q, o) => ({
            url: `https://hex.pm/packages?${qs({ search: q, sort: 'recent_downloads', page: o.page > 1 ? o.page : undefined })}`,
            headers: { 'user-agent': UA['user-agent'], accept: 'text/html' },
        }),
        response: (r) => {
            const $ = r.$();
            return $('li:has(a.text-xl[href^="/packages/"])')
                .map(function () {
                    const e = $(this),
                        a = e.find('a.text-xl[href^="/packages/"]').first(),
                        ver = clean(a.next('a').text());
                    const dl = clean(e.find('.tabular-nums').first().text());
                    return {
                        url: abs(a.attr('href'), 'https://hex.pm/'),
                        title: `${clean(a.text())} ${ver.replace(/^v/, '')}`.trim(),
                        content: join(cut(e.find('p').first().text()), dl ? `${dl} recent downloads` : ''),
                        date: iso(e.find('span[title]').first().attr('title')),
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'lib_rs',
        name: 'lib.rs',
        weight: 0.6,
        cat: 'code',
        maxPage: 1,
        request: (q) => ({ url: `https://lib.rs/search?${qs({ q })}` }),
        response: (r) => {
            const $ = r.$();
            return $('#results li > a')
                .map(function () {
                    const a = $(this);
                    return {
                        url: abs(a.attr('href'), 'https://lib.rs/'),
                        title: join(a.find('h4').text(), a.find('.version').text()),
                        content: join(
                            a.find('.desc').text(),
                            a
                                .find('.k')
                                .map(function () {
                                    return clean($(this).text());
                                })
                                .get()
                                .join(' '),
                        ),
                    };
                })
                .get();
        },
    }),
    // gitea.com's explore page. Its repos/search API answers anonymous callers with 429 ("search is busy")
    // whenever it is loaded, while the page keeps answering.
    engine({
        id: 'gitea',
        name: 'Gitea',
        weight: 0.5,
        cat: 'code',
        request: (q, o) => ({
            url: `https://gitea.com/explore/repos?${qs({ q, sort: 'moststars', page: o.page > 1 ? o.page : undefined })}`,
            headers: { 'user-agent': UA['user-agent'], accept: 'text/html' },
        }),
        response: (r) => {
            const $ = r.$();
            return $('.flex-divided-list > .item')
                .map(function () {
                    const e = $(this),
                        names = e.find('.item-title a.name'),
                        a = names.last();
                    const body = e
                        .find('.item-body')
                        .filter((_, el) => !$(el).find('relative-time').length)
                        .first();
                    const stars = clean(e.find('a[href$="/stars"] span').last().text());
                    return {
                        url: abs(a.attr('href'), 'https://gitea.com/'),
                        title: names
                            .map(function () {
                                return clean($(this).text());
                            })
                            .get()
                            .join('/'),
                        content: join(
                            cut(body.text()),
                            e.find('.item-trailing a.flex-text-block').first().text(),
                            stars && stars !== '0' ? `${stars} stars` : '',
                        ),
                        author: clean(names.first().text()) || undefined,
                        date: iso(e.find('relative-time').attr('datetime')),
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'microsoft_learn',
        name: 'Microsoft Learn',
        weight: 0.7,
        cat: 'code',
        request: (q, o) => {
            const l =
                o.lang && o.lang !== 'all'
                    ? (o.lang.includes('-') ? o.lang : `${o.lang}-${o.lang}`).toLowerCase()
                    : 'en-us';
            return {
                url: `https://learn.microsoft.com/api/search?${qs({ search: q, locale: l, $top: 10, $skip: offset(o, 10), expandScope: true })}`,
                headers: UA,
            };
        },
        response: (r) =>
            arr(r.json()?.results).map((x) => ({
                url: x.url,
                title: x.title,
                content: cut(String(x.description ?? '').replace(/^Documentation index: \S+\s*/, '')),
                date: iso(x.lastUpdatedDate),
            })),
    }),
    engine({
        id: 'archlinux',
        name: 'ArchWiki',
        weight: 0.6,
        cat: 'code',
        request: (q, o) => ({
            url: `https://wiki.archlinux.org/api.php?${qs({ action: 'query', list: 'search', srsearch: q, srwhat: 'text', srnamespace: 0, srlimit: 50, sroffset: offset(o, 50), srprop: 'snippet|timestamp', format: 'json', formatversion: 2 })}`,
            headers: UA,
        }),
        response: (r) =>
            arr(r.json()?.query?.search)
                .filter((x) => !/^\s*#redirect/i.test(String(x.snippet ?? '')))
                .map((x) => ({
                    url: `https://wiki.archlinux.org/title/${encodeURIComponent(String(x.title).replace(/ /g, '_'))}`,
                    title: x.title,
                    content: clean(
                        String(x.snippet ?? '')
                            .replace(/<[^>]+>/g, '')
                            .replace(/&quot;/g, '"')
                            .replace(/&amp;/g, '&')
                            .replace(/&lt;/g, '<')
                            .replace(/&gt;/g, '>'),
                    ),
                    date: iso(x.timestamp),
                })),
    }),
    engine({
        id: 'fdroid',
        name: 'F-Droid',
        weight: 0.5,
        cat: 'code',
        request: (q, o) => ({ url: `https://search.f-droid.org/?${qs({ q, page: o.page, lang: 'en' })}` }),
        response: (r) => {
            const $ = r.$();
            return $('a.package-header')
                .map(function () {
                    const a = $(this);
                    return {
                        url: a.attr('href'),
                        title: clean(a.find('.package-name').text()),
                        content: join(a.find('.package-summary').text(), a.find('.package-license').text()),
                        thumbnail: a.find('img.package-icon').attr('src'),
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'repology',
        name: 'Repology',
        weight: 0.6,
        cat: 'code',
        maxPage: 1,
        request: (q) => ({ url: `https://repology.org/api/v1/projects/?${qs({ search: q })}`, headers: UA }),
        response: (r) => {
            let j: Record<string, any[]>;
            try {
                j = r.json() as Record<string, any[]>;
            } catch {
                return [];
            }
            if (!j || typeof j !== 'object') return [];
            const q = r.reqQuery.toLowerCase();
            const names = Object.keys(j)
                .sort((a, b) => (a === q ? -1 : b === q ? 1 : a.length - b.length))
                .slice(0, 25);
            return names.map((n) => {
                const pk = arr(j[n]),
                    best = pk.find((p) => p.status === 'newest') ?? pk[0] ?? {};
                return {
                    url: `https://repology.org/project/${encodeURIComponent(n)}/versions`,
                    title: best.version ? `${n} ${best.version}` : n,
                    content: join(cut(best.summary), `${pk.length} packages`),
                };
            });
        },
    }),
    // The public projects page. sr.ht's bot check (Anubis) challenges browser user agents; this client
    // says plainly what it is (UA), which the site lets through.
    engine({
        id: 'sourcehut',
        name: 'SourceHut',
        weight: 0.5,
        cat: 'code',
        request: (q, o) => ({
            url: `https://sr.ht/projects?${qs({ search: q, page: o.page > 1 ? o.page : undefined })}`,
            headers: { 'user-agent': UA['user-agent'], accept: 'text/html' },
        }),
        response: (r) => {
            const $ = r.$();
            return $('.event-list > .event')
                .map(function () {
                    const e = $(this),
                        a = e.find('h4 a').last();
                    return {
                        url: abs(a.attr('href'), 'https://sr.ht/'),
                        title: clean(e.find('h4').first().text()),
                        content: clean(e.find('p').first().text()),
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'gitlab',
        name: 'GitLab',
        weight: 0.6,
        cat: 'code',
        request: (q, o) => ({
            url: `https://gitlab.com/api/v4/projects?${qs({ search: q, page: o.page, per_page: 20, simple: true })}`,
            headers: UA,
        }),
        response: (r) =>
            arr(r.json()).map((p) => ({
                url: p.web_url,
                title: p.name_with_namespace || p.path_with_namespace,
                content: join(
                    cut(p.description),
                    p.star_count ? `${p.star_count} stars` : '',
                    arr(p.topics).join(', '),
                ),
                date: iso(p.last_activity_at),
                thumbnail: p.avatar_url || undefined,
            })),
    }),
    engine({
        id: 'alpinelinux',
        name: 'Alpine Linux',
        weight: 0.4,
        cat: 'code',
        request: (q, o) => ({
            url: `https://pkgs.alpinelinux.org/packages?${qs({ name: `*${q.trim().replace(/\s+/g, '*')}*`, branch: 'edge', arch: 'x86_64', page: o.page > 1 ? o.page : undefined })}`,
        }),
        response: (r) => {
            const $ = r.$();
            return $('tbody tr')
                .map(function () {
                    const t = $(this),
                        a = t.find('td.package a');
                    return {
                        url: abs(a.attr('href'), 'https://pkgs.alpinelinux.org/'),
                        title: join(a.text(), t.find('td.version').text()),
                        content: join(
                            a.attr('aria-label'),
                            t.find('td.repo').text(),
                            t.find('td.license').text(),
                        ),
                        date: iso(clean(t.find('td.bdate').text()).replace(' ', 'T') + 'Z'),
                    };
                })
                .get();
        },
    }),
    engine({
        id: 'voidlinux',
        name: 'Void Linux',
        weight: 0.4,
        cat: 'code',
        request: (q, o) =>
            o.page > 1
                ? null
                : { url: `https://xq-api.voidlinux.org/v1/query/x86_64?${qs({ q })}`, headers: UA },
        response: (r) =>
            arr(r.json()?.data)
                .slice(0, 30)
                .map((p) => ({
                    url: `https://voidlinux.org/packages/?arch=x86_64&q=${q1(p.name)}`,
                    title: `${p.name} ${p.version}_${p.revision}`,
                    content: join(p.short_desc, p.repository),
                })),
    }),
    engine({
        id: 'ecosystems',
        name: 'ecosyste.ms',
        weight: 0.5,
        cat: 'code',
        maxPage: 1,
        request: (q) => ({
            url: `https://packages.ecosyste.ms/api/v1/search?${qs({ q, per_page: 20 })}`,
            headers: UA,
        }),
        response: (r) =>
            arr(r.json()?.results).map((p) => ({
                url: `https://packages.ecosyste.ms/registries/${q1(p.registry)}/packages/${q1(p.name)}`,
                title: `${p.name} ${p.latest_release_number ?? ''}`.trim(),
                content: join(p.ecosystem, cut(p.description)),
            })),
    }),
    engine({
        id: 'nvd',
        name: 'NVD (CVE)',
        weight: 0.5,
        cat: 'code',
        timeout: 6000,
        request: (q, o) => {
            const id = q.trim().match(/^CVE-\d{4}-\d{4,}$/i);
            return {
                url: `https://services.nvd.nist.gov/rest/json/cves/2.0?${id ? qs({ cveId: id[0].toUpperCase() }) : qs({ keywordSearch: q, resultsPerPage: 20, startIndex: offset(o, 20) })}`,
                headers: UA,
            };
        },
        response: (r) =>
            arr(r.json()?.vulnerabilities).map(({ cve: c }) => {
                if (!c) return null;
                const m = c.metrics ?? {},
                    s = (m.cvssMetricV31 ?? m.cvssMetricV40 ?? m.cvssMetricV30 ?? m.cvssMetricV2)?.[0];
                const sev = s
                    ? `${s.cvssData?.baseSeverity ?? s.baseSeverity ?? ''} ${s.cvssData?.baseScore ?? ''}`.trim()
                    : '';
                return {
                    url: `https://nvd.nist.gov/vuln/detail/${c.id}`,
                    title: c.id,
                    content: join(sev, cut(arr(c.descriptions).find((d) => d.lang === 'en')?.value)),
                    date: iso(c.published + 'Z'),
                };
            }),
    }),
    engine({
        id: 'cachy_os',
        name: 'CachyOS',
        weight: 0.3,
        cat: 'code',
        request: (q, o) =>
            o.page > 1
                ? null
                : { url: `https://packages.cachyos.org/api/search?${qs({ search: q })}`, headers: UA },
        response: (r) => {
            const j = r.json();
            const seen = new Set<string>();
            return [...arr(j?.exact_match), ...arr(j?.packages)]
                .filter((p) => !seen.has(p.pkg_name) && seen.add(p.pkg_name))
                .slice(0, 30)
                .map((p) => ({
                    url: `https://packages.cachyos.org/package/${p.repo_name}/${p.pkg_arch}/${p.pkg_name}`,
                    title: `${p.pkg_name} ${p.pkg_version}`,
                    content: join(p.pkg_desc, p.repo_name),
                    date: iso(p.pkg_builddate),
                }));
        },
    }),
];
