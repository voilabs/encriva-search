// The AI mode: a conversation with the user's (or the operator's) language model about the search.
// Every question is searched first and answered with its sources. lib/chats.ts keeps the conversations in this browser.
import { Copyright } from "@/components/SiteFooter";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import {
    ArrowDown,
    ArrowUp,
    Check,
    ChevronDown,
    Copy,
    Loader2,
    RotateCcw,
    Search,
    Sparkles,
    Square,
} from "lucide-react";
import {
    AiSources,
    Cite,
    ERR,
    Icon,
    readAi,
    STEP,
    type AiSearch,
    type AiState,
    type Links,
} from "@/components/AiSummary";
import { T } from "@/lib/i18n";
import { Markdown, cited, plain } from "@/lib/markdown";
import { isSealed } from "@/lib/secret";
import type { Settings } from "@/lib/settings";
import { SEG } from "@/lib/surface";
import { cn } from "@/lib/utils";

export interface Turn {
    q: string;
    st: AiState;
    lang?: string;
    cut?: boolean;
}
// One reading column in the exact middle of the page; sources unfold under each answer.
const shell =
    "mx-auto grid w-full max-w-[748px] grid-cols-[minmax(0,1fr)] px-4 sm:px-6 2xl:max-w-none 2xl:grid-cols-[minmax(0,1fr)_minmax(0,700px)_minmax(0,1fr)] 2xl:gap-x-8";
const EASE = [0.23, 1, 0.32, 1] as const;
const NEW: AiState = { text: "", sources: [], queries: [], busy: true, step: "search" };

/** `stop` is the running request. It belongs to the page, so an answer goes on while another tab is open.
 *  `pending`: the question a reload cut off, asked again once.
 *  `ready`: null while it is not known yet whether there is a model to ask. */
export default function AiMode({
    start,
    turns,
    setTurns,
    ai,
    ready,
    search,
    stop,
    pending,
    onFirst,
    onSettings,
    ...links
}: Links & {
    start: string;
    turns: Turn[];
    setTurns: React.Dispatch<React.SetStateAction<Turn[]>>;
    ai: Settings["ai"];
    ready: boolean | null;
    search: AiSearch;
    stop: React.RefObject<AbortController | null>;
    pending: React.RefObject<string>;
    onFirst: (q: string) => void;
    onSettings: () => void;
}) {
    const [draft, setDraft] = useState("");
    const box = useRef<HTMLTextAreaElement>(null);
    const { away, toEnd } = useFollow(turns);
    const busy = !!turns.at(-1)?.st.busy;
    const idle = () =>
        setTurns((ts) => ts.map((t) => (t.st.busy ? { ...t, st: { ...t.st, busy: false } } : t)));

    const ask = async (text: string, before = turns, fresh = false) => {
        const q = text.trim();
        if (!q || !ready) return;
        stop.current?.abort();
        const ac = (stop.current = new AbortController()),
            at = before.length;
        if (!at) onFirst(q);
        let s = NEW;
        setTurns([...before, { q, st: s, lang: search.lang }]);
        const put = (p: Partial<AiState>) => {
            s = { ...s, ...p };
            if (stop.current === ac) setTurns((ts) => ts.map((t, i) => (i === at ? { ...t, st: s } : t)));
        };
        const told = before.filter((t) => t.st.text).slice(-10);
        await readAi(
            "/api/chat",
            {
                messages: [
                    ...told.flatMap((t) => [
                        { role: "user", content: t.q },
                        { role: "assistant", content: t.st.text.slice(0, 8900) },
                    ]),
                    { role: "user", content: q },
                ],
                sources: (told.at(-1)?.st.sources ?? [])
                    .slice(0, 8)
                    .map((x) => ({ title: x.title, url: x.url, content: x.content })),
                lang: search.lang,
                safe: search.safe,
                ...(search.tor && { tor: true }),
                ...(search.exclude.length && { exclude: search.exclude.join(",") }),
                ...(search.block.length && { block: search.block.slice(0, 300) }),
                ...(ai.endpoint &&
                    ai.model && {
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
    };
    const send = () => {
        if (busy || !draft.trim()) return;
        ask(draft);
        setDraft("");
    };
    const halt = () => {
        const c = stop.current;
        stop.current = null;
        c?.abort();
        idle();
    };

    useEffect(() => {
        if (!ready) return;
        const q = pending.current || (turns.length ? "" : start);
        pending.current = "";
        if (q) ask(q);
    }, [ready]);
    useEffect(() => {
        if (ready && !matchMedia("(max-width: 639px)").matches) box.current?.focus({ preventScroll: true });
    }, [ready]);
    useEffect(() => {
        const b = box.current;
        if (b) {
            b.style.height = "auto";
            b.style.height = `${Math.min(b.scrollHeight, 200)}px`;
        }
    }, [draft, ready]);

    if (ready === null) return <main className="flex-1" />;
    if (!ready)
        return (
            <main className="grid flex-1 place-items-center px-4 pb-24">
                <div className="flex max-w-md flex-col items-center text-center">
                    <Sparkles className="size-7 text-brand" strokeWidth={1.75} />
                    <h1 className="mt-4 font-display text-[26px] font-semibold leading-tight tracking-tight">
                        {T("AI Modu için bir model gerekli")}
                    </h1>
                    <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
                        {T(
                            "Ayarlara OpenAI uyumlu bir model adresi ve model adı gir. Soruların ve okunan sayfaların metni yalnızca o modele gider.",
                        )}
                    </p>
                    <a
                        href="/settings/advanced"
                        onClick={onSettings}
                        className="mt-6 inline-flex h-11 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                    >
                        {T("Modeli ayarla")}
                    </a>
                </div>
            </main>
        );

    const round = "grid size-10 shrink-0 place-items-center rounded-full transition-colors";
    return (
        <>
            <main className="flex flex-1 flex-col" aria-busy={busy}>
                {!turns.length && (
                    <div className="grid flex-1 place-items-center px-4 py-10 sm:items-end sm:pb-5">
                        <div className="max-w-lg text-center">
                            <h1 className="font-display text-[30px] font-semibold leading-tight tracking-tight sm:text-[36px]">
                                {T("Ne öğrenmek istiyorsun?")}
                            </h1>
                            <p className="mt-3 text-[15px] text-muted-foreground">
                                {T("Sorunu web'de arar, sayfaları okur ve kaynaklarıyla anlatır")}
                            </p>
                        </div>
                    </div>
                )}
                {turns.map((t, i) => (
                    <motion.article
                        key={i}
                        initial={t.st.busy ? { opacity: 0, y: 8 } : false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35, ease: EASE }}
                        className={cn(
                            shell,
                            "scroll-mt-24 pt-8 lg:scroll-mt-16",
                            i > 0 && i === turns.length - 1 && "min-h-[calc(100svh-15rem)] content-start",
                        )}
                    >
                        <Answer
                            t={t}
                            links={links}
                            onRetry={() => ask(t.q, turns.slice(0, i), true)}
                            canRetry={!busy && i === turns.length - 1}
                        />
                    </motion.article>
                ))}
            </main>
            {/* Empty: from sm the box stands in the middle, right under the question. The first question slides it to the bottom, where it stays, in line with the answers. */}
            <div
                className={cn(
                    "sticky bottom-0 z-10 bg-background pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3",
                    !turns.length && "sm:static sm:h-[50svh]",
                )}
            >
                <AnimatePresence>
                    {away && turns.length > 0 && (
                        <motion.button
                            key="end"
                            type="button"
                            onClick={toEnd}
                            aria-label={T("En alta in")}
                            title={T("En alta in")}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 8 }}
                            transition={{ duration: 0.2, ease: EASE }}
                            className="absolute -top-11 left-1/2 -ml-[22px] flex size-11 flex-col items-center justify-center rounded-full bg-popover text-foreground shadow-[0_2px_6px_rgb(0_0_0/0.08),0_8px_24px_-8px_rgb(0_0_0/0.35)] ring-1 ring-foreground/[0.1] transition-colors hover:bg-accent dark:ring-white/[0.12]"
                        >
                            {busy ? (
                                <>
                                    <span className="ai-dots" aria-hidden>
                                        <i />
                                        <i />
                                        <i />
                                    </span>
                                    <ChevronDown className="-mb-1.5 mt-0.5 size-4" />
                                </>
                            ) : (
                                <ArrowDown className="size-5" />
                            )}
                        </motion.button>
                    )}
                </AnimatePresence>
                <div className={shell}>
                    <motion.form
                        layout="position"
                        layoutDependency={!turns.length}
                        transition={{ layout: { duration: 0.65, ease: [0.45, 0.05, 0.1, 1] } }}
                        className="min-w-0 2xl:col-start-2"
                        onSubmit={(e) => {
                            e.preventDefault();
                            send();
                        }}
                    >
                        <div
                            data-pill
                            className="flex items-end gap-2 rounded-[26px] bg-card p-1.5 pl-5 ring-1 ring-foreground/[0.1] transition-shadow focus-within:ring-2 focus-within:ring-brand/50 dark:bg-white/[0.06] dark:ring-white/[0.09]"
                        >
                            <textarea
                                ref={box}
                                rows={1}
                                value={draft}
                                maxLength={4000}
                                onChange={(e) => setDraft(e.target.value)}
                                enterKeyHint="send"
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                                        e.preventDefault();
                                        send();
                                    }
                                }}
                                placeholder={turns.length ? T("Devamını sor…") : T("Bir şey sor…")}
                                aria-label={T("Soru")}
                                className="min-h-10 min-w-0 flex-1 resize-none bg-transparent py-2 text-base leading-6 outline-none placeholder:text-muted-foreground"
                            />
                            {busy ? (
                                <button
                                    type="button"
                                    onClick={halt}
                                    aria-label={T("Durdur")}
                                    title={T("Durdur")}
                                    className={cn(
                                        round,
                                        "bg-foreground/[0.08] hover:bg-foreground/[0.14] dark:bg-white/[0.12] dark:hover:bg-white/[0.18]",
                                    )}
                                >
                                    <Square className="size-3.5 fill-current" />
                                </button>
                            ) : (
                                <button
                                    type="submit"
                                    disabled={!draft.trim()}
                                    aria-label={T("Gönder")}
                                    title={T("Gönder")}
                                    className={cn(
                                        round,
                                        "bg-primary text-primary-foreground hover:bg-primary/85 disabled:bg-foreground/[0.08] disabled:text-muted-foreground dark:disabled:bg-white/[0.08]",
                                    )}
                                >
                                    <ArrowUp className="size-5" />
                                </button>
                            )}
                        </div>
                        <p className="mt-2 text-center text-xs text-muted-foreground">
                            {T("Model yanılabilir, kaynaklara bak")}
                        </p>
                    </motion.form>
                </div>
                <Copyright className="mt-2 text-center" />
            </div>
        </>
    );
}

/** Keeps the end of the page in view while an answer is written. Scrolling up lets go of it, reaching the end takes hold again. */
function useFollow(turns: Turn[]) {
    const [away, setAway] = useState(false);
    const held = useRef(true),
        raf = useRef(0),
        was = useRef(false);
    const still = useReducedMotionConfig();
    const rest = () => document.documentElement.scrollHeight - innerHeight - scrollY;
    const glide = () => {
        raf.current = 0;
        const d = rest();
        if (!held.current || d < 1) return;
        window.scrollTo(0, scrollY + (still ? d : Math.max(1, Math.ceil(d * 0.16))));
        if (!still) raf.current = requestAnimationFrame(glide);
    };
    const follow = () => {
        if (!raf.current) raf.current = requestAnimationFrame(glide);
    };

    useEffect(() => {
        let y = scrollY;
        const letGo = () => {
            if (scrollY > 0) held.current = false;
        };
        const onScroll = () => {
            const d = rest();
            if (scrollY > y && d < 24) held.current = true;
            else if (scrollY < y - 1 && d > 24) held.current = false; // the scrollbar or the keyboard
            y = scrollY;
            setAway(d > 120);
        };
        const onWheel = (e: WheelEvent) => {
            if (e.deltaY < 0) letGo();
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll);
        window.addEventListener("wheel", onWheel, { passive: true });
        window.addEventListener("touchmove", letGo, { passive: true });
        return () => {
            cancelAnimationFrame(raf.current);
            raf.current = 0;
            window.removeEventListener("scroll", onScroll);
            window.removeEventListener("resize", onScroll);
            window.removeEventListener("wheel", onWheel);
            window.removeEventListener("touchmove", letGo);
        };
    }, []);
    useEffect(() => {
        if (turns.at(-1)?.st.busy) held.current = true;
    }, [turns.length]); // a new question
    useEffect(() => {
        const busy = !!turns.at(-1)?.st.busy;
        if (held.current && (busy || was.current)) follow(); // once more after the end, for the buttons under the answer
        was.current = busy;
        setAway(rest() > 120 && !(held.current && busy));
    }, [turns]);
    return {
        away,
        toEnd: () => {
            held.current = true;
            follow();
        },
    };
}

function Answer({
    t: { q, st },
    links,
    onRetry,
    canRetry,
}: {
    t: Turn;
    links: Links;
    onRetry: () => void;
    canRetry: boolean;
}) {
    const [copied, setCopied] = useState(false);
    const [list, setList] = useState(false);
    const nums = cited(st.text).filter((n) => st.sources[n - 1]),
        used = nums.map((n) => st.sources[n - 1]);
    const btn =
        "grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";
    const copy = () =>
        navigator.clipboard
            .writeText(
                `${plain(st.text)}\n\n${nums.map((n) => `[${n}] ${st.sources[n - 1].url}`).join("\n")}`.trim(),
            )
            .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
            })
            .catch(() => {});
    return (
        <>
            <div className="min-w-0 2xl:col-start-2">
                <h2
                    className={cn(
                        "ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-lg px-4 py-2.5 text-[15.5px] leading-normal [overflow-wrap:anywhere]",
                        SEG,
                    )}
                >
                    {q}
                </h2>
                {st.busy && !st.text && (
                    <div className="mt-6 flex flex-col gap-3">
                        <span
                            role="status"
                            className="flex items-center gap-2 text-[14px] text-muted-foreground"
                        >
                            <Loader2 className="size-4 animate-spin" />
                            {st.step === "search" ? T("Web'de aranıyor…") : T(STEP[st.step ?? "write"])}
                        </span>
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
                    </div>
                )}
                {st.text && (
                    <div className="mt-6 flex flex-col gap-3.5 text-[16px] leading-[1.65]">
                        <Markdown
                            text={st.text}
                            live={st.busy}
                            cite={(n, key) => {
                                const src = n.map((x) => st.sources[x - 1]).filter(Boolean);
                                return src.length ? <Cite key={key} src={src} links={links} /> : null;
                            }}
                        />
                    </div>
                )}
                {st.error && (
                    <p role="alert" className="mt-6 text-[14.5px] text-muted-foreground">
                        {T(ERR[st.error] ?? "Yanıt alınamadı")}
                    </p>
                )}
                {!st.busy && (
                    <div className="-ml-2 mt-3 flex items-center gap-0.5">
                        {st.text && (
                            <button
                                type="button"
                                onClick={copy}
                                aria-label={copied ? T("Kopyalandı") : T("Kopyala")}
                                title={T("Kopyala")}
                                className={btn}
                            >
                                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                            </button>
                        )}
                        {canRetry &&
                            (st.text ? (
                                <button
                                    type="button"
                                    onClick={onRetry}
                                    aria-label={T("Yeniden yaz")}
                                    title={T("Yeniden yaz")}
                                    className={btn}
                                >
                                    <RotateCcw className="size-4" />
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={onRetry}
                                    className="ml-2 h-10 rounded-full bg-foreground/[0.06] px-5 text-sm font-medium transition-colors hover:bg-foreground/[0.1] dark:bg-white/[0.09] dark:hover:bg-white/[0.14]"
                                >
                                    {T("Yeniden dene")}
                                </button>
                            ))}
                        {used.length > 0 && (
                            <button
                                type="button"
                                aria-expanded={list}
                                aria-label={T("Kaynaklar")}
                                onClick={() => setList(!list)}
                                className="ml-1 flex h-9 shrink-0 items-center rounded-full px-2 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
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
                    </div>
                )}
                {list && used.length > 0 && <AiSources sources={used} {...links} className="mt-2" />}
            </div>
        </>
    );
}
