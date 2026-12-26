import { ScrollArea } from "@/components/ui/scroll-area";
import { FIELD } from "@/lib/surface";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { T } from "@/lib/i18n";
import { useFocusTrap } from "@/lib/useFocusTrap";

const EASE = [0.23, 1, 0.32, 1] as const;
type F = { all: string; exact: string; any: string; none: string; site: string; type: string };
const EMPTY: F = { all: "", exact: "", any: "", none: "", site: "", type: "" };
const TYPES = ["", "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "epub"];

/** Splits an existing query back into the form's fields, so the dialog starts from the current search. */
function parse(q: string): F {
    const f = { ...EMPTY };
    let rest = q;
    rest = rest.replace(/"([^"]+)"/, (_, x) => {
        f.exact = x;
        return "";
    });
    rest = rest.replace(/\bsite:(\S+)/i, (_, x) => {
        f.site = x;
        return "";
    });
    rest = rest.replace(/\bfiletype:(\S+)/i, (_, x) => {
        f.type = x.toLowerCase();
        return "";
    });
    const none: string[] = [];
    rest = rest.replace(/(^|\s)-(\S+)/g, (_, s, x) => {
        none.push(x);
        return s;
    });
    f.none = none.join(" ");
    const ors = rest.match(/\S+(?:\s+OR\s+\S+)+/);
    if (ors) {
        f.any = ors[0].split(/\s+OR\s+/).join(" ");
        rest = rest.replace(ors[0], "");
    }
    f.all = rest.replace(/\s+/g, " ").trim();
    return f;
}
function build(f: F) {
    return [
        f.all.trim(),
        f.exact.trim() && `"${f.exact.trim()}"`,
        f.any.trim() && f.any.trim().split(/\s+/).join(" OR "),
        ...f.none
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .map((w) => "-" + w.replace(/^-/, "")),
        f.site.trim() &&
            `site:${f.site
                .trim()
                .replace(/^https?:\/\//, "")
                .replace(/\/.*$/, "")}`,
        f.type && `filetype:${f.type}`,
    ]
        .filter(Boolean)
        .join(" ");
}

export default function AdvancedSearch({
    open,
    onClose,
    initial,
    onSearch,
}: {
    open: boolean;
    onClose: () => void;
    initial: string;
    onSearch: (q: string) => void;
}) {
    const [f, setF] = useState<F>(EMPTY);
    const first = useRef<HTMLInputElement>(null);
    const box = useRef<HTMLFormElement>(null);
    useFocusTrap(open, box); // modal: Tab stays inside, focus returns to the opener on close
    useEffect(() => {
        if (!open) return;
        setF(parse(initial));
        setTimeout(() => first.current?.focus(), 60);
        const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", k);
        return () => window.removeEventListener("keydown", k);
    }, [open]);
    const q = build(f);
    const rows: [keyof F, string, string][] = [
        ["all", T("Tüm bu kelimeler"), T("kırmızı elma")],
        ["exact", T("Tam olarak bu ifade"), T("tırnak içine almadan yaz")],
        ["any", T("Bu kelimelerden herhangi biri"), T("kedi köpek")],
        ["none", T("Bu kelimeler olmasın"), T("reklam satılık")],
        ["site", T("Sadece bu sitede"), "wikipedia.org"],
    ];
    if (typeof document === "undefined") return null;
    return createPortal(
        <AnimatePresence>
            {open && (
                <motion.div
                    className="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4 backdrop-blur-sm"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onPointerDown={(e) => e.target === e.currentTarget && onClose()}
                >
                    <motion.form
                        ref={box}
                        role="dialog"
                        aria-modal
                        aria-labelledby="adv-title"
                        data-menu
                        initial={{ opacity: 0, y: 12, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6 }}
                        transition={{ duration: 0.2, ease: EASE }}
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (q) {
                                onSearch(q);
                                onClose();
                            }
                        }}
                        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-[560px] flex-col overflow-hidden rounded-3xl border border-foreground/[0.08] bg-popover text-popover-foreground shadow-2xl shadow-black/30"
                    >
                        <ScrollArea viewportClassName="p-5 sm:p-6" barClassName="my-5">
                            <div className="mb-5 flex items-center justify-between">
                                <h2 id="adv-title" className="text-lg font-semibold">
                                    {T("Gelişmiş arama")}
                                </h2>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label={T("Kapat")}
                                    className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                    <X className="size-4" />
                                </button>
                            </div>
                            <div className="grid gap-3">
                                {rows.map(([k, label, ph], i) => (
                                    <label
                                        key={k}
                                        className="grid items-center gap-1.5 sm:grid-cols-[200px_1fr] sm:gap-4"
                                    >
                                        <span className="text-[13.5px] text-muted-foreground">{label}</span>
                                        <input
                                            ref={i === 0 ? first : undefined}
                                            value={f[k]}
                                            placeholder={ph}
                                            onChange={(e) => setF({ ...f, [k]: e.target.value })}
                                            className={FIELD}
                                        />
                                    </label>
                                ))}
                                <label className="grid items-center gap-1.5 sm:grid-cols-[200px_1fr] sm:gap-4">
                                    <span className="text-[13.5px] text-muted-foreground">
                                        {T("Dosya türü")}
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {TYPES.map((t) => (
                                            <button
                                                key={t || "any"}
                                                type="button"
                                                onClick={() => setF({ ...f, type: t })}
                                                data-pill
                                                className={`h-8 rounded-lg px-3 text-[13px] transition-colors ${f.type === t ? "bg-brand text-brand-ink" : "bg-muted text-muted-foreground hover:text-foreground dark:bg-white/[0.06]"}`}
                                            >
                                                {t ? t.toUpperCase() : T("Hepsi")}
                                            </button>
                                        ))}
                                    </div>
                                </label>
                            </div>
                            <div className="mt-6 rounded-xl bg-muted/60 px-3.5 py-2.5 font-mono text-[12.5px] text-muted-foreground dark:bg-white/[0.04]">
                                {q || T("Sorgu burada oluşacak")}
                            </div>
                            <div className="mt-5 flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setF(EMPTY)}
                                    className="h-10 rounded-xl px-4 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                    {T("Temizle")}
                                </button>
                                <button
                                    type="submit"
                                    disabled={!q}
                                    className="h-10 rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-40"
                                >
                                    {T("Ara")}
                                </button>
                            </div>
                        </ScrollArea>
                    </motion.form>
                </motion.div>
            )}
        </AnimatePresence>,
        document.body,
    );
}
