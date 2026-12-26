// The apps of the header's apps (components/AppsMenu.tsx).
export const APP_IDS = ["web", "maps", "ai", "browser", "passwords"] as const;
export type AppId = (typeof APP_IDS)[number];

// The favourites, in this browser only, in the order they were added.
const KEY = "ose.apps",
    FIRST: AppId[] = ["web", "maps", "ai"];
export function readFavs(stored: string | null): AppId[] {
    try {
        const v = JSON.parse(stored ?? "null");
        return Array.isArray(v)
            ? APP_IDS.filter((a) => v.includes(a)).sort((a, b) => v.indexOf(a) - v.indexOf(b))
            : FIRST;
    } catch {
        return FIRST;
    }
}
/** The favourites with `a` put in the place of `to`, the ones between moving up. */
export function moved(favs: AppId[], a: AppId, to: AppId): AppId[] {
    const i = favs.indexOf(to),
        next = favs.filter((x) => x !== a);
    next.splice(i, 0, a);
    return next;
}
export const loadFavs = () => {
    try {
        return readFavs(localStorage.getItem(KEY));
    } catch {
        return FIRST;
    }
};
export const saveFavs = (v: AppId[]) => {
    try {
        localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
        /* private mode */
    }
};

/** Open Password, the password manager, in the interface's language (its root page is Turkish). */
const PASSWORDS = "https://www.open-password.com",
    PASSWORD_LANGS: Record<string, string> = { tr: "", pt: "/pt-br", zh: "/zh-cn", az: "" };
export const passwordsUrl = (lang: string) => PASSWORDS + (PASSWORD_LANGS[lang] ?? "/" + lang);

/** Where the Encriva browser app lives (its download or home page, https://…). While this is empty, Tarayıcı
 *  opens a small address bar of its own; once set, it is a plain link to that page in a new tab. */
export const BROWSER_APP_URL: string = "";

/** What was typed into the browser app as a web address ("example.com/a" gets https://), or null when it is words to search for. */
export function webAddress(text: string): string | null {
    const t = text.trim();
    if (!t || /\s/.test(t)) return null;
    const full = /^https?:\/\//i.test(t)
        ? t
        : /^[^/?#:@]+\.\p{L}{2,}(:\d+)?([/?#].*)?$/u.test(t)
          ? "https://" + t
          : "";
    try {
        return full ? new URL(full).href : null;
    } catch {
        return null;
    }
}
