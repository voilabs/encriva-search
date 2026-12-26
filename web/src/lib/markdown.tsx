// The small Markdown subset the summary model is asked for: headings, lists, bold, code, ==highlight==
// and [n] citations. It builds React nodes, never HTML, and drops links: the model's text is untrusted.
import type { ReactNode } from "react";

type Cite = (nums: number[], key: string) => ReactNode;
const INLINE =
    /(\*\*[^*]+\*\*|==[^=]+==|`[^`]+`|\[\d{1,2}\](?:[ ,]*\[\d{1,2}\])*|\[\d{1,2}(?:\s*,\s*\d{1,2})+\])/g;

function inline(text: string, cite: Cite, k: string): ReactNode[] {
    return text.split(INLINE).map((p, i) => {
        const key = `${k}.${i}`;
        if (!(i % 2)) return p;
        if (p.startsWith("**"))
            return (
                <strong key={key} className="font-medium text-foreground">
                    {inline(p.slice(2, -2), cite, key)}
                </strong>
            );
        if (p.startsWith("=="))
            return (
                <mark
                    key={key}
                    className="box-decoration-clone rounded-[5px] bg-brand/25 px-1 py-px font-medium text-foreground dark:bg-brand/35"
                >
                    {inline(p.slice(2, -2), cite, key)}
                </mark>
            );
        if (p.startsWith("`"))
            return (
                <code key={key} className="rounded bg-muted px-1 py-px font-mono text-[0.88em]">
                    {p.slice(1, -1)}
                </code>
            );
        return cite([...new Set(p.match(/\d+/g)!.map(Number))], key);
    });
}

export function Markdown({ text, cite, live }: { text: string; cite: Cite; live?: boolean }) {
    let src = text
        .replace(/\r/g, "")
        .replace(/!?\[([^\]\n]+)\]\((?:[^)\n]*)\)/g, "$1")
        // "text [1]." → "text. [1]": a full stop after a source pill could end up alone on the next line.
        .replace(/ +((?:\[\d{1,2}(?:\s*,\s*\d{1,2})*\] ?)+)([.;:!?])(?=\s|$)/g, "$2 $1");
    // While it streams, a highlight or bold that has opened but not closed yet already shows as one.
    if (live) {
        src = src.replace(/(?:\[\d*|(?<![*=])[*=]|\[[^\]\n]*\]\([^)\n]*)$/, "");
        const at = src.lastIndexOf("\n") + 1,
            line = src.slice(at);
        for (const m of ["**", "=="])
            if (line.split(m).length % 2 === 0) src = src.endsWith(m) ? src.slice(0, -2) : src + m;
    }
    const out: ReactNode[] = [];
    let list: { ol: boolean; items: string[] } | null = null,
        para: string[] = [],
        code: string[] | null = null;
    const flush = () => {
        const key = `b${out.length}`;
        if (para.length) out.push(<p key={key}>{inline(para.join(" "), cite, key)}</p>);
        if (list) {
            const L = list.ol ? "ol" : "ul";
            out.push(
                <L
                    key={key}
                    className={`flex flex-col gap-2.5 pl-5 marker:text-muted-foreground ${list.ol ? "list-decimal" : "list-disc"}`}
                >
                    {list.items.map((t, i) => (
                        <li key={i} className="pl-1">
                            {inline(t, cite, `${key}.${i}`)}
                        </li>
                    ))}
                </L>,
            );
        }
        para = [];
        list = null;
    };
    const endCode = () => {
        out.push(
            <pre
                key={`b${out.length}`}
                className="overflow-x-auto rounded-xl bg-muted px-3 py-2 font-mono text-[13px]"
            >
                {code!.join("\n")}
            </pre>,
        );
        code = null;
    };
    for (const raw of src.split("\n")) {
        const line = raw.trim();
        if (line.startsWith("```")) {
            if (code) endCode();
            else {
                flush();
                code = [];
            }
            continue;
        }
        if (code) {
            code.push(raw);
            continue;
        }
        const h = /^#{1,6}\s+(.+)/.exec(line),
            li = /^(?:([-*•])|\d+[.)])\s+(.+)/.exec(line);
        if (!line || /^([-*_])\1{2,}$/.test(line)) {
            if (!list) flush();
        } else if (h) {
            flush();
            out.push(
                <h3 key={`b${out.length}`} className="pt-1.5 text-[19px] font-medium leading-snug">
                    {inline(h[1].replace(/\*\*/g, ""), cite, `h${out.length}`)}
                </h3>,
            );
        } else if (li) {
            const ol = !li[1];
            if (!list || list.ol !== ol) {
                flush();
                list = { ol, items: [] };
            }
            list.items.push(li[2]);
        } else if (list && /^\s/.test(raw)) list.items[list.items.length - 1] += " " + line;
        else {
            if (list) flush();
            para.push(line);
        }
    }
    flush();
    if (code) endCode();
    return <>{out}</>;
}

/** Plain text for the clipboard: no marks, citations kept as [n]. */
export const plain = (t: string) =>
    t
        .replace(/==|\*\*/g, "")
        .replace(/^#{1,6}\s+/gm, "")
        .trim();
/** Source numbers in the order the text cites them. */
export const cited = (t: string) => [
    ...new Set(
        [...t.matchAll(/\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g)].flatMap((m) => m[1].split(",").map(Number)),
    ),
];
