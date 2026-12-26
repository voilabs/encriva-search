// Recent searches. Kept only in this browser's localStorage, never sent anywhere.
const HK = "ose:history";
const read = <T>(k: string): T[] => {
    try {
        const v = JSON.parse(localStorage.getItem(k) || "[]");
        return Array.isArray(v) ? v : [];
    } catch {
        return [];
    }
};
const write = (k: string, v: unknown[]) => {
    try {
        localStorage.setItem(k, JSON.stringify(v));
    } catch {}
};

export const loadHistory = () => read<string>(HK).filter((x) => typeof x === "string");
export function addHistory(q: string) {
    q = q.trim();
    if (!q || q.length > 200) return;
    write(HK, [q, ...loadHistory().filter((x) => x !== q)].slice(0, 30));
}
export const removeHistory = (q: string) =>
    write(
        HK,
        loadHistory().filter((x) => x !== q),
    );
export const clearHistory = () => {
    try {
        localStorage.removeItem(HK);
    } catch {}
};

// The board of pinned results is gone; nothing it stored stays behind.
try {
    localStorage.removeItem("ose:pins");
} catch {}
