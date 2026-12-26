// Is a search result written in the wanted language? Judged by its address first, then by its words:
// a script of its own, or the common little words of each language. Approximate on purpose; it only
// decides which sources the AI answer takes first.
const W = {
    en: 'the and of to is in for with that are your you this from what how it on be as by or can an at',
    tr: 've bir bu ile için nedir olan olarak daha en çok ne nasıl gibi değil var kadar sonra ise veya ya göre her tarafından olduğu hakkında den dan',
    az: 'və bir bu ilə üçün nədir olan olaraq daha ən çox necə kimi deyil var qədər sonra haqqında hər edir',
    de: 'der die das und ist ein eine für mit von zu den dem im auf nicht wie was sich auch oder bei sie werden',
    fr: 'le la les des et est un une pour avec dans sur du au que qui pas ce vous plus ou par sont',
    es: 'el la los las de y es un una para con en que del por se su como más al qué cómo son',
    pt: 'o a os as de e é um uma para com em que do da no na por se como mais não são você dos',
    it: 'il la le di e è un una per con in che del della dei non si come più sono al gli nel da cosa',
    nl: 'de het een en van is voor met op te dat zijn niet aan ook als bij wat hoe je naar om worden',
    pl: 'i w na z do to jest się nie że dla co jak od o po oraz przez są czy lub jego',
    cs: 'a v na je se to pro s z do že jak co nebo jsou od které který také více není',
    sk: 'a v na je sa to pre s z do že ako čo alebo sú od ktoré ktorý tiež viac nie',
    hu: 'a az és egy hogy nem is van mi ez vagy mint meg csak lehet után által amely több',
    ro: 'și în de la cu pe este un o pentru care din nu sunt mai ce sau ale prin fi',
    sv: 'och att det är en ett för med på av som i till den inte om har kan från vad eller',
    da: 'og at det er en et for med på af som i til den ikke om har kan fra hvad eller',
    nb: 'og at det er en et for med på av som i til den ikke om har kan fra hva eller',
    fi: 'ja on ei se että tai kuin myös mitä joka ovat sekä voi mikä olla sen kun',
    et: 'ja on ei see et või kui ka mis oma ning selle võib oli kes',
    lv: 'un ir no ar par kas ka uz lai vai kā arī tas nav pie',
    lt: 'ir yra su kad iš į tai kaip ar kas ne apie už buvo bei',
    hr: 'i je u na se za da od su što kako s koji ili nije kao biti više',
    sl: 'in je v na se za da od so kaj kako s ki ali ni kot več tudi',
    id: 'dan yang di ini untuk dengan dari adalah itu pada atau tidak apa dalam akan bisa juga ke',
    ms: 'dan yang di ini untuk dengan dari adalah itu pada atau tidak apa dalam akan boleh juga ke',
    vi: 'và là của có các cho được một những với không trong này để như gì khi từ',
    ru: 'и в не на что это как по из для от с к или он его также является',
    uk: 'і в не на що це як та для від з до або він його також є у про',
    bg: 'и в не на че това как за от с се или е да са като по',
    sr: 'и је у на се за да од су шта како са који или није као',
    kk: 'және бұл үшін бір мен туралы қалай не болып ол деп',
    ar: 'في من على إلى هو ما هذا هذه أن مع عن التي الذي أو كان',
    fa: 'و در به از که این است را با برای آن یک چیست می تا',
    ur: 'اور میں کے کی ہے سے کو یہ کا ہیں پر کیا نے ایک',
};
const SETS: Record<string, Set<string>> = Object.fromEntries(
    Object.entries(W).map(([l, w]) => [l, new Set(w.split(' '))]),
);
const SCRIPT: Record<string, string> = {
    el: 'Greek',
    ka: 'Georgian',
    he: 'Hebrew',
    hi: 'Devanagari',
    bn: 'Bengali',
    th: 'Thai',
    ko: 'Hangul',
};
const CODES = new Set([...Object.keys(W), ...Object.keys(SCRIPT), 'ja', 'zh', 'no', 'iw', 'ua']);
const same: Record<string, string> = { no: 'nb', iw: 'he', ua: 'uk' };
const COUNTRY: Record<string, string> = {
    tr: 'tr',
    de: 'de',
    at: 'de',
    fr: 'fr',
    es: 'es',
    mx: 'es',
    ar: 'es',
    pt: 'pt',
    br: 'pt',
    it: 'it',
    nl: 'nl',
    pl: 'pl',
    cz: 'cs',
    sk: 'sk',
    hu: 'hu',
    ro: 'ro',
    bg: 'bg',
    gr: 'el',
    se: 'sv',
    dk: 'da',
    no: 'nb',
    fi: 'fi',
    ee: 'et',
    lv: 'lv',
    lt: 'lt',
    hr: 'hr',
    rs: 'sr',
    si: 'sl',
    ua: 'uk',
    ru: 'ru',
    az: 'az',
    ge: 'ka',
    il: 'he',
    ir: 'fa',
    vn: 'vi',
    th: 'th',
    jp: 'ja',
    kr: 'ko',
    cn: 'zh',
    tw: 'zh',
    uk: 'en',
    au: 'en',
};

/** Language named by an address: ?hl=tr, tr.site.com, /tr/, /tr-tr/. */
function ofUrl(url: string): string | undefined {
    try {
        const u = new URL(url),
            code = (s?: string | null) => {
                const m = /^([a-z]{2})(?:[-_][a-z]{2,4})?$/i.exec(s || ''),
                    c = m?.[1]!.toLowerCase();
                return c && CODES.has(c) ? (same[c] ?? c) : undefined;
            };
        const parts = u.hostname.split('.');
        // Only the first folder counts, and only with something after it: /in and /it are pages too.
        const segs = u.pathname.split('/').filter(Boolean);
        return (
            code(u.searchParams.get('hl')) ??
            code(u.searchParams.get('lang')) ??
            (parts.length > 2 ? code(parts[0]) : undefined) ??
            (segs.length > 1 || /[-_]/.test(segs[0] ?? '') ? code(segs[0]) : undefined)
        );
    } catch {}
}

/** Best guess for a text, or undefined. `want` wins ties: Danish and Norwegian, say, share most words. */
export function langOf(text: unknown, want?: string): string | undefined {
    const t = String(text ?? '').toLowerCase(),
        n = (s: string) => (t.match(new RegExp(`\\p{Script=${s}}`, 'gu')) ?? []).length;
    const letters = (t.match(/\p{L}/gu) ?? []).length;
    if (!letters) return;
    if (n('Hiragana') + n('Katakana') > letters * 0.15) return 'ja';
    for (const l in SCRIPT) if (n(SCRIPT[l]!) > letters * 0.3) return l;
    if (n('Han') > letters * 0.3) return 'zh';
    const words = t.match(/[\p{L}\p{M}]+/gu) ?? [];
    let best: string | undefined,
        top = 0;
    for (const l in SETS) {
        let s = 0;
        for (const w of words) if (SETS[l]!.has(w)) s++;
        if (s > top || (s === top && s && l === want)) {
            top = s;
            best = l;
        }
    }
    return top >= 2 ? best : undefined;
}

/** Whether a result is in the language of `lang` ("tr-TR"). */
type Page = { url: string; title?: string; content?: string };
export function inLang({ url, title, content }: Page, lang: string): boolean {
    const want = String(lang).split('-')[0],
        byText = langOf(`${title ?? ''} ${content ?? ''}`, want);
    if (byText) return byText === want; // what it says beats where it is
    const byUrl = ofUrl(url);
    if (byUrl) return byUrl === want;
    try {
        return COUNTRY[new URL(url).hostname.split('.').pop()!] === want;
    } catch {
        return false;
    }
}

/** Up to `max` results for the answer: the ones in the language first, the best of the rest after them. */
export function pickSources<R extends Page>(results: R[], lang: string | undefined, max = 8): R[] {
    if (!lang) return results.slice(0, max);
    const own = results.filter((r) => inLang(r, lang)),
        rest = results.filter((r) => !own.includes(r));
    // With enough pages in the language, only the two best others stay: often the official site.
    return [
        ...own.slice(0, max - Math.min(2, rest.length)),
        ...rest.slice(0, own.length >= 4 ? 2 : max),
    ].slice(0, max);
}

/** "tr-TR" → "Turkish", for the model. */
export const langName = (lang: string) => {
    try {
        return new Intl.DisplayNames(['en'], { type: 'language' }).of(
            /^zh/.test(lang) ? lang : lang.split('-')[0],
        );
    } catch {
        return '';
    }
};
