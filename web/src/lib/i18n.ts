// Interface language. Turkish is the source: every key is the Turkish text itself, so a missing
// translation simply shows Turkish. Each dictionary is a lazy chunk of our own bundle (same origin),
// loaded only when that language is picked. The choice lives in settings (localStorage only).
import { Fragment, createElement, useEffect, useReducer, type ReactNode } from "react";

import { syncDocument } from "./page-meta";
import { LOCALES, pickUiLang } from "../../../src/locales";
export { UI_LANGS, UI_CODES, LOCALES, pickUiLang } from "../../../src/locales";

// Vite turns this call into a map of loaders. Outside Vite (bun test, which imports these helpers) there is
// no import.meta.glob: no dictionaries then, and the Turkish text is used.
type Loaders = Record<string, () => Promise<Record<string, string>>>;
const loaders: Loaders = (() => {
    try {
        return import.meta.glob<Record<string, string>>("../i18n/*.json", { import: "default" });
    } catch {
        return {};
    }
})();
type Pack = { lang: string; dict: Record<string, string> };
let current: Pack = { lang: "tr", dict: {} };
let renderContext: (() => Pack | undefined) | undefined;
export function installRenderContext(get: () => Pack | undefined) {
    renderContext = get;
}
const active = () => renderContext?.() ?? current;

export async function languagePack(lang: string): Promise<Pack> {
    const load = loaders["../i18n/" + lang + ".json"];
    if (lang !== "tr" && !load) throw new Error("Missing dictionary: " + lang);
    return { lang, dict: load ? await load() : {} };
}

// Hydrate with the same translations as the HTML, before applying local preferences.
if (typeof document !== "undefined") {
    const rendered = pickUiLang(document.documentElement.dataset.renderUi);
    if (rendered) current = await languagePack(rendered).catch(() => current);
}

// A translation may hold plural forms joined by "||": two (one||other), or one per CLDR category the
// language has, in this order (Russian, Ukrainian, Polish: one||few||many||other).
const CAT_ORDER = ["zero", "one", "two", "few", "many", "other"];
const rules = new Map<string, Intl.PluralRules>();
function pluralForm(forms: string[], n: number): string {
    if (!Number.isFinite(n)) return forms.at(-1)!;
    const loc = LOCALES[uiLang()] ?? "tr-TR";
    let r = rules.get(loc);
    if (!r) rules.set(loc, (r = new Intl.PluralRules(loc)));
    const cat = r.select(n);
    if (forms.length === 2) return cat === "one" ? forms[0] : forms[1];
    const cats = [...r.resolvedOptions().pluralCategories].sort(
        (a, b) => CAT_ORDER.indexOf(a) - CAT_ORDER.indexOf(b),
    );
    return forms[cats.indexOf(cat)] ?? forms.at(-1)!;
}

function translated(key: string) {
    const { dict } = active();
    return Object.hasOwn(dict, key) ? dict[key]! : key;
}

/** Translates a Turkish source text. `{name}` placeholders are filled from vars; a translation may
 *  hold "one||other" forms, picked by vars.n. */
export function T(key: string, vars?: Record<string, string | number>): string {
    let s = translated(key);
    if (s.includes("||")) s = pluralForm(s.split("||"), Number(vars?.n));
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
    return s;
}

/** Like T, but placeholders may be React nodes (links, <code>, <b>). */
export function TN(key: string, vars: Record<string, ReactNode>): ReactNode {
    const s = translated(key);
    return s.split(/(\{\w+\})/g).map((part, i) => {
        const m = part.match(/^\{(\w+)\}$/);
        return createElement(Fragment, { key: i }, m && m[1] in vars ? vars[m[1]] : part);
    });
}

/** Marks a text kept in a constant; it is translated with T() where it is shown. */
export const TX = <S extends string>(s: S) => s;

export const uiLang = () => active().lang;
export const locale = () => LOCALES[uiLang()] ?? "tr-TR";
/** Formats a number in the interface language. */
export const num = (v: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale(), o).format(v);

let revision = 0;
export async function setUiLang(raw: string) {
    const lang = pickUiLang(raw) ?? "en",
        id = ++revision;
    const next = lang === current.lang ? current : await languagePack(lang).catch(() => current);
    if (id !== revision) return;
    current = next;
    if (typeof document !== "undefined") {
        syncDocument(current.lang, T);
        document.documentElement.classList.remove("i18n-wait");
    }
}

/** Keeps the page in the chosen language; re-renders the island once the dictionary is in. */
export function useUiLang(lang: string, ready = true) {
    const [, bump] = useReducer((x: number) => x + 1, 0);
    useEffect(() => {
        if (!ready) return;
        let live = true;
        setUiLang(lang).then(() => {
            if (live) bump();
        });
        return () => {
            live = false;
        };
    }, [lang, ready]);
}
