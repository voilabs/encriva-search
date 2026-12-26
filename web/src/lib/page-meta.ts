import { PUBLIC_PAGES, SEO_TEXT, seoText, type SeoPage } from "../../../src/seo-text";

type Translate = (key: string) => string;

/** Both the static HTML and subsequent language changes use the same page copy. */
export function pageMeta(page: string, lang: string, T: Translate) {
    const index = PUBLIC_PAGES.includes(page as SeoPage);
    const data = seoText(index ? (page as SeoPage) : "/", lang);
    if (!index) {
        const name =
            page === "/settings"
                ? T("Ayarlar")
                : page === "/search"
                  ? T("Arama")
                  : page === "/browser"
                    ? T("Tarayıcı")
                    : page === "/429"
                      ? T("Biraz yavaşlayalım")
                      : page === "/500"
                        ? T("Bir şeyler ters gitti")
                        : T("Bu sayfa bulunamadı");
        data.title = name + " — Encriva";
    }
    return { ...data, index };
}

export function syncDocument(lang: string, T: Translate) {
    const root = document.documentElement;
    root.lang = lang;
    const page = root.dataset.page;
    if (!page) return;
    const { title, desc, locale, alt, index } = pageMeta(page, lang, T);
    const meta = (key: string) =>
        document.head.querySelector<HTMLMetaElement>('meta[name="' + key + '"],meta[property="' + key + '"]');
    const link = (rel: string) => document.head.querySelector<HTMLLinkElement>('link[rel="' + rel + '"]');
    const set = (key: string, value: string) => meta(key)?.setAttribute("content", value);
    // Search, AI and maps may have a private, query-specific tab title already.
    if (!["/search", "/ai", "/maps"].includes(page) || document.title === meta("og:title")?.content)
        document.title = title;
    for (const key of ["description", "og:description", "twitter:description"]) set(key, desc);
    for (const key of ["og:title", "twitter:title"]) set(key, title);
    for (const key of ["og:image:alt", "twitter:image:alt"]) set(key, alt);
    set("og:locale", locale);

    const canonical = link("canonical");
    if (!canonical) return;
    const target = new URL(canonical.href);
    for (const key of ["og:image", "twitter:image"]) set(key, target.origin + "/og/banner.png");
    if (!index) return;
    if (lang !== root.dataset.renderUi) target.search = "";
    canonical.href = target.href;
    set("og:url", target.href);
    const locales = Object.entries(SEO_TEXT).filter(([id]) => id !== lang);
    document.head
        .querySelectorAll<HTMLMetaElement>('meta[property="og:locale:alternate"]')
        .forEach((tag, i) => {
            if (locales[i]) tag.content = locales[i][1].locale;
        });
    const schema = document.head.querySelector('script[type="application/ld+json"]');
    if (page === "/" && schema?.textContent) {
        const site = JSON.parse(schema.textContent);
        site.inLanguage = lang;
        site.url = target.href;
        site.potentialAction.target.urlTemplate = target.origin + "/search?q={search_term_string}";
        schema.textContent = JSON.stringify(site);
    }
}
