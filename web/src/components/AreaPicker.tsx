// "Nerede arayalım?": where a search for a kind of place ("tekel") looks when the browser does not tell the
// reader's position. Their position, or a city, district or neighbourhood found as they type. A dialog beside the
// floating panel; over the map's bottom sheet a drawer, since that sheet keeps the focus from a plain dialog.
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Loader2, LocateFixed, MapPin, Search, X } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useFocusTrap } from "@/lib/useFocusTrap";
import { myPlace } from "@/lib/directions";
import { findAreas, type Area, type AreaHit } from "@/lib/nearby";
import { T } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const ROW =
    "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors";
const TILE = "grid size-9 shrink-0 place-items-center rounded-full";

export default function AreaPicker({
    open,
    onClose,
    onPick,
    lang,
    tor,
    sheet,
}: {
    open: boolean;
    onClose: () => void;
    onPick: (a: Area) => void;
    lang: string;
    tor: boolean;
    sheet: boolean;
}) {
    const [text, setText] = useState("");
    const [hits, setHits] = useState<AreaHit[]>([]);
    const [sel, setSel] = useState(0);
    const [busy, setBusy] = useState(false);
    const [locating, setLocating] = useState(false);
    const [err, setErr] = useState("");
    const [empty, setEmpty] = useState(false);
    const box = useRef<HTMLDivElement>(null),
        field = useRef<HTMLInputElement>(null),
        id = useId();
    const alive = useRef(open);
    alive.current = open;
    useFocusTrap(open && !sheet, box);
    useEffect(() => {
        if (!open) return;
        setText("");
        setHits([]);
        setErr("");
        setEmpty(false);
        setLocating(false);
        const t = setTimeout(() => field.current?.focus(), sheet ? 350 : 60);
        const k = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                e.stopPropagation();
                onClose();
            }
        };
        window.addEventListener("keydown", k, true);
        return () => {
            clearTimeout(t);
            window.removeEventListener("keydown", k, true);
        };
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const typed = text.trim();
    useEffect(() => {
        setEmpty(false);
        setErr("");
        if (!open || typed.length < 2) {
            setHits([]);
            setBusy(false);
            return;
        }
        const ac = new AbortController();
        setBusy(true);
        const t = setTimeout(() => {
            findAreas(typed, lang, tor, ac.signal).then(
                (xs) => {
                    if (ac.signal.aborted) return;
                    setHits(xs);
                    setSel(0);
                    setEmpty(!xs.length);
                    setBusy(false);
                },
                () => {
                    if (ac.signal.aborted) return;
                    setHits([]);
                    setErr(T("Sunucuya ulaşılamadı."));
                    setBusy(false);
                },
            );
        }, 300);
        return () => {
            clearTimeout(t);
            ac.abort();
        };
    }, [typed, open]); // eslint-disable-line react-hooks/exhaustive-deps

    const mine = () => {
        setErr("");
        setLocating(true);
        myPlace()
            .then(
                () => {
                    if (alive.current) onPick({ mine: true });
                },
                () => setErr(T("Konum alınamadı. Tarayıcının konum iznini kontrol et.")),
            )
            .finally(() => setLocating(false));
    };
    const pick = (a?: AreaHit) => {
        if (a) onPick({ name: a.name, at: a.at });
    };
    if (typeof document === "undefined") return null;
    const body = (
        <>
            <div className="flex items-start justify-between gap-3">
                <h2 id={id + "-t"} className="text-[20px] font-medium leading-snug">
                    {T("Nerede arayalım?")}
                </h2>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={T("Kapat")}
                    className="-mr-1.5 -mt-1 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                    <X className="size-[18px]" />
                </button>
            </div>
            <p id={id + "-d"} className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                {T("Bir il, ilçe ya da mahalle seç. Yerler yakından uzağa sıralanır.")}
            </p>
            <div className="relative mt-4">
                <Search
                    aria-hidden
                    className="pointer-events-none absolute left-3.5 top-3.5 size-4 text-muted-foreground"
                />
                <input
                    ref={field}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={T("İl, ilçe ya da mahalle")}
                    aria-label={T("İl, ilçe ya da mahalle")}
                    role="combobox"
                    aria-expanded={hits.length > 0}
                    aria-controls={id + "-l"}
                    aria-autocomplete="list"
                    aria-activedescendant={hits[sel] ? `${id}-${sel}` : undefined}
                    autoComplete="off"
                    spellCheck={false}
                    enterKeyHint="search"
                    onKeyDown={(e) => {
                        if (e.key === "ArrowDown") {
                            e.preventDefault();
                            setSel((i) => Math.max(0, Math.min(hits.length - 1, i + 1)));
                        } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            setSel((i) => Math.max(0, i - 1));
                        } else if (e.key === "Enter") {
                            e.preventDefault();
                            if (!busy) pick(hits[sel]);
                        }
                    }}
                    className="h-11 w-full rounded-xl bg-muted pl-10 pr-10 text-[16px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand dark:bg-white/[0.07]"
                />
                {busy && (
                    <Loader2 className="absolute right-3.5 top-3.5 size-4 animate-spin text-muted-foreground" />
                )}
            </div>
            <ScrollArea className="-mx-2 mt-2 min-h-0 flex-auto" viewportClassName="px-2">
                {!typed && (
                    <button
                        type="button"
                        onClick={mine}
                        disabled={locating}
                        className={cn(ROW, "hover:bg-accent")}
                    >
                        <span
                            aria-hidden
                            className={cn(TILE, "bg-brand/[0.13] text-brand-text dark:bg-brand/[0.2]")}
                        >
                            {locating ? (
                                <Loader2 className="size-[18px] animate-spin" />
                            ) : (
                                <LocateFixed className="size-[18px]" />
                            )}
                        </span>
                        <span className="text-[15px]">{T("Konumumu kullan")}</span>
                    </button>
                )}
                <ul id={id + "-l"} role="listbox" aria-label={T("İl, ilçe ya da mahalle")}>
                    {!!typed &&
                        hits.map((a, i) => (
                            <li
                                key={`${a.name}${a.at}`}
                                id={`${id}-${i}`}
                                role="option"
                                aria-selected={i === sel}
                                ref={i === sel ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => pick(a)}
                                className={cn(ROW, i === sel ? "bg-accent" : "hover:bg-accent")}
                            >
                                <span
                                    aria-hidden
                                    className={cn(
                                        TILE,
                                        "bg-foreground/[0.06] text-muted-foreground dark:bg-white/[0.08]",
                                    )}
                                >
                                    <MapPin className="size-[18px]" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[15px]">{a.name}</span>
                                    {a.detail && (
                                        <span className="block truncate text-[12.5px] text-muted-foreground">
                                            {a.detail}
                                        </span>
                                    )}
                                </span>
                            </li>
                        ))}
                </ul>
                {empty && (
                    <p role="status" className="px-2 py-3 text-[14px] text-muted-foreground">
                        {T("Böyle bir bölge bulunamadı")}
                    </p>
                )}
                {err && (
                    <p role="alert" className="px-2 py-3 text-[14px] text-red-500">
                        {err}
                    </p>
                )}
            </ScrollArea>
        </>
    );
    if (sheet)
        return (
            <Drawer
                open={open}
                onClose={onClose}
                label={T("Nerede arayalım?")}
                className="flex h-[78dvh] flex-col"
            >
                <div data-area-picker className="flex min-h-0 flex-1 flex-col pt-1">
                    {body}
                </div>
            </Drawer>
        );
    return createPortal(
        <AnimatePresence>
            {open && (
                <motion.div
                    className="pointer-events-auto fixed inset-0 z-[80] flex items-start justify-center bg-black/40 px-4 pb-4 pt-[max(1rem,12dvh)]"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onPointerDown={(e) => e.target === e.currentTarget && onClose()}
                >
                    <motion.div
                        ref={box}
                        role="dialog"
                        aria-modal
                        aria-labelledby={id + "-t"}
                        aria-describedby={id + "-d"}
                        data-area-picker
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 6 }}
                        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                        className="flex max-h-full w-full max-w-[440px] flex-col overflow-hidden rounded-3xl border bg-popover p-5 text-popover-foreground shadow-2xl shadow-black/30"
                    >
                        {body}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>,
        document.body,
    );
}
