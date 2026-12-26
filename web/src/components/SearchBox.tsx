// The search box with its suggestion list: typed suggestions, recent searches and trends, bang completion, the
// Wikipedia card and the full-screen sheet on phones. The home page and the results page both use it; what a
// search does (open the results page, the AI page) is up to the page.
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
    ArrowLeft,
    ArrowUp,
    ArrowUpLeft,
    ArrowUpRight,
    Globe,
    History,
    Search,
    Sparkles,
    X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AiSaber } from "@/components/AiSaber";
import { SearchIdle } from "@/components/SearchIdle";
import { Thumb } from "@/components/Thumb";
import { applyEdits } from "@/lib/bangs";
import { loadHistory, removeHistory, clearHistory } from "@/lib/localhistory";
import type { Settings } from "@/lib/settings";
import {
    favicon,
    loadBangs,
    matchBangs,
    loadTrends,
    suggest,
    suggestCached,
    suggestCard,
    suggestNear,
    urlQuery,
    viaSpy,
    type BangInfo,
    type Sug,
    type SugCard,
    type Trend,
} from "@/lib/search";
import { ICON, ICON_IMG, ICON_ON } from "@/lib/surface";
import { useBy } from "@/lib/layout";
import { T, uiLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const EASE = [0.23, 1, 0.32, 1] as const;
const KIT_POP =
    "select-menu rounded-[22px] shadow-[0_1px_2px_rgb(0_0_0/0.06),0_20px_48px_-12px_rgb(0_0_0/0.4)] ring-1 ring-foreground/[0.06] dark:ring-white/[0.06]";

export interface SearchBoxHandle {
    /** Focuses the box and selects its words; `open` also opens the list. */
    focus: (open?: boolean) => void;
    /** Closes the list and drops the suggestions in flight (a search has started). */
    close: () => void;
}

export default function SearchBox({
    value: query,
    onValue: setQuery,
    variant,
    current,
    settings,
    updateSettings,
    onSearch,
    onAsk,
    onFull,
    onFocusBox,
    handle,
    ready = true,
}: {
    value: string;
    onValue: (v: string) => void;
    /** "home": the big box in the middle of the home page, with the AI mode switch. "bar": in the results page's header. */
    variant: "home" | "bar";
    /** The search on screen, if any: its words do not count as typed. */
    current?: string;
    settings: Settings;
    updateSettings: (p: Partial<Settings>) => void;
    onSearch: (q: string) => void;
    /** The home box with the AI mode switch on: the question goes to the AI page. */
    onAsk?: (q: string) => void;
    /** The box went full screen on a phone (the page may need to lift its header). */
    onFull?: (full: boolean) => void;
    onFocusBox?: () => void;
    handle?: Ref<SearchBoxHandle>;
    /** The saved settings are in: trends wait for them (Tor-only must be known first). */
    ready?: boolean;
}) {
    const home = variant === "home",
        by = useBy();
    const active = current ? { q: current } : null;
    const inputRef = useRef<HTMLInputElement>(null);
    const [askAi, setAskAi] = useState(false); // the home search box asks the AI mode instead of searching
    const settingsReady = ready;
    const [sugs, setSugs] = useState<string[]>([]);
    const [sugSel, setSugSel] = useState(-1);
    const [sugInfo, setSugInfo] = useState<Map<string, Sug>>(new Map()); // picture and description of each suggestion
    // Bang autocomplete: "!" + letters at the end of the box.
    const [allBangs, setAllBangs] = useState<BangInfo[]>([]);
    const [bangSel, setBangSel] = useState(0);
    const bangTok = settings.bangs ? query.match(/(?:^|\s)!([a-z0-9_]*)$/i) : null;
    useEffect(() => {
        if (bangTok && !allBangs.length) loadBangs().then(setAllBangs);
    }, [!!bangTok]);
    const myBangs: BangInfo[] = settings.customBangs.map((b) => ({
        bang: b.bang,
        label:
            b.label ||
            (b.target.startsWith("!")
                ? T("{bang} kısayolu", { bang: b.target })
                : b.target.split("/")[2] || b.target),
        kind: b.target.startsWith("!") ? "engine" : "external",
        external: !b.target.startsWith("!"),
    }));
    const bangSugs = bangTok
        ? matchBangs(
              [
                  ...myBangs,
                  ...applyEdits(allBangs, settings.bangEdits).filter(
                      (x) => !myBangs.some((m) => m.bang === x.bang),
                  ),
              ],
              bangTok[1],
          )
        : [];
    useEffect(() => setBangSel(0), [bangTok?.[1]]);
    const applyBang = (b: BangInfo) => {
        const v = query.slice(0, query.length - bangTok![1].length - 1) + "!" + b.bang + " ";
        lastTyped.current = v;
        setQuery(v);
        inputRef.current?.focus();
    };
    const [card, setCard] = useState<SugCard | null>(null);
    const [sugOpen, setSugOpen] = useState(false);
    const [toolsOpen, setToolsOpen] = useState(false); // filter row under the categories
    // Phones: focusing the search box turns it into a full-screen search (box on top, suggestions below).
    const [narrow, setNarrow] = useState(false);
    const [focused, setFocused] = useState(false);
    useEffect(() => {
        const m = matchMedia("(max-width: 639px)"),
            on = () => setNarrow(m.matches);
        on();
        m.addEventListener("change", on);
        return () => m.removeEventListener("change", on);
    }, []);
    const full = narrow && focused;
    useEffect(() => {
        if (!full) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = "hidden"; // the page under the sheet stays put
        return () => {
            document.body.style.overflow = prev;
        };
    }, [full]);
    const sugReqs = useRef(new Map<string, AbortController>()); // suggestion requests in flight, by their words
    const lastTyped = useRef("");
    const [hist, setHist] = useState<string[]>([]);
    useEffect(() => {
        setHist(settings.keepHistory ? loadHistory() : []);
    }, [settings.keepHistory, sugOpen]); // read again on open: a search adds to it
    // The words in the box may come from a search, a link or a picked row: from here on they count as typed.
    const syncTyped = () => {
        if (lastTyped.current !== query) setSugs([]); // the list belongs to other words
        lastTyped.current = query;
        setSugSel(-1);
    };
    const openSugs = () => {
        if (!sugOpen) {
            syncTyped();
            setSugOpen(true);
        }
    };

    // Debounced autocomplete (opt-out in settings). Runs when the list opens too, for the search on screen.
    // A request is not dropped when another letter comes: while the box still starts with its words, its
    // answer is shown when it lands (the rows that still fit). Someone typing a letter every 130 ms used to see
    // the list only when they paused, each answer cancelled by the next key.
    useEffect(() => {
        if (!sugOpen) return;
        // Arrow keys put a suggestion in the box without changing lastTyped: keep the list as is.
        if (query !== lastTyped.current) return;
        const lang = settings.lang;
        if (!settings.autocomplete || query.trim().length < 2 || /(?:^|\s)!([a-z0-9_]*)$/i.test(query)) {
            for (const ac of sugReqs.current.values()) ac.abort();
            sugReqs.current.clear();
            setSugs([]);
            return;
        }
        const showSugs = (xs: Sug[]) => {
            setSugs(xs.map((x) => x.q));
            setSugInfo(new Map(xs.map((x) => [x.q, x])));
            setSugSel(-1);
        };
        // The best list for what is in the box now: its own answer, else a shorter beginning's rows that fit.
        const refresh = () => {
            const now = lastTyped.current.trim();
            if (now.length < 2) return;
            const xs = suggestCached(now, lang) ?? suggestNear(now, lang);
            if (xs?.length) showSugs(xs);
        };
        const q = query.trim(),
            low = q.toLocaleLowerCase(settings.lang);
        if (suggestCached(q, lang)) {
            refresh();
            return;
        }
        refresh();
        // Requests for words the box no longer starts with are of no use.
        for (const [k, ac] of sugReqs.current)
            if (!low.startsWith(k.toLocaleLowerCase(settings.lang))) {
                ac.abort();
                sugReqs.current.delete(k);
            }
        const t = setTimeout(async () => {
            if (sugReqs.current.has(q)) return;
            const ac = new AbortController();
            sugReqs.current.set(q, ac);
            try {
                await suggest(q, lang, ac.signal);
                if (!ac.signal.aborted) refresh();
            } catch {
            } finally {
                if (sugReqs.current.get(q) === ac) sugReqs.current.delete(q);
            }
        }, 50);
        return () => clearTimeout(t);
    }, [query, sugOpen, settings.autocomplete, settings.lang, settings.suggestFrom]);

    // Empty box: recent searches and trends. With autocomplete off, also for the words of the search on screen.
    // While the arrow keys walk the list the box shows the picked row; what was typed is in lastTyped.
    const typed = sugSel >= 0 ? lastTyped.current : query;
    const idle = !typed.trim() || (!!active && typed.trim() === active.q && !settings.autocomplete);
    const [trends, setTrends] = useState<Trend[] | null>(null); // null = loading
    // Only for the empty home page or an open box: a search page opened from a link never asks.
    const wantTrends =
        settingsReady &&
        settings.trends &&
        ((!active && !(typeof location !== "undefined" && urlQuery())) || sugOpen);
    useEffect(() => {
        if (!wantTrends) return;
        let on = true;
        loadTrends(settings.lang).then((v) => {
            if (on) setTrends(v);
        });
        return () => {
            on = false;
        };
    }, [wantTrends, settings.lang, settings.torOnly]);
    const short = !active && !full; // the home page box sits mid-screen: fewer rows fit under it
    const recent = idle ? hist.filter((h) => h !== active?.q).slice(0, short ? 4 : 6) : [];
    const hotMax = short && recent.length ? Math.max(3, 7 - recent.length) : 6;
    const hot = !settings.trends
        ? []
        : trends && trends.filter((t) => !recent.includes(t.q)).slice(0, hotMax);
    // Earlier searches that start with what is typed come first.
    const low = typed.trim().toLocaleLowerCase(settings.lang);
    const mine =
        idle || bangTok
            ? []
            : hist
                  .filter((h) => {
                      const l = h.toLocaleLowerCase(settings.lang);
                      return l !== low && l.startsWith(low);
                  })
                  .slice(0, 2);
    const items = idle
        ? [...recent, ...(hot ?? []).map((t) => t.q)]
        : [
              ...mine,
              ...sugs.filter(
                  (s) =>
                      !mine.some(
                          (m) => m.toLocaleLowerCase(settings.lang) === s.toLocaleLowerCase(settings.lang),
                      ),
              ),
          ];
    const sugPics = !idle && items.some((q) => !mine.includes(q) && !domainOf(q) && sugInfo.get(q)?.img); // a larger picture in the list: the small icons centre under it
    const popOpen =
        sugOpen && (idle ? items.length > 0 || !hot : items.length > 0 || !!card || bangSugs.length > 0);
    const showRow = (i: number) =>
        requestAnimationFrame(() =>
            document.getElementById(`sug-${Math.max(i, 0)}`)?.scrollIntoView({ block: "nearest" }),
        );
    const aiBox = askAi && home;
    const pick = (q: string) => {
        setQuery(q);
        if (aiBox) onAsk?.(q);
        else onSearch(q);
        inputRef.current?.blur();
    };

    // Exact-match card for the typed query, or for the suggestion picked with the arrow keys.
    const cardFor = idle ? "" : ((sugSel >= 0 ? items[sugSel] : query.trim()) ?? "");
    useEffect(() => {
        if (!settings.autocomplete || !sugOpen || cardFor.length < 2) {
            setCard(null);
            return;
        }
        const ac = new AbortController();
        const t = setTimeout(() => {
            suggestCard(cardFor, settings.lang, ac.signal)
                .then((c) => {
                    if (!ac.signal.aborted) setCard(c);
                })
                .catch(() => {});
        }, 200);
        return () => {
            clearTimeout(t);
            ac.abort();
        };
    }, [cardFor, sugOpen, settings.autocomplete, settings.lang]);
    useImperativeHandle(handle, () => ({
        focus: (open) => {
            inputRef.current?.focus();
            inputRef.current?.select();
            if (open) setSugOpen(true);
        },
        close: () => {
            setSugs([]);
            setSugOpen(false);
            for (const ac of sugReqs.current.values()) ac.abort();
            sugReqs.current.clear();
        },
    }));
    useEffect(() => {
        onFull?.(full);
    }, [full]); // eslint-disable-line react-hooks/exhaustive-deps
    // Desktop only: on a phone autofocus would open the full-screen search the moment the page loads.
    useEffect(() => {
        if (home && !matchMedia("(max-width: 639px)").matches)
            inputRef.current?.focus({ preventScroll: true });
    }, [home]);

    return (
        <form
            role="search"
            className={cn(
                "relative w-full",
                home ? by("max-w-2xl", "max-w-2xl") : "min-w-0 flex-1",
                aiBox && "isolate z-30",
                full &&
                    "fixed inset-0 z-[70] flex max-w-none flex-col bg-background px-3 pb-[env(safe-area-inset-bottom)] pt-[max(0.75rem,env(safe-area-inset-top))]",
            )}
            onSubmit={(e) => {
                e.preventDefault();
                inputRef.current?.blur();
                if (aiBox) onAsk?.(query);
                else onSearch(query);
            }}
        >
            <div
                data-pill
                className={cn(
                    "group flex items-center transition-[border-color,box-shadow,background-color] duration-150",
                    full
                        ? "h-12 shrink-0 rounded-2xl bg-muted pl-1 pr-1 ring-2 ring-brand/50 dark:bg-white/[0.07]"
                        : home
                          ? by(
                                "rounded-2xl border border-transparent bg-card pl-5 pr-2 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)] ring-1 ring-foreground/[0.07] focus-within:ring-2 focus-within:ring-brand/60 dark:bg-white/[0.06] dark:shadow-none",
                                "rounded-full bg-[color-mix(in_oklab,var(--foreground)_5%,var(--background))] pl-6 pr-2 ring-inset ring-brand/45 hover:bg-[color-mix(in_oklab,var(--foreground)_7%,var(--background))] focus-within:ring-2 dark:bg-[color-mix(in_oklab,var(--foreground)_9%,var(--background))] dark:hover:bg-[color-mix(in_oklab,var(--foreground)_11%,var(--background))]",
                            )
                          : by(
                                "rounded-full bg-card pl-4 pr-1.5 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_10px_28px_-14px_rgb(0_0_0/0.22)] ring-1 ring-foreground/[0.08] focus-within:ring-2 focus-within:ring-brand/50 dark:bg-white/[0.06] dark:shadow-none dark:ring-white/[0.08]",
                                "rounded-full bg-foreground/[0.05] pl-5 pr-1.5 ring-inset ring-brand/45 hover:bg-foreground/[0.07] focus-within:ring-2 dark:bg-white/[0.07] dark:hover:bg-white/[0.09]",
                            ),
                    aiBox && "ai-ring relative bg-card ring-0 focus-within:ring-0 dark:bg-card",
                )}
            >
                {aiBox && <AiSaber still={settings.motion === "reduced"} />}
                {full ? (
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={T("Kapat")}
                        className="size-10 shrink-0 rounded-xl text-muted-foreground"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                            setFocused(false);
                            setSugOpen(false);
                            inputRef.current?.blur();
                        }}
                    >
                        <ArrowLeft className="size-5" />
                    </Button>
                ) : (
                    <Search
                        className={cn(
                            "shrink-0 text-muted-foreground",
                            home ? by("size-[18px]", "size-[18px]") : "size-4",
                        )}
                    />
                )}
                <input
                    ref={inputRef}
                    enterKeyHint="search"
                    value={query}
                    onChange={(e) => {
                        lastTyped.current = e.target.value;
                        setSugSel(-1);
                        setQuery(e.target.value);
                        setSugOpen(true);
                    }}
                    // Focus alone (page load, coming back to the window) does not open the list: a click, typing or ↓ does.
                    // Phones never focus by themselves, and the box moves up on focus, so the tap ends with no click on it.
                    onFocus={() => {
                        syncTyped();
                        setFocused(true);
                        onFocusBox?.();
                        if (narrow) setSugOpen(true);
                    }}
                    onClick={openSugs}
                    onBlur={() =>
                        setTimeout(() => {
                            setSugOpen(false);
                            setFocused(false);
                        }, 120)
                    }
                    onKeyDown={(e) => {
                        if (sugOpen && bangSugs.length) {
                            if (e.key === "ArrowDown") {
                                e.preventDefault();
                                setBangSel((i) => Math.min(i + 1, bangSugs.length - 1));
                                return;
                            }
                            if (e.key === "ArrowUp") {
                                e.preventDefault();
                                setBangSel((i) => Math.max(i - 1, 0));
                                return;
                            }
                            if (
                                e.key === "Tab" ||
                                (e.key === "Enter" && bangTok![1] !== bangSugs[bangSel]?.bang)
                            ) {
                                e.preventDefault();
                                applyBang(bangSugs[bangSel]);
                                return;
                            }
                        }
                        if (!sugOpen && e.key === "ArrowDown") {
                            e.preventDefault();
                            openSugs();
                            return;
                        }
                        if (!sugOpen || !items.length) return;
                        if (e.key === "ArrowDown") {
                            e.preventDefault();
                            const i = Math.min(sugSel + 1, items.length - 1);
                            setSugSel(i);
                            setQuery(items[i]);
                            showRow(i);
                        } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            const i = Math.max(sugSel - 1, -1);
                            setSugSel(i);
                            setQuery(i < 0 ? lastTyped.current : items[i]);
                            showRow(i);
                        } else if (e.key === "Escape") {
                            setSugOpen(false);
                        }
                    }}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={popOpen}
                    aria-controls="sugs"
                    // The highlighted option, so screen readers announce it while focus stays in the box.
                    aria-activedescendant={
                        !sugOpen
                            ? undefined
                            : bangSugs.length
                              ? `sug-b${bangSel}`
                              : sugSel >= 0
                                ? `sug-${sugSel}`
                                : undefined
                    }
                    placeholder={aiBox ? T("Bir şey sor…") : T("Web'de anonim ara…")}
                    aria-label={T("Arama")}
                    spellCheck={false}
                    autoComplete="off"
                    className={cn(
                        "min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-muted-foreground",
                        full
                            ? "h-12 px-1 text-[16px]"
                            : home
                              ? by("h-14 px-3 text-[17px]", "h-14 px-3 text-[17px]")
                              : by("h-11 px-2.5 text-[15px] sm:h-12", "h-11 px-2.5 text-[15px] sm:h-12"),
                    )}
                />
                {query && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="rounded-full text-muted-foreground"
                        aria-label={T("Temizle")}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                            lastTyped.current = "";
                            setSugSel(-1);
                            setQuery("");
                            setSugOpen(true);
                            inputRef.current?.focus();
                        }}
                    >
                        <X />
                    </Button>
                )}
                {home && (
                    <button
                        type="button"
                        data-pill
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                            setAskAi(!askAi);
                            inputRef.current?.focus();
                        }}
                        aria-pressed={askAi}
                        aria-label={T("AI Modu")}
                        className={cn(
                            "ml-1 flex h-10 shrink-0 items-center gap-2 px-2.5 text-[14px] font-medium text-foreground/85 transition-colors hover:bg-foreground/[0.06] hover:text-foreground sm:px-3 dark:hover:bg-white/[0.08]",
                            by("rounded-xl", "rounded-(--ctl-in)"),
                            askAi && "bg-foreground/[0.07] text-foreground dark:bg-white/[0.1]",
                        )}
                    >
                        <Sparkles className="size-4 text-brand" strokeWidth={1.9} />
                        <span className="hidden sm:inline">{T("AI Modu")}</span>
                    </button>
                )}
                {home ? (
                    <Button
                        data-pill
                        type="submit"
                        aria-label={aiBox ? T("Gönder") : T("Ara")}
                        className={cn(
                            "ml-1 size-10 bg-primary p-0 text-primary-foreground hover:bg-primary/85",
                            by("rounded-xl", "rounded-(--ctl-in)"),
                        )}
                    >
                        {aiBox ? <ArrowUp className="size-5" /> : <Search className="size-[18px]" />}
                    </Button>
                ) : (
                    <Button
                        data-pill
                        type="submit"
                        size="icon"
                        aria-label={T("Ara")}
                        className={cn(
                            "rounded-(--ctl-in) bg-primary text-primary-foreground hover:bg-primary/85",
                            by("size-9", "size-9"),
                        )}
                    >
                        <Search className="size-4" />
                    </Button>
                )}
            </div>
            <AnimatePresence>
                {popOpen && (
                    <motion.div
                        key="sugs"
                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.12 } }}
                        transition={{ duration: 0.2, ease: EASE }}
                        style={{ transformOrigin: "top center" }}
                        data-pill-pop
                        className={cn(
                            full
                                ? "relative -mx-1 mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-4"
                                : home
                                  ? "max-h-[max(15rem,calc(46svh-1rem))]"
                                  : "max-h-[calc(100svh-6rem)]",
                            !full &&
                                "absolute inset-x-0 top-full z-30 mt-2 overflow-y-auto overscroll-contain [scrollbar-width:none] p-1.5 text-popover-foreground",
                            !full &&
                                by(
                                    "rounded-2xl bg-popover shadow-[0_2px_6px_rgb(0_0_0/0.06),0_24px_48px_-12px_rgb(0_0_0/0.28)] dark:shadow-[0_24px_48px_-12px_rgb(0_0_0/0.7)]",
                                    KIT_POP,
                                ),
                        )}
                    >
                        {idle ? (
                            <SearchIdle
                                recent={recent}
                                trends={hot}
                                rows={hotMax}
                                sel={sugSel}
                                setSel={setSugSel}
                                onPick={pick}
                                onFill={(q) => {
                                    lastTyped.current = q;
                                    setSugSel(-1);
                                    setQuery(q);
                                    inputRef.current?.focus();
                                }}
                                onRemove={(q) => {
                                    removeHistory(q);
                                    setHist(loadHistory());
                                    setSugSel(-1);
                                    setQuery(lastTyped.current);
                                }}
                                onClear={() => {
                                    clearHistory();
                                    setHist([]);
                                    setSugSel(-1);
                                    setQuery(lastTyped.current);
                                }}
                            />
                        ) : (
                            <div className={cn("flex gap-1.5", full && "flex-col gap-3")}>
                                <ul
                                    id="sugs"
                                    role="listbox"
                                    aria-label={T("Öneriler")}
                                    className="min-w-0 flex-1"
                                >
                                    {bangSugs.map((b, i) => (
                                        <li
                                            key={"!" + b.bang}
                                            id={`sug-b${i}`}
                                            role="option"
                                            aria-selected={i === bangSel}
                                            onMouseEnter={() => setBangSel(i)}
                                            onMouseDown={(e) => {
                                                e.preventDefault();
                                                applyBang(b);
                                            }}
                                            data-pill
                                            className={cn(
                                                "flex cursor-pointer items-center gap-3 rounded-2xl py-2 pl-2.5 pr-3 text-[15px] transition-colors pointer-coarse:py-2.5 pointer-coarse:pl-2.5",
                                                i === bangSel
                                                    ? "bg-accent dark:bg-white/[0.09]"
                                                    : "hover:bg-accent/60",
                                            )}
                                        >
                                            <span className="grid h-7 min-w-11 shrink-0 place-items-center rounded-lg bg-muted/70 px-1.5 font-mono text-[12.5px] text-brand-text dark:bg-white/[0.06]">
                                                !{b.bang}
                                            </span>
                                            <span className="min-w-0 flex-1 truncate">{T(b.label)}</span>
                                            <span className="flex shrink-0 items-center gap-1 text-[12px] text-muted-foreground">
                                                {b.kind === "external" ? (
                                                    <>
                                                        {T("Siteye yönlendirir")}{" "}
                                                        <ArrowUpRight className="size-3.5" />
                                                    </>
                                                ) : b.kind === "category" ? (
                                                    T("Sekme")
                                                ) : (
                                                    T("Encriva üzerinden")
                                                )}
                                            </span>
                                        </li>
                                    ))}
                                    {bangSugs.length > 0 && items.length > 0 && (
                                        <li
                                            role="presentation"
                                            aria-hidden
                                            className="mx-3 my-1 h-px bg-border"
                                        />
                                    )}
                                    {domainOf(query) && (
                                        <li
                                            role="option"
                                            aria-selected={false}
                                            onMouseDown={(e) => {
                                                e.preventDefault();
                                                window.location.assign("https://" + domainOf(query));
                                            }}
                                            data-pill
                                            className="flex cursor-pointer items-center gap-3 rounded-2xl py-2 pl-2.5 pr-3 text-[15px] hover:bg-accent/70 pointer-coarse:py-2.5 pointer-coarse:pl-2.5"
                                        >
                                            <SugIcon
                                                host={domainOf(query)!}
                                                className={cn(sugPics && "mx-1")}
                                            />
                                            <span className="truncate">{domainOf(query)}</span>
                                            <span className="ml-auto flex shrink-0 items-center gap-1 text-[12px] text-muted-foreground">
                                                {T("Siteye git")} <ArrowUpRight className="size-3.5" />
                                            </span>
                                        </li>
                                    )}
                                    {items.map((s, i) => {
                                        if (
                                            domainOf(query) &&
                                            s.trim().toLowerCase() === query.trim().toLowerCase()
                                        )
                                            return null; // already the "Siteye git" row
                                        const old = i < mine.length,
                                            info = old ? undefined : sugInfo.get(s),
                                            host = domainOf(s),
                                            typed = lastTyped.current.trim(),
                                            pre = s
                                                .toLocaleLowerCase(settings.lang)
                                                .startsWith(typed.toLocaleLowerCase(settings.lang))
                                                ? typed.length
                                                : 0;
                                        return (
                                            <li
                                                key={s}
                                                id={`sug-${i}`}
                                                role="option"
                                                aria-selected={i === sugSel}
                                                onMouseEnter={() => setSugSel(i)}
                                                onMouseDown={(e) => {
                                                    e.preventDefault();
                                                    pick(s);
                                                }}
                                                data-pill
                                                className={cn(
                                                    "group/s flex cursor-pointer items-center gap-3 rounded-2xl py-2 pl-2.5 pr-3 text-[15px] transition-colors pointer-coarse:py-2.5 pointer-coarse:pl-2.5",
                                                    i === sugSel
                                                        ? "bg-accent dark:bg-white/[0.09]"
                                                        : "hover:bg-accent/60",
                                                )}
                                            >
                                                {host ? (
                                                    <SugIcon host={host} className={cn(sugPics && "mx-1")} />
                                                ) : info?.img ? (
                                                    <Thumb
                                                        key={info.img}
                                                        src={info.img}
                                                        logo={info.logo}
                                                        className="size-9 rounded-lg"
                                                    />
                                                ) : (
                                                    <span
                                                        className={cn(
                                                            "grid size-7 shrink-0 place-items-center rounded-lg bg-muted/70 dark:bg-white/[0.06]",
                                                            sugPics && "mx-1",
                                                        )}
                                                    >
                                                        {old ? (
                                                            <History className="size-3.5 text-muted-foreground" />
                                                        ) : (
                                                            <Search className="size-3.5 text-muted-foreground" />
                                                        )}
                                                    </span>
                                                )}
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate">
                                                        {pre ? (
                                                            <>
                                                                <span className="text-muted-foreground">
                                                                    {s.slice(0, pre)}
                                                                </span>
                                                                <span className="font-medium">
                                                                    {s.slice(pre)}
                                                                </span>
                                                            </>
                                                        ) : (
                                                            s
                                                        )}
                                                    </span>
                                                    {info?.desc && (
                                                        <span className="block truncate text-[12.5px] leading-4 text-muted-foreground first-letter:uppercase">
                                                            {info.desc}
                                                        </span>
                                                    )}
                                                </span>
                                                <button
                                                    type="button"
                                                    tabIndex={-1}
                                                    aria-label={T("“{q}” kutuya al", { q: s })}
                                                    title={T("Kutuya al")}
                                                    onMouseDown={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        lastTyped.current = s + " ";
                                                        setQuery(s + " ");
                                                        inputRef.current?.focus();
                                                    }}
                                                    className={cn(
                                                        "grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition-opacity hover:bg-background hover:text-foreground",
                                                        i === sugSel
                                                            ? "opacity-100"
                                                            : "opacity-0 group-hover/s:opacity-100 pointer-coarse:opacity-100",
                                                    )}
                                                >
                                                    <ArrowUpLeft className="size-4" />
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                                {card && (
                                    <a
                                        href={viaSpy(card.url, uiLang())}
                                        target={settings.newTab ? "_blank" : undefined}
                                        rel="noopener noreferrer"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => setSugOpen(false)}
                                        data-pill-pop
                                        className={cn(
                                            "w-[248px] shrink-0 flex-col gap-2 rounded-xl bg-muted/50 p-3.5 transition-colors hover:bg-muted dark:bg-white/[0.04] dark:hover:bg-white/[0.07]",
                                            full ? "flex w-full" : "hidden sm:flex",
                                        )}
                                    >
                                        {card.thumb && (
                                            <img
                                                src={card.thumb}
                                                alt=""
                                                className={cn(
                                                    "w-full rounded-xl bg-muted",
                                                    card.h > card.w
                                                        ? "h-36 object-contain"
                                                        : "h-32 object-cover",
                                                    full && "h-40",
                                                )}
                                            />
                                        )}
                                        <div>
                                            <p className="text-[15px] font-semibold leading-tight">
                                                {card.title}
                                            </p>
                                            {card.desc && (
                                                <p className="mt-0.5 text-[12px] text-muted-foreground first-letter:uppercase">
                                                    {card.desc}
                                                </p>
                                            )}
                                        </div>
                                        <p className="line-clamp-5 text-[12.5px] leading-snug text-muted-foreground">
                                            {card.extract}
                                        </p>
                                        <span className="mt-auto flex items-center gap-1 text-[11px] text-muted-foreground">
                                            <img
                                                src={favicon("wikipedia.org")}
                                                alt=""
                                                className="size-3.5 rounded-full bg-white object-cover p-[0.5px]"
                                            />
                                            Wikipedia
                                        </span>
                                    </a>
                                )}
                            </div>
                        )}
                        <div className="hidden items-center gap-4 px-3 pb-1 pt-2.5 text-[11px] text-muted-foreground sm:flex">
                            <span>
                                <Kbd>↑</Kbd>
                                <Kbd>↓</Kbd> {T("gezin")}
                            </span>
                            <span>
                                <Kbd>↵</Kbd> {T("ara")}
                            </span>
                            <span>
                                <Kbd>esc</Kbd> {T("kapat")}
                            </span>
                            <span className="ml-auto">{T("Öneriler sunucumuz üzerinden gelir")}</span>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </form>
    );
}

export function domainOf(q: string) {
    const m = q
        .trim()
        .toLowerCase()
        .match(/^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24})(?:\/\S*)?$/);
    return m ? m[1] : null;
}

export function SugIcon({ host, className }: { host: string; className?: string }) {
    const [ok, setOk] = useState(false);
    return (
        <span className={cn(ICON, "size-7", ok ? ICON_ON : "bg-muted/70 dark:bg-white/[0.06]", className)}>
            <img
                src={favicon(host)}
                alt=""
                className={cn(ICON_IMG, !ok && "absolute opacity-0")}
                onLoad={() => setOk(true)}
                onError={(e) => {
                    e.currentTarget.remove();
                }}
            />
            {!ok && <Globe className="size-3.5 text-muted-foreground" />}
        </span>
    );
}

export function Kbd({ children }: { children: React.ReactNode }) {
    return (
        <kbd className="mr-0.5 inline-grid h-[18px] min-w-[18px] place-items-center rounded-md bg-muted px-1 font-mono text-[10px] dark:bg-white/[0.08]">
            {children}
        </kbd>
    );
}
