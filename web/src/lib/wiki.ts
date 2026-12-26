// Which Wikipedia result may become the panel beside the results. Engines return loosely related
// articles too ("voilabs" brought "Audio Random Access"), so the article's name must match the query.
const STOP = new Set(
    "nedir kimdir ne demek nerede nerededir hakkinda bilgi what who is are was were the a an of in on for and ve ile wiki wikipedia vikipedi der die das le la les el los un une".split(
        " ",
    ),
);
const fold = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i");
const words = (s: string) => {
    const all = fold(s).match(/[\p{L}\p{N}]+/gu) ?? [];
    const w = all.filter((x) => !STOP.has(x));
    return w.length ? w : all;
};
const same = (a: string, b: string) =>
    a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/** Whether a text speaks of the query: every word of it, or all but one of a long query. */
export function hasWords(text: string, q: string): boolean {
    const t = words(text),
        w = words(q);
    const hit = w.filter((x) =>
        t.some((y) => y === x || (x.length >= 3 && y.startsWith(x)) || same(x, y)),
    ).length;
    return w.length > 0 && hit >= (w.length > 3 ? w.length - 1 : w.length);
}

/** 2: the article is the query itself, 1: it is clearly about it, 0: unrelated. */
export function wikiMatch(url: string, q: string): 0 | 1 | 2 {
    let name: string;
    try {
        name = decodeURIComponent(new URL(url).pathname.replace(/^\/wiki\//, ""))
            .replace(/_/g, " ")
            .replace(/\s*\([^)]*\)\s*$/, "");
    } catch {
        return 0;
    }
    const t = words(name),
        w = words(q);
    if (!t.length || !w.length) return 0;
    if (t.join("") === w.join("")) return 2;
    if (w.every((x) => t.some((y) => same(x, y)))) return 1; // "atatürk" -> Mustafa Kemal Atatürk
    return t.every((y) => w.some((x) => same(x, y))) && t.length > w.length / 2 ? 1 : 0; // "google chrome indir" -> Google Chrome
}

/** The best matching article: the query's own first, then one near the top; the reader's language wins a tie. */
export function pickWiki<R extends { url: string }>(results: R[], q: string, lang: string): R | undefined {
    return results
        .map((r, i) => ({ r, i, m: /wikipedia\.org\/wiki\//.test(r.url) ? wikiMatch(r.url, q) : 0 }))
        .filter((x) => x.m === 2 || (x.m === 1 && x.i < 10))
        .sort(
            (a, b) =>
                b.m - a.m ||
                Number(b.r.url.includes(`//${lang}.`)) - Number(a.r.url.includes(`//${lang}.`)) ||
                a.i - b.i,
        )[0]?.r;
}
