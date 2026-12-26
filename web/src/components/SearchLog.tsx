// Terminal-style search log (Settings → Gizlilik: "Arama günlüğü"). Built only from the
// stream events this browser already receives; nothing extra is requested or stored.
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, Minus, Terminal, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { ENGINE_NAMES, type EngineStatus } from "@/lib/search";
import { T, TX } from "@/lib/i18n";

export type LogLine = {
    t: number;
    level: "info" | "ok" | "warn" | "err" | "dim";
    text: string;
    end?: boolean;
};

const WHY: Record<string, string> = {
    blocked: TX("motor isteği reddetti (bot koruması / CAPTCHA / 403-429)"),
    timeout: TX("süre doldu, yanıt bütçeye yetişmedi"),
    error: TX("bağlantı ya da ayrıştırma hatası"),
    empty: TX("sayfa geldi ama sonuç ayıklanamadı"),
    suspended: TX("devre kesici açık: son hatalardan sonra bir süre dinlendiriliyor"),
};

/** Turns one engine event into log lines (retry first, then the outcome). */
export function engineLines(id: string, e: EngineStatus, t: number): LogLine[] {
    const name = (ENGINE_NAMES[id] ?? id).padEnd(13);
    const out: LogLine[] = [];
    if (e.retried)
        out.push({
            t,
            level: "warn",
            text: `${name} ${e.retried.from} → ${e.retried.status}${e.retried.code ? ` (HTTP ${e.retried.code})` : ""} ${e.retried.ms}ms, ${T("{route} ile yeniden deneniyor", { route: String(e.route) })}`,
        });
    const via = e.route ? `[${e.route}]` : "";
    if (e.status === "ok")
        out.push({
            t,
            level: "ok",
            text: `${name} ${via} ok     ${String(e.count ?? 0).padStart(2)} ${T("sonuç")}  ${e.ms}ms${e.strategy !== undefined && e.strategy !== 0 && e.strategy !== -1 ? `  ${T("ayrıştırıcı")}=${e.strategy}` : ""}`,
        });
    else if (e.status)
        out.push({
            t,
            level: e.status === "empty" ? "warn" : "err",
            text: `${name} ${via} ${e.status.padEnd(6)} ${e.ms ? e.ms + "ms" : ""}${e.code ? `  HTTP ${e.code}` : ""}  — ${WHY[e.status] ? T(WHY[e.status]) : e.status}${e.error ? `: ${e.error}` : ""}`,
        });
    return out;
}

const SIZE_KEY = "encriva.log.size";
const MIN = { w: 340, h: 200 };

/** Chat-widget style log: a small tab in the corner; opens into a panel resizable from its top-left corner and edges. */
export default function SearchLog({ lines, onClear }: { lines: LogLine[]; onClear: () => void }) {
    const [open, setOpen] = useState(false);
    const [copied, setCopied] = useState(false);
    const [size, setSize] = useState(() => {
        try {
            const v = JSON.parse(localStorage.getItem(SIZE_KEY) || "null");
            if (v?.w && v?.h) return v as { w: number; h: number };
        } catch {}
        return { w: 520, h: 340 };
    });
    const [resizing, setResizing] = useState(false);
    const [seen, setSeen] = useState(0);
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (open) {
            box.current?.scrollTo({ top: box.current.scrollHeight });
            setSeen(lines.length);
        }
    }, [lines.length, open]);
    useEffect(() => {
        if (lines.length < seen) setSeen(lines.length);
    }, [lines.length, seen]);
    const t0 = lines[0]?.t ?? 0;
    const fmt = (l: LogLine) => `+${String(Math.round(l.t - t0)).padStart(5)}ms  ${l.text}`;
    const unread = open ? 0 : lines.length - seen;
    const errs = lines.slice(seen).filter((l) => l.level === "err").length;
    const last = lines[lines.length - 1];
    const busy = !!last && !last.end;

    // Drag from the top-left corner (both axes), the top edge (height) or the left edge (width).
    const drag = (e: React.PointerEvent, ax: "both" | "h" | "w") => {
        e.preventDefault();
        const sx = e.clientX,
            sy = e.clientY,
            s0 = size;
        setResizing(true);
        let cur = s0;
        const move = (ev: PointerEvent) => {
            cur = {
                w:
                    ax === "h"
                        ? s0.w
                        : Math.round(Math.max(MIN.w, Math.min(innerWidth - 24, s0.w + (sx - ev.clientX)))),
                h:
                    ax === "w"
                        ? s0.h
                        : Math.round(Math.max(MIN.h, Math.min(innerHeight - 96, s0.h + (sy - ev.clientY)))),
            };
            setSize(cur);
        };
        const up = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            setResizing(false);
            try {
                localStorage.setItem(SIZE_KEY, JSON.stringify(cur));
            } catch {}
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
    };

    return (
        <div
            className={cn(
                "fixed bottom-4 right-4 z-30 flex flex-col items-end gap-3",
                resizing && "select-none",
            )}
        >
            <AnimatePresence>
                {open && (
                    <motion.div
                        key="panel"
                        initial={{ opacity: 0, y: 12, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.15 } }}
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        style={{
                            width: size.w,
                            height: size.h,
                            transformOrigin: "bottom right",
                            maxWidth: "calc(100vw - 32px)",
                        }}
                        className="relative flex flex-col overflow-hidden rounded-2xl bg-[#0d0d0d] text-[#d7d7d7] shadow-2xl shadow-black/40"
                    >
                        {/* resize handles */}
                        <span
                            onPointerDown={(e) => drag(e, "h")}
                            className="absolute inset-x-6 top-0 z-10 h-1.5 cursor-ns-resize"
                        />
                        <span
                            onPointerDown={(e) => drag(e, "w")}
                            className="absolute inset-y-6 left-0 z-10 w-1.5 cursor-ew-resize"
                        />
                        <span
                            onPointerDown={(e) => drag(e, "both")}
                            title={T("Boyutlandır")}
                            className="group/r absolute left-0 top-0 z-20 grid size-8 cursor-nwse-resize place-items-center"
                        >
                            <svg
                                viewBox="0 0 10 10"
                                className="size-2.5 text-white/25 transition-colors group-hover/r:text-brand"
                            >
                                <path
                                    d="M1 9V1h8M1 5V1h4"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.4"
                                    strokeLinecap="round"
                                />
                            </svg>
                        </span>
                        <div className="flex h-10 shrink-0 items-center gap-2 pl-6 pr-2 text-xs">
                            <Terminal className="size-3.5 text-brand" />
                            <span className="flex-1 font-medium">
                                {T("Arama günlüğü")}{" "}
                                <span className="ml-1 font-mono text-[11px] text-white/40">
                                    {T("{n} satır", { n: lines.length })} · {size.w}×{size.h}
                                </span>
                            </span>
                            <button
                                title={T("Kopyala")}
                                aria-label={T("Günlüğü kopyala")}
                                onClick={async () => {
                                    try {
                                        await navigator.clipboard.writeText(lines.map(fmt).join("\n"));
                                        setCopied(true);
                                        setTimeout(() => setCopied(false), 1500);
                                    } catch {}
                                }}
                                className="grid size-7 place-items-center rounded-lg text-white/50 hover:bg-white/10 hover:text-white"
                            >
                                {copied ? (
                                    <Check className="size-3.5 text-brand" />
                                ) : (
                                    <Copy className="size-3.5" />
                                )}
                            </button>
                            <button
                                title={T("Temizle")}
                                aria-label={T("Günlüğü temizle")}
                                onClick={onClear}
                                className="grid size-7 place-items-center rounded-lg text-white/50 hover:bg-white/10 hover:text-white"
                            >
                                <Trash2 className="size-3.5" />
                            </button>
                            <button
                                title={T("Küçült")}
                                aria-label={T("Günlüğü küçült")}
                                onClick={() => setOpen(false)}
                                className="grid size-7 place-items-center rounded-lg text-white/50 hover:bg-white/10 hover:text-white"
                            >
                                <Minus className="size-4" />
                            </button>
                        </div>
                        <ScrollArea
                            viewportRef={box}
                            className="dark flex-1 border-t border-white/[0.06]"
                            viewportClassName="px-3 py-2 font-mono text-[11.5px] leading-[1.6]"
                        >
                            {lines.length ? (
                                lines.map((l, i) => (
                                    <div
                                        key={i}
                                        className={cn(
                                            "whitespace-pre-wrap break-all",
                                            {
                                                info: "text-sky-300",
                                                ok: "text-emerald-400",
                                                warn: "text-amber-300",
                                                err: "text-red-400",
                                                dim: "text-white/35",
                                            }[l.level],
                                        )}
                                    >
                                        <span className="text-white/30">{`+${String(Math.round(l.t - t0)).padStart(5)}ms `}</span>
                                        {l.text}
                                    </div>
                                ))
                            ) : (
                                <div className="text-white/35">
                                    {T("Bir arama yap, motorların ne yaptığı burada akar.")}
                                </div>
                            )}
                        </ScrollArea>
                    </motion.div>
                )}
            </AnimatePresence>
            <motion.button
                layout
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-label={T("Arama günlüğü")}
                whileTap={{ scale: 0.95 }}
                className="relative flex h-10 items-center gap-2 rounded-full bg-[#0d0d0d] pl-3 pr-3.5 text-xs text-[#d7d7d7] shadow-lg shadow-black/30 ring-1 ring-white/10 hover:bg-[#161616]"
            >
                <span className="relative grid place-items-center">
                    {open ? <X className="size-4" /> : <Terminal className="size-4 text-brand" />}
                    {busy && !open && (
                        <span className="absolute -right-1 -top-1 size-2 animate-ping rounded-full bg-brand" />
                    )}
                </span>
                <span className="font-medium">{T("Günlük")}</span>
                {!open && unread > 0 && (
                    <span
                        className={cn(
                            "grid h-5 min-w-5 place-items-center rounded-full px-1.5 font-mono text-[10px] text-white",
                            errs ? "bg-red-500" : "bg-brand",
                        )}
                    >
                        {unread > 99 ? "99+" : unread}
                    </span>
                )}
            </motion.button>
        </div>
    );
}
