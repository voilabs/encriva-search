import { TX } from "@/lib/i18n";

/** Keyboard shortcuts of the results page. Settings keep only the keys the user changed ("" = off). */
export const ACTIONS = [
    { id: "focus", key: "/", label: TX("Arama kutusuna odaklan") },
    { id: "next", key: "j", label: TX("Sonraki sonuç") },
    { id: "prev", key: "k", label: TX("Önceki sonuç") },
    { id: "open", key: "Enter", label: TX("Seçili sonucu aç") },
    { id: "only", key: "o", label: TX("Sadece bu sitede ara") },
    { id: "exclude", key: "x", label: TX("Bu aramada siteyi hariç tut") },
    { id: "boost", key: "s", label: TX("Siteyi öne çıkar") },
    { id: "lower", key: "d", label: TX("Siteyi aşağı çek") },
    { id: "block", key: "b", label: TX("Siteyi engelle") },
    { id: "verbatim", key: "v", label: TX("Birebir aramayı aç / kapat") },
    { id: "help", key: "?", label: TX("Kısayol listesi") },
] as const;
export type ActionId = (typeof ACTIONS)[number]["id"];
export type Shortcuts = Partial<Record<ActionId, string>>;

/** Letters count the same with caps lock on. */
export const normKey = (k: string) => (k.length === 1 ? k.toLowerCase() : k);
const NAMED = [
    "Enter",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
    "PageUp",
    "PageDown",
    "Insert",
];
/** 1-9 switch tabs, and Tab, Esc and space belong to the browser. */
export const usableKey = (k: string) => (k.length === 1 ? !/[\s1-9]/.test(k) : NAMED.includes(k));
export const keyOf = (s: Shortcuts, id: ActionId): string => s[id] ?? ACTIONS.find((a) => a.id === id)!.key;
export const actionFor = (s: Shortcuts, key: string) =>
    ACTIONS.find((a) => keyOf(s, a.id) === normKey(key))?.id;
const SIGN: Record<string, string> = {
    Enter: "↵",
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
};
export const keyLabel = (k: string) => SIGN[k] ?? k;

export function cleanShortcuts(j: unknown): Shortcuts {
    const out: Shortcuts = {};
    if (j && typeof j === "object")
        for (const { id } of ACTIONS) {
            const k = (j as Record<string, unknown>)[id];
            if (typeof k === "string" && (k === "" || usableKey(k))) out[id] = normKey(k);
        }
    return out;
}
