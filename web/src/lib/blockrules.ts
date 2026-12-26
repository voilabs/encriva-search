// uBlacklist-style rules and the "small web" ordering, applied in the browser only.

export interface CompiledRules {
    test: (url: string) => boolean;
    count: number;
}

const esc = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

/** One match pattern (*://*.example.com/*) or /regex/ to a RegExp; null for comments and junk. */
function compile(line: string): RegExp | null {
    const t = line.trim();
    if (!t || t.startsWith("#") || t.startsWith("!") || t.startsWith("@")) return null;
    const rx = /^\/(.+)\/([imsu]*)$/.exec(t);
    if (rx) {
        try {
            return new RegExp(rx[1], rx[2].replace(/[^imsu]/g, ""));
        } catch {
            return null;
        }
    }
    const m = /^(\*|https?):\/\/(\*|(?:\*\.)?[^/*]+)(\/.*)$/.exec(t);
    if (m) {
        const scheme = m[1] === "*" ? "https?" : m[1];
        const host =
            m[2] === "*" ? "[^/]+" : m[2].startsWith("*.") ? `(?:[^/]+\\.)?${esc(m[2].slice(2))}` : esc(m[2]);
        const path = esc(m[3]).replace(/\*/g, ".*");
        return new RegExp(`^${scheme}://${host}(?::\\d+)?${path}$`, "i");
    }
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(t))
        return new RegExp(`^https?://(?:[^/]+\\.)?${esc(t)}(?::\\d+)?/`, "i"); // bare domain
    return null;
}

let cacheKey: string[] | null = null,
    cacheVal: CompiledRules = { test: () => false, count: 0 };
export function compileRules(rules: string[]): CompiledRules {
    if (rules === cacheKey) return cacheVal;
    const rx = rules.map(compile).filter((r): r is RegExp => !!r);
    cacheKey = rules;
    cacheVal = { count: rx.length, test: (u) => rx.some((r) => r.test(u)) };
    return cacheVal;
}

/** Lines of a uBlacklist / plain domain list file, ready to store. */
export const parseRuleFile = (text: string) =>
    [
        ...new Set(
            text
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter((l) => compile(l)),
        ),
    ].slice(0, 5000);

// Large platforms, content farms and aggregators: pushed down in small-web mode.
const BIG =
    /(^|\.)(facebook|instagram|pinterest|quora|linkedin|tiktok|amazon|ebay|aliexpress|temu|forbes|businessinsider|huffpost|buzzfeed|msn|yahoo|bing|google|youtube|x|twitter|threads|medium|wikihow|ehow|investopedia|healthline|webmd|verywellhealth|indeed|glassdoor|yelp|tripadvisor|booking|expedia|britannica|dictionary|cnet|zdnet|techradar|tomsguide|bestbuy|walmart|target|apple|microsoft|nytimes|cnn|foxnews|bbc|theguardian|washingtonpost|hurriyet|milliyet|sabah|sozcu|haberturk|ntv|cnnturk|trendyol|hepsiburada|n11|sahibinden)\.[a-z.]+$/i;
// Signals of a personal or independent site.
const SMALL =
    /(^|\.)(neocities\.org|github\.io|gitlab\.io|codeberg\.page|bearblog\.dev|substack\.com|wordpress\.com|blogspot\.com|tilde\.\w+|sr\.ht|srht\.site|micro\.blog|write\.as|mataroa\.blog|pages\.dev|netlify\.app)$/i;

/** 0 = lift (personal sites), 1 = normal, 2 = push down (big platforms). */
export const smallWebTier = (host: string) =>
    SMALL.test(host) ? 0 : BIG.test(host.replace(/^www\./, "")) ? 2 : 1;

// Known AI-generated content farms and ad-heavy SEO aggregators. Matches the host and its subdomains.
const SLOP =
    /(?:^|\.)(?:geeksforgeeks\.org|w3schools\.com|javatpoint\.com|tutorialspoint\.com|programiz\.com|softwaretestinghelp\.com|simplilearn\.com|educba\.com|guru99\.com|scaler\.com|interviewbit\.com|toolify\.ai|aitoolsclub\.com|futurepedia\.io|theaitrends\.com|techtarget\.com|ehow\.com|wikihow\.com|answers\.com|reference\.com|thoughtco\.com|newsbreak\.com|pinterest\.[a-z.]+|quora\.com|slideshare\.net|scribd\.com|coursehero\.com|chegg\.com|studocu\.com|brainly\.[a-z.]+|softonic\.[a-z.]+|uptodown\.com|filehippo\.com)$/i;
export const isSlop = (host: string) => SLOP.test(host);

// Sites that usually hide articles behind a hard paywall.
const PAYWALL =
    /(?:^|\.)(?:nytimes\.com|wsj\.com|ft\.com|economist\.com|bloomberg\.com|washingtonpost\.com|theatlantic\.com|newyorker\.com|wired\.com|thetimes\.co\.uk|telegraph\.co\.uk|barrons\.com|businessinsider\.com|hbr\.org|foreignpolicy\.com|theinformation\.com|statista\.com|nature\.com|sciencedirect\.com|springer\.com|jstor\.org|tandfonline\.com|wiley\.com|lemonde\.fr|spiegel\.de|zeit\.de|nzz\.ch|seekingalpha\.com|medium\.com)$/i;
export const isPaywalled = (host: string) => PAYWALL.test(host);
