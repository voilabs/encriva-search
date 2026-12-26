/** Ready-made themes on top of light / dark / system. Their colours are in styles/global.css under
 *  [data-theme="id"]; bg is repeated here because the page needs it before the stylesheet loads.
 *  The isolated view has its own copy of the main colours (src/live.ts). Labels go through T(). */
export const THEMES = [
    { id: "black", label: "Saf siyah", dark: true, bg: "#000000" },
    { id: "white", label: "Saf beyaz", dark: false, bg: "#ffffff" },
    { id: "tokyo", label: "Tokyo Night", dark: true, bg: "#1a1b26", accent: "#7AA2F7" },
    { id: "catppuccin", label: "Catppuccin Mocha", dark: true, bg: "#1e1e2e", accent: "#CBA6F7" },
    { id: "dracula", label: "Dracula", dark: true, bg: "#282a36", accent: "#FF79C6" },
    { id: "nord", label: "Nord", dark: true, bg: "#2e3440", accent: "#88C0D0" },
    { id: "gruvbox", label: "Gruvbox", dark: true, bg: "#282828", accent: "#FABD2F" },
    { id: "rosepine", label: "Rosé Pine", dark: true, bg: "#191724", accent: "#EBBCBA" },
    { id: "latte", label: "Catppuccin Latte", dark: false, bg: "#eff1f5", accent: "#8839EF" },
    { id: "solarized", label: "Solarized Light", dark: false, bg: "#fdf6e3", accent: "#CB4B16" },
    { id: "synthwave", label: "Synthwave", dark: true, bg: "#1a1033", accent: "#FF3EA5" },
    { id: "phosphor", label: "Fosfor ekran", dark: true, bg: "#050f07", accent: "#33FF66" },
    { id: "amber", label: "Kehribar ekran", dark: true, bg: "#120b02", accent: "#FFB000" },
    { id: "pocket", label: "Cep konsolu", dark: false, bg: "#c5d0a2", accent: "#306230" },
] as const satisfies readonly { id: string; label: string; dark: boolean; bg: string; accent?: string }[];

export type ThemeId = "system" | "light" | "dark" | "custom" | (typeof THEMES)[number]["id"];
export const isTheme = (x: unknown): x is ThemeId =>
    x === "system" || x === "light" || x === "dark" || x === "custom" || THEMES.some((t) => t.id === x);
export const readyTheme = (id: string) => THEMES.find((t) => t.id === id);

export const DEFAULT_ACCENT = "#12A594";
export const accentOf = (id: string): string => {
    const t = readyTheme(id);
    return t && "accent" in t ? t.accent : DEFAULT_ACCENT;
};
/** A theme brings its own accent, unless the user picked one themselves. */
export const pickTheme = (theme: ThemeId) => (s: { theme: string; accent: string }) => ({
    theme,
    ...(brought(s) && { accent: accentOf(theme) }),
});
/** True when the accent came with a theme. The user's own theme starts as a copy, so there it may be from any of them. */
const brought = (s: { theme: string; accent: string }) =>
    (s.theme === "custom" ? ["system", ...THEMES.map((t) => t.id)] : [s.theme]).some(
        (id) => accentOf(id).toLowerCase() === s.accent.toLowerCase(),
    );

/** The user's own theme: the CSS they wrote, plus what the pages need from it before the first paint.
 *  The search pages load the CSS; the settings page and the isolated view take only the colours. */
export interface CustomTheme {
    css: string;
    dark: boolean;
    vars: Record<string, string>;
}
export const NO_THEME: CustomTheme = { css: "", dark: true, vars: {} };
export const THEME_VARS = [
    "background",
    "foreground",
    "card",
    "popover",
    "muted",
    "muted-foreground",
    "link",
    "link-visited",
] as const;
const varRe = (name: string) => new RegExp(`(--${name}\\s*:\\s*)([^;{}]+)`);
const luminance = (hex: string) => {
    const c = [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export function makeTheme(input: string): CustomTheme {
    const css = input.slice(0, 20_000),
        code = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const vars = Object.fromEntries(
        THEME_VARS.flatMap((k) => {
            const v = code.match(varRe(k))?.[2].trim();
            return v && /^[#\w\s.,%()/+-]{1,80}$/.test(v) ? [[k, v]] : [];
        }),
    );
    const scheme = code.match(/color-scheme\s*:\s*(light|dark)\b/)?.[1];
    return {
        css,
        vars,
        dark: scheme
            ? scheme === "dark"
            : /^#[0-9a-f]{6}$/i.test(vars.background ?? "")
              ? luminance(vars.background) < 0.18
              : true,
    };
}
/** Writes one colour into the CSS, adding the line when the user removed it. */
export function setThemeVar(css: string, name: string, value: string): string {
    if (varRe(name).test(css)) return css.replace(varRe(name), (_, head) => head + value);
    const at = css.indexOf("{");
    return at < 0
        ? `[data-theme="custom"] {\n  --${name}: ${value};\n}\n${css}`
        : `${css.slice(0, at + 1)}\n  --${name}: ${value};${css.slice(at + 1)}`;
}
export const themeCss = (vars: Record<string, string>) =>
    `[data-theme="custom"] {\n${THEME_VARS.map((k) => `  --${k}: ${vars[k]};`).join("\n")}\n}\n`;

/** For the script that runs before the first paint: id -> [background, dark]. */
export const THEME_MAP = Object.fromEntries(THEMES.map((t) => [t.id, [t.bg, t.dark]]));
