// The answer above the results, written by the user's (or the operator's) language model.
// It streams in, marks its key phrase and names its sources. Runs only when the user turned it on.
import { useEffect, useRef, useState } from "react";
import {
    Check,
    ChevronDown,
    Copy,
    Loader2,
    MessagesSquare,
    RotateCcw,
    Search,
    Sparkles,
    Square,
} from "lucide-react";
import { T } from "@/lib/i18n";
import { Markdown, cited, plain } from "@/lib/markdown";
import { isSealed } from "@/lib/secret";
import { aiVault } from "@/lib/vault";
import { favicon, takeTokens, type Result } from "@/lib/search";
import type { Settings } from "@/lib/settings";
import { ICON, ICON_IMG, ICON_ON, SEG, SEG_HOVER } from "@/lib/surface";
import { useBy } from "@/lib/layout";
import { cn } from "@/lib/utils";

export interface Source {
    title: string;
    url: string;
    host: string;
    content: string;
}
export interface AiState {
    text: string;
    sources: Source[];
    queries: string[];
    step?: string;
    error?: string;
    busy?: boolean;
    done?: boolean;
    cached?: boolean;
}
type State = AiState;
const EMPTY: State = { text: "", sources: [], queries: [] };

export const ERR: Record<string, string> = {
    "not-configured": "Ayarlarda bir model adresi ve model adı gir",
    "unreachable-or-private":
        "Model adresine ulaşılamadı. Kendi adresin herkese açık olmalı; yerel bir model için sunucu yöneticisinin ayarı gerekir",
    unreachable: "Sunucunun modeline ulaşılamadı",
    "key-expired": "Bu anahtar artık açılamıyor, ayarlardan yeniden gir",
    auth: "Model anahtarı kabul edilmedi",
    quota: "Model hesabında bakiye kalmamış",
    "no-model": "Bu adreste böyle bir model yok",
    busy: "Model şu an yoğun ya da kullanım sınırın doldu. Biraz sonra yeniden dene",
    empty: "Model boş yanıt verdi",
};
export const STEP: Record<string, string> = {
    read: "Kaynaklar okunuyor…",
    search: "Ek arama yapılıyor…",
    think: "Düşünüyor…",
    write: "Yazılıyor…",
};

// Finished answers of this page view, so going back to a search does not ask the model again. Memory only.
const kept = new Map<string, State>();

export function Icon({ host, className }: { host: string; className?: string }) {
    const [ok, setOk] = useState(true);
    return (
        <span className={cn(ICON, ok ? ICON_ON : "bg-muted text-[9px] text-muted-foreground", className)}>
            {ok ? (
                <img
                    src={favicon(host)}
                    alt=""
                    loading="lazy"
                    className={ICON_IMG}
                    onError={() => setOk(false)}
                />
            ) : (
                host.charAt(0).toUpperCase()
            )}
        </span>
    );
}

export interface Links {
    href: (u: string) => string;
    newTab: boolean;
    site: (host: string) => string;
}
const linkProps = ({ href, newTab }: Links, u: string) => ({
    href: href(u),
    target: newTab ? "_blank" : undefined,
    rel: "noopener noreferrer nofollow",
});

/** "Wikipedia +2": opens the first source; the count unfolds the others in place. */
export function Cite({ src, links }: { src: Source[]; links: Links }) {
    const [open, setOpen] = useState(false);
    const pill =
        "inline-flex h-5 max-w-44 items-center gap-1 rounded-full bg-foreground/[0.07] text-[11.5px] leading-none text-muted-foreground no-underline transition-colors hover:bg-foreground/[0.13] hover:text-foreground dark:bg-white/[0.09] dark:hover:bg-white/[0.16]";
    return (
        <span className="ml-1 inline-flex max-w-full flex-wrap gap-1 align-[-4px]">
            {(open ? src : src.slice(0, 1)).map((s) => (
                <a
                    key={s.url}
                    {...linkProps(links, s.url)}
                    title={s.title}
                    className={cn(pill, "pl-0.5 pr-2")}
                >
                    <Icon host={s.host} className="size-4" />
                    <span className="truncate leading-4">{links.site(s.host)}</span>
                </a>
            ))}
            {!open && src.length > 1 && (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    aria-label={T("{n} kaynak daha", { n: src.length - 1 })}
                    className={cn(pill, "px-1.5 tabular-nums")}
                >
                    +{src.length - 1}
                </button>
            )}
        </span>
    );
}

/** The list of sources, unfolded under the answer by its source icons. */
export function AiSources({
    sources,
    className,
    ...links
}: Links & { sources: Source[]; className?: string }) {
    const [all, setAll] = useState(false);
    return (
        <section aria-label={T("Kaynaklar")} className={cn("rounded-3xl p-2", SEG, className)}>
            <ul>
                {(all ? sources : sources.slice(0, 3)).map((s) => (
                    <li key={s.url}>
                        <a
                            {...linkProps(links, s.url)}
                            className={cn("block rounded-2xl px-3 py-2.5", SEG_HOVER)}
                        >
                            <span className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                                <Icon host={s.host} className="size-[18px]" />
                                <span className="truncate">{links.site(s.host)}</span>
                            </span>
                            <span className="mt-1 line-clamp-2 text-[14.5px] font-medium leading-snug">
                                {s.title}
                            </span>
                            {s.content && (
                                <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-muted-foreground">
                                    {s.content}
                                </span>
                            )}
                        </a>
                    </li>
                ))}
            </ul>
            {sources.length > 3 && (
                <button
                    type="button"
                    onClick={() => setAll(!all)}
                    className={cn("mt-1 h-9 w-full rounded-2xl text-[13px]", SEG, SEG_HOVER)}
                >
                    {all ? T("Daha az göster") : T("Tümünü göster ({n})", { n: sources.length })}
                </button>
            )}
        </section>
    );
}

/** Asks one of the AI routes and reports its events through `put`; `get` is the state so far.
 *  The answer may come from the server's encrypted cache, which only this browser's secret opens; `fresh` asks the model anyway. */
export async function readAi(
    path: string,
    body: object,
    signal: AbortSignal,
    put: (p: Partial<AiState>) => void,
    get: () => AiState,
    fresh = false,
) {
    try {
        const vault = aiVault();
        const r = await fetch(path, {
            method: "POST",
            credentials: "omit",
            cache: "no-store",
            headers: { "content-type": "application/json" },
            signal,
            body: JSON.stringify({ ...body, ...(vault && { vault }), ...(fresh && { fresh }) }),
        });
        if (!r.ok || !r.body) throw new Error(r.status === 429 ? "busy" : "error");
        const reader = r.body.getReader(),
            dec = new TextDecoder();
        for (let buf = ""; ;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            const lines = buf.split("\n");
            buf = lines.pop()!;
            let add = "";
            for (const l of lines) {
                const e = JSON.parse(l);
                if (e.type === "text") add += e.d;
                else if (e.type === "sources") {
                    takeTokens(e.sv);
                    put({ sources: e.sources });
                } else if (e.type === "queries") put({ queries: e.queries });
                else if (e.type === "cached") put({ cached: true });
                else if (e.type === "step") put({ step: e.step });
                else if (e.type === "error") put({ error: e.error });
                else if (e.type === "done") {
                    put({ text: get().text + add, done: true });
                    add = "";
                }
            }
            if (add) put({ text: get().text + add, step: "write" });
        }
        if (!get().done && !get().error) put({ error: "error" });
    } catch (e) {
        if (!signal.aborted) put({ error: (e as Error).message });
    }
}

export interface AiSearch {
    lang: string;
    exclude: string[];
    tor: boolean;
    safe: 0 | 1 | 2;
    block: string[];
}

/** The finished summary of a search, for the AI mode to start from. */
export const summaryOf = (q: string, lang: string) =>
    [...kept].reverse().find(([id]) => {
        const k = JSON.parse(id);
        return k[0] === q && k[4].lang === lang;
    })?.[1];

/** `given`: the AI mode's answer to the same question. It is shown as it is, the model is not asked twice. */
export default function AiSummary({
    q,
    results,
    ai,
    operator,
    search,
    given,
    onStopGiven,
    onChat,
    ...links
}: Links & {
    given?: AiState;
    onStopGiven?: () => void;
    onChat: (st: AiState) => void;
    q: string;
    results: Result[];
    ai: Settings["ai"];
    operator: boolean;
    search: AiSearch;
}) {
    const own = !!(ai.endpoint && ai.model),
        on = ai.on && (own || operator) && results.length > 1;
    const deep = ai.deep !== false,
        id = JSON.stringify([q, own && ai.endpoint, own && ai.model, deep, search]); // not the results: they still settle while the answer starts
    const [mine, setSt] = useState<State>(EMPTY);
    const usable = !!given && !given.error && (given.busy || !!given.text);
    const shared = usable && !mine.busy && !mine.text && !mine.error,
        st = shared ? given! : mine;
    const [open, setOpen] = useState(false);
    const [tall, setTall] = useState(false);
    const [list, setList] = useState(false);
    const [copied, setCopied] = useState(false);
    const stop = useRef<AbortController | null>(null);
    const body = useRef<HTMLDivElement>(null);

    const go = async (fresh = false) => {
        stop.current?.abort();
        const ac = (stop.current = new AbortController());
        let s: State = { ...EMPTY, busy: true, step: deep ? "read" : "write" };
        const put = (p: Partial<State>) => {
            s = { ...s, ...p };
            if (stop.current === ac) setSt(s);
        };
        put({});
        await readAi(
            "/api/summarize",
            {
                q,
                deep,
                lang: search.lang,
                safe: search.safe,
                ...(search.tor && { tor: true }),
                ...(search.exclude.length && { exclude: search.exclude.join(",") }),
                ...(search.block.length && { block: search.block.slice(0, 300) }),
                results: results.slice(0, 30).map(
                    // the server takes the ones in the user's language first
                    (x) => ({
                        title: x.title.slice(0, 300),
                        url: x.url.slice(0, 2000),
                        content: (x.content || "").slice(0, 600),
                    }),
                ),
                ...(own && {
                    endpoint: ai.endpoint,
                    model: ai.model,
                    ...(isSealed(ai.key) && { key: ai.key }),
                }),
            },
            ac.signal,
            put,
            () => s,
            fresh,
        );
        put({ busy: false });
        if (s.done) {
            kept.set(id, s);
            if (kept.size > 30) kept.delete(kept.keys().next().value!);
        }
    };

    useEffect(() => {
        setOpen(false);
        setList(false);
        const old = kept.get(id);
        setSt(old ?? EMPTY);
        if (on && !old && !usable && ai.auto !== false) go();
        return () => {
            stop.current?.abort();
            stop.current = null;
        };
    }, [q, on, search.lang]);

    // Cited sources in the order they are cited.
    const nums = cited(st.text).filter((n) => st.sources[n - 1]);
    const used = nums.map((n) => st.sources[n - 1]);
    const by = useBy();
    // Clamped or not: measured again when the text grows, the window narrows or a pill unfolds.
    useEffect(() => {
        const el = body.current;
        if (!el || open) return;
        const ro = new ResizeObserver(() => setTall(el.scrollHeight > el.clientHeight + 8));
        ro.observe(el);
        ro.observe(el.firstElementChild!);
        return () => ro.disconnect();
    }, [!!st.text, open]);

    if (!on) return null;
    const icon =
        "grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";
    return (
        <section
            aria-label={T("Yapay zekâ özeti")}
            aria-busy={st.busy}
            className={by(
                "mb-5 border-b border-border/70 pb-4",
                cn("mb-4 rounded-3xl px-4 py-4 sm:px-6", SEG),
            )}
        >
            <div className="flex min-h-8 items-center gap-2 text-[14px]">
                <Sparkles className="size-4 shrink-0 text-brand" />
                <h2 className="shrink-0 font-medium">{T("Yapay zekâ özeti")}</h2>
                {st.cached && !st.busy && (
                    <span className="truncate text-[12.5px] text-muted-foreground">· {T("önbellek")}</span>
                )}
                {st.busy ? (
                    <>
                        <span
                            role="status"
                            className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground"
                        >
                            <Loader2 className="size-3.5 shrink-0 animate-spin" />
                            <span className="truncate">{T(STEP[st.step ?? "write"])}</span>
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                if (shared) {
                                    onStopGiven?.();
                                    return;
                                }
                                const c = stop.current;
                                stop.current = null;
                                c?.abort();
                                setSt((s) => ({ ...s, busy: false }));
                            }}
                            className="ml-auto flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        >
                            <Square className="size-3" />
                            {T("Durdur")}
                        </button>
                    </>
                ) : (
                    !st.text &&
                    !st.error && (
                        <button
                            type="button"
                            onClick={() => go()}
                            className="ml-auto h-9 rounded-full bg-primary px-3.5 text-[13.5px] text-primary-foreground hover:bg-primary/90"
                        >
                            {T("Özetle")}
                        </button>
                    )
                )}
            </div>

            {st.busy && !st.text && (
                <div className="mt-2 flex flex-col gap-3">
                    {st.queries.length > 0 && (
                        <ul className="flex flex-wrap gap-1.5">
                            {st.queries.map((x) => (
                                <li
                                    key={x}
                                    className={cn(
                                        "flex h-7 max-w-full items-center gap-1.5 rounded-full px-2.5 text-[12.5px] text-muted-foreground",
                                        SEG,
                                    )}
                                >
                                    <Search className="size-3 shrink-0" />
                                    <span className="truncate">{x}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                    <div className="flex flex-col gap-2.5" aria-hidden>
                        {["w-full", "w-11/12", "w-3/5"].map((w) => (
                            <span
                                key={w}
                                className={cn(
                                    "h-3.5 animate-pulse rounded-full bg-foreground/[0.07] dark:bg-white/[0.08]",
                                    w,
                                )}
                            />
                        ))}
                    </div>
                </div>
            )}

            {st.text && (
                <>
                    <div
                        ref={body}
                        className={cn(
                            "mt-2 text-[15.5px] leading-[1.6]",
                            !open && "max-h-[22rem] overflow-hidden",
                            !open && tall && "[mask-image:linear-gradient(to_bottom,black_75%,transparent)]",
                        )}
                    >
                        <div className="flex flex-col gap-3 pb-1">
                            <Markdown
                                text={st.text}
                                live={st.busy}
                                cite={(n, key) => {
                                    const src = n.map((x) => st.sources[x - 1]).filter(Boolean);
                                    return src.length ? <Cite key={key} src={src} links={links} /> : null;
                                }}
                            />
                        </div>
                    </div>
                    {(tall || open) && (
                        <button
                            type="button"
                            aria-expanded={open}
                            onClick={() => setOpen(!open)}
                            className={cn(
                                "mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-full text-[13px]",
                                SEG,
                                SEG_HOVER,
                            )}
                        >
                            {open ? T("Daha az göster") : T("Daha fazla göster")}
                            <ChevronDown
                                className={cn("size-3.5 transition-transform", open && "rotate-180")}
                            />
                        </button>
                    )}
                </>
            )}
            {st.error && (
                <p className="mt-2 text-[13.5px] text-muted-foreground">
                    {T(ERR[st.error] ?? "Özet alınamadı")}
                </p>
            )}

            {!st.busy && (st.text || st.error) && (
                <div className="-ml-2 mt-2 flex items-center gap-0.5">
                    {st.text && (
                        <button
                            type="button"
                            aria-label={copied ? T("Kopyalandı") : T("Kopyala")}
                            className={icon}
                            onClick={() =>
                                navigator.clipboard
                                    .writeText(
                                        `${plain(st.text)}\n\n${nums.map((n) => `[${n}] ${st.sources[n - 1].url}`).join("\n")}`,
                                    )
                                    .then(() => {
                                        setCopied(true);
                                        setTimeout(() => setCopied(false), 1500);
                                    })
                                    .catch(() => {})
                            }
                        >
                            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                        </button>
                    )}
                    <button
                        type="button"
                        aria-label={T("Yeniden yaz")}
                        onClick={() => go(true)}
                        className={icon}
                    >
                        <RotateCcw className="size-4" />
                    </button>
                    {used.length > 0 && (
                        <button
                            type="button"
                            aria-expanded={list}
                            aria-label={T("Kaynaklar")}
                            onClick={() => setList(!list)}
                            className="ml-1 flex h-8 shrink-0 items-center rounded-full px-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        >
                            {used.slice(0, 3).map((s, i) => (
                                <Icon
                                    key={s.url}
                                    host={s.host}
                                    className={cn("size-5 ring-2 ring-background", i > 0 && "-ml-1.5")}
                                />
                            ))}
                            {used.length > 3 && (
                                <span className="ml-1.5 tabular-nums">+{used.length - 3}</span>
                            )}
                        </button>
                    )}
                    {st.done && (
                        <button
                            type="button"
                            onClick={() => onChat(st)}
                            className="ml-1 flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] text-link hover:underline"
                        >
                            <MessagesSquare className="size-3.5" />
                            {T("Sohbette devam et")}
                        </button>
                    )}
                    <span
                        className="ml-auto min-w-0 truncate pl-2 text-xs text-muted-foreground"
                        title={own ? T("Kendi modelin: {m}", { m: ai.model }) : T("Sunucunun modeli")}
                    >
                        {T("Model yanılabilir, kaynaklara bak")}
                    </span>
                </div>
            )}
            {list && used.length > 0 && <AiSources sources={used} {...links} className="mt-2" />}
        </section>
    );
}
