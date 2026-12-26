// Conversations of the AI mode. Kept only in this browser's localStorage, never sent anywhere as a list.
import type { Turn } from "@/components/AiMode";

export interface Chat {
    id: number;
    at: number;
    turns: Turn[];
}
const K = "ose:chats",
    MAX = 50;

export function loadChats(): Chat[] {
    try {
        const v = JSON.parse(localStorage.getItem(K) || "[]");
        return Array.isArray(v)
            ? v.filter(
                  (c) =>
                      c &&
                      typeof c.id === "number" &&
                      Array.isArray(c.turns) &&
                      typeof c.turns[0]?.q === "string" &&
                      c.turns.every(
                          (t: Turn) => typeof t?.st?.text === "string" && Array.isArray(t.st.sources),
                      ),
              )
            : [];
    } catch {
        return [];
    }
}
/** Newest first. When the browser's storage is full the oldest ones make room. */
function write(list: Chat[]): Chat[] {
    list = list.sort((a, b) => b.at - a.at).slice(0, MAX);
    for (; ; list = list.slice(0, -1)) {
        try {
            localStorage.setItem(K, JSON.stringify(list));
            return list;
        } catch {
            if (!list.length) return list;
        }
    }
}
/** Stores a conversation once it has an answer. One that was only opened again keeps its place.
 *  `leaving`: the page goes away now, so a question still being answered is stored too, marked `cut`. */
export function saveChat(id: number, turns: Turn[], leaving = false): Chat[] {
    const all = loadChats();
    if (!turns.some((t) => t.st.text || (leaving && t.st.busy))) return all;
    const kept: Turn[] = turns.map(({ q, st }) => ({
        q,
        ...(leaving && st.busy && { cut: true }),
        st: { text: st.text, sources: st.sources, queries: [], done: st.done, error: st.error },
    }));
    const old = all.find((c) => c.id === id);
    if (old && JSON.stringify(old.turns) === JSON.stringify(kept)) return all;
    return write([{ id, at: Date.now(), turns: kept }, ...all.filter((c) => c.id !== id)]);
}
export const removeChat = (id: number) => write(loadChats().filter((c) => c.id !== id));
export const restoreChat = (c: Chat) => write([c, ...loadChats().filter((x) => x.id !== c.id)]);
export const clearChats = () => {
    try {
        localStorage.removeItem(K);
    } catch {}
};
