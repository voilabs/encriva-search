// Our self-hosted fonts (built into web/dist/_astro with hashed names) as @font-face rules for the
// server-rendered SpyView pages. Unique family names so a proxied page can't hijack them.
import { readdirSync } from 'node:fs';
import { join, normalize } from 'node:path';

const DIST = normalize(process.env.WEB_DIST || join(import.meta.dir, '../web/dist'));
let css: string | null = null;

export function fontCss(): string {
    if (css !== null) return css;
    let files: string[] = [];
    try {
        files = readdirSync(join(DIST, '_astro')).filter((f) => f.endsWith('.woff2'));
    } catch {}
    const face = (family: string, prefix: string, range?: string) => {
        const f = files.find((x) => x.startsWith(prefix + '.'));
        return f
            ? `@font-face{font-family:"${family}";src:url(/_astro/${f}) format("woff2");font-weight:100 900;font-display:swap${range ? ';unicode-range:' + range : ''}}`
            : '';
    };
    const LATIN =
        'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
    const EXT =
        'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
    css = [
        face('OSE Sans', 'dm-sans-latin-wght-normal', LATIN),
        face('OSE Sans', 'dm-sans-latin-ext-wght-normal', EXT),
        face('OSE Display', 'bricolage-grotesque-latin-wght-normal', LATIN),
        face('OSE Display', 'bricolage-grotesque-latin-ext-wght-normal', EXT),
        face('OSE Mono', 'jetbrains-mono-latin-wght-normal', LATIN),
        face('OSE Mono', 'jetbrains-mono-latin-ext-wght-normal', EXT),
    ].join('');
    return css;
}

export const SANS = '"OSE Sans",system-ui,-apple-system,"Segoe UI",sans-serif';
export const DISPLAY = '"OSE Display","OSE Sans",system-ui,sans-serif';
export const MONO = '"OSE Mono",ui-monospace,Consolas,monospace';
