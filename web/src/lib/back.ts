// The search to return to from the settings page. History-free mode keeps the query out of the address, so it
// waits in this tab's sessionStorage, only while the settings or a private view page are open, and is removed as soon as it is read.
export interface Back {
    q: string;
    c: string;
    lang: string;
    time: string;
    lens: string;
    verb: boolean;
    img: ImgFilter;
    chat?: Turn[];
    id?: number;
}
import type { Turn } from "@/components/AiMode";
import type { ImgFilter } from "@/lib/search";

const K = "ose:back",
    CH = "ose:back";

export const saveBack = (b: Back) => {
    try {
        sessionStorage.setItem(K, JSON.stringify(b));
    } catch {}
};
export const hasBack = () => {
    try {
        return !!sessionStorage.getItem(K);
    } catch {
        return false;
    }
};
/** The page the waiting search belongs on: the AI page, the map app or the results page; null with none. */
export function backPage(): string | null {
    try {
        const b = JSON.parse(sessionStorage.getItem(K) || "null");
        return !b?.q ? null : b.c === "ai" ? "/ai" : b.c === "maps" ? "/maps" : "/search";
    } catch {
        return null;
    }
}
export function takeBack(): Back | null {
    try {
        const b = JSON.parse(sessionStorage.getItem(K) || "null");
        sessionStorage.removeItem(K);
        return b && typeof b.q === "string" && b.q
            ? {
                  ...b,
                  lang: b.lang || "",
                  time: b.time || "",
                  lens: b.lens || "",
                  verb: !!b.verb,
                  img: b.img || {},
                  chat: Array.isArray(b.chat) ? b.chat : [],
              }
            : null;
    } catch {
        return null;
    }
}

/* A page opened in a new tab has no copy of the search. It asks the other open tabs for theirs over a channel of
   this browser; the one that opened a page last answers. Nothing is stored or sent to the server for this. */
type Held = { at: number; back: Back };
/** Answers such questions while the app is open. `get` returns what is on screen. */
export function answerBack(get: () => Held | null): () => void {
    if (typeof BroadcastChannel === "undefined") return () => {};
    const ch = new BroadcastChannel(CH);
    ch.onmessage = (e) => {
        if (e.data !== "ask") return;
        const h = get();
        if (h) ch.postMessage(JSON.stringify(h));
    };
    return () => ch.close();
}
export function askBack(ms = 350): Promise<Back | null> {
    if (typeof BroadcastChannel === "undefined") return Promise.resolve(null);
    return new Promise((done) => {
        const ch = new BroadcastChannel(CH);
        let best: Held | null = null;
        ch.onmessage = (e) => {
            try {
                const h = JSON.parse(e.data) as Held;
                if (h?.back?.q && (!best || h.at > best.at)) best = h;
            } catch {}
        };
        ch.postMessage("ask");
        setTimeout(() => {
            ch.close();
            done(best?.back ?? null);
        }, ms);
    });
}
