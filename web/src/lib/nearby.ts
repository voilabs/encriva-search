// Searches for a kind of place ("tekel", "eczane", "kadıköy kafe"; the words are in nearkinds.ts): where to look.
// The area comes from the search itself, else the one the reader chose, else their position when the browser may tell it.
import { myPlace, type LatLon } from "@/lib/directions";
import type { NearKind } from "@/lib/nearkinds";
import { metres } from "@/lib/places";
import type { Result } from "@/lib/search";

/** An area the reader chose: a named one, or their own position. */
export type Area = { name: string; at: LatLon; mine?: false } | { mine: true };
/** Where a search looked. `asked`: the search named the area itself. */
export type NearPlace = { name?: string; at: LatLon; mine?: boolean; asked?: boolean };
/** What the maps page shows about such a search; without `place` the area is still to be chosen. */
export type NearState = { place?: NearPlace; duty?: boolean };

// The area last chosen, in this browser only. The position itself is never kept, just that it was the choice.
const KEY = "ose.mapArea";
function savedArea(): Area | null {
    try {
        const a = JSON.parse(localStorage.getItem(KEY) ?? "null");
        if (a?.mine === true) return { mine: true };
        return typeof a?.name === "string" &&
            Array.isArray(a.at) &&
            a.at.length === 2 &&
            a.at.every(Number.isFinite)
            ? { name: a.name, at: a.at }
            : null;
    } catch {
        return null;
    }
}
export const saveArea = (a: Area) => {
    try {
        localStorage.setItem(KEY, JSON.stringify(a.mine ? { mine: true } : { name: a.name, at: a.at }));
    } catch {
        /* private mode */
    }
};

/** Where to look when the search does not say: the chosen area, or the position if the browser may already tell it. */
export async function whereToLook(): Promise<NearPlace | null> {
    const a = savedArea();
    if (a && !a.mine) return { name: a.name, at: a.at };
    const state =
        (await navigator.permissions?.query({ name: "geolocation" }).then(
            (p) => p.state,
            () => null,
        )) ?? null;
    // Some browsers never say "granted": whoever chose their position before is asked by the browser itself.
    if (state !== "granted" && !(a?.mine && state !== "denied")) return null;
    return myPlace().then(
        (at) => ({ at, mine: true }),
        () => null,
    );
}

const post = async (url: string, body: unknown, signal?: AbortSignal) => {
    const r = await fetch(url, {
        method: "POST",
        credentials: "omit",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`${url} ${r.status}`);
    return r.json();
};
export const byDistance = (rs: Result[], at: LatLon) =>
    [...rs].sort((a, b) => (a.geo ? metres(at, a.geo) : Infinity) - (b.geo ? metres(at, b.geo) : Infinity));
/** Places of that kind around `place`, nearest first. The server gets the point rounded to about 100 m. */
export async function findNear(
    kind: NearKind,
    place: NearPlace,
    tor: boolean,
    signal?: AbortSignal,
): Promise<Result[]> {
    return byDistance(
        await post(
            "/api/near",
            { ...kind, at: place.at.map((x) => +x.toFixed(3)), ...(tor && { tor: true }) },
            signal,
        ),
        place.at,
    );
}

export type AreaHit = { name: string; detail: string; at: LatLon };
export const findAreas = (q: string, lang: string, tor: boolean, signal?: AbortSignal): Promise<AreaHit[]> =>
    post(
        "/api/areas",
        { q, ...(/^[a-z]{2}(-[A-Z]{2})?$/.test(lang) && { lang }), ...(tor && { tor: true }) },
        signal,
    );
/** The area a search names ("kadıköy kafe"), or null when its other words name none. */
export const areaNamed = async (
    q: string,
    lang: string,
    tor: boolean,
    signal?: AbortSignal,
): Promise<AreaHit | null> =>
    (
        await post(
            "/api/areas",
            { q, one: true, ...(/^[a-z]{2}(-[A-Z]{2})?$/.test(lang) && { lang }), ...(tor && { tor: true }) },
            signal,
        )
    )[0] ?? null;
