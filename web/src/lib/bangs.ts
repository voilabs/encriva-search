export interface CustomBang {
    bang: string;
    target: string;
    label?: string;
}
/** A change to a ready-made bang. was: the names it came with, names: the ones it has now,
 *  target: another destination ("" = its own), off: switched off. */
export interface BangEdit {
    id: string;
    was: string[];
    names: string[];
    target: string;
    off: boolean;
}

export const isBangName = (x: unknown): x is string => typeof x === "string" && /^[a-z0-9_]{1,20}$/.test(x);
/** An address with %s for the query, or "!other" for another bang. */
export const validTarget = (t: unknown): t is string =>
    typeof t === "string" &&
    t.length <= 500 &&
    (/^![a-z0-9_]{1,20}$/.test(t) || (/^https?:\/\/[^\s]+$/i.test(t) && t.includes("%s")));
export const validBang = (b: any): b is CustomBang =>
    b &&
    isBangName(b.bang) &&
    validTarget(b.target) &&
    (b.label === undefined || (typeof b.label === "string" && b.label.length <= 40));
export const validEdit = (e: any): e is BangEdit =>
    e &&
    isBangName(e.id) &&
    typeof e.off === "boolean" &&
    (e.target === "" || validTarget(e.target)) &&
    [e.was, e.names].every((l) => Array.isArray(l) && l.length > 0 && l.length <= 20 && l.every(isBangName));

/** What a typed query means with the user's own bangs and changes: the text to send, whether the
 *  server should read bangs in it, or an address to open. The user's own bangs come first. */
export function resolveBang(
    q: string,
    custom: CustomBang[],
    edits: BangEdit[],
): { q: string; bangs: boolean; url?: string; name?: string } {
    const m = q.match(/(?:^|\s)!([a-z0-9_]{1,20})(?=\s|$)/i);
    if (!m) return { q, bangs: true };
    const name = m[1].toLowerCase();
    let target = custom.find((b) => b.bang === name)?.target;
    if (!target) {
        const e = edits.find((x) => !x.off && x.names.includes(name));
        // A bang that was renamed or switched off is an ordinary word now.
        if (!e) return { q, bangs: !edits.some((x) => x.was.includes(name)) };
        target = e.target || `!${e.id}`;
    }
    // A bang may point at another of the user's bangs; whatever is left after that is a ready-made one.
    const seen = new Set([name]);
    while (target.startsWith("!") && !seen.has(target.slice(1))) {
        const to: string = target.slice(1),
            next = custom.find((b) => b.bang === to);
        if (!next) break;
        seen.add(to);
        target = next.target;
    }
    const rest = (q.slice(0, m.index) + " " + q.slice(m.index! + m[0].length)).replace(/\s+/g, " ").trim();
    if (target.startsWith("!")) return { q: `${rest} ${target}`.trim(), bangs: true, name };
    return rest
        ? { q: rest, bangs: false, name, url: target.replace("%s", () => encodeURIComponent(rest)) }
        : { q, bangs: false };
}

/** The ready-made list as the user changed it, for the suggestions under the search box. */
export function applyEdits<B extends { bang: string }>(all: B[], edits: BangEdit[]): B[] {
    const gone = new Set(edits.flatMap((e) => e.was));
    return [
        ...edits.flatMap((e) => {
            const b = all.find((x) => x.bang === e.id);
            return b && !e.off ? e.names.map((bang) => ({ ...b, bang })) : [];
        }),
        ...all.filter((b) => !gone.has(b.bang)),
    ];
}
