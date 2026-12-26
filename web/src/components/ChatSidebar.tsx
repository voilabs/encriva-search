// Past conversations of the AI mode: a column beside the chat on wide screens, a drawer on the others.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { PanelLeft, SquarePen, Trash2, Undo2, X } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Wordmark } from "@/components/Logo";
import type { Chat } from "@/lib/chats";
import { T, TX } from "@/lib/i18n";
import { useFocusTrap } from "@/lib/useFocusTrap";
import { cn } from "@/lib/utils";

interface Props {
    chats: Chat[];
    current: number;
    on: boolean; // on: the history is kept
    onEnable?: () => void; // absent when the operator decides
    onOpen: (c: Chat) => void;
    onNew: () => void;
    onRemove: (c: Chat) => void;
    onRestore: (c: Chat) => void;
}
const round =
    "grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground pointer-coarse:size-11 dark:hover:bg-white/[0.09]";

function groups(chats: Chat[]) {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    const t = day.getTime(),
        D = 864e5;
    const of = (c: Chat) => (c.at >= t ? 0 : c.at >= t - D ? 1 : c.at >= t - 7 * D ? 2 : 3);
    return [TX("Bugün"), TX("Dün"), TX("Son 7 gün"), TX("Daha eski")]
        .map((label, i) => ({ label, items: chats.filter((c) => of(c) === i) }))
        .filter((g) => g.items.length);
}

function List({ chats, current, on, onEnable, onOpen, onNew, onRemove, onRestore }: Props) {
    const [gone, setGone] = useState<Chat | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);
    const remove = (c: Chat) => {
        onRemove(c);
        setGone(c);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setGone(null), 6000);
    };
    return (
        <>
            <div className="px-3 pb-2">
                <button
                    type="button"
                    onClick={onNew}
                    className="flex h-11 w-full items-center gap-3 rounded-full bg-foreground/[0.06] px-4 text-[14px] font-medium transition-colors hover:bg-foreground/[0.1] dark:bg-white/[0.07] dark:hover:bg-white/[0.12]"
                >
                    <SquarePen className="size-4" />
                    {T("Yeni sohbet")}
                </button>
            </div>
            <ScrollArea
                render={<nav aria-label={T("Sohbetler")} />}
                className="flex-1"
                viewportClassName="px-3 pb-3"
            >
                {!on ? (
                    <div className="px-3 py-4 text-[13.5px] leading-relaxed text-muted-foreground">
                        <p>{T("Sohbet geçmişi kapalı. Bu sohbet sayfadan çıkınca silinir.")}</p>
                        {onEnable && (
                            <button
                                type="button"
                                onClick={onEnable}
                                className="mt-2 h-9 text-link hover:underline"
                            >
                                {T("Geçmişi aç")}
                            </button>
                        )}
                    </div>
                ) : !chats.length ? (
                    <p className="px-3 py-4 text-[13.5px] leading-relaxed text-muted-foreground">
                        {T("Sohbetlerin burada listelenir")}
                    </p>
                ) : (
                    groups(chats).map((g) => (
                        <section key={g.label} aria-label={T(g.label)}>
                            <h2 className="px-3 pb-1 pt-4 text-[12.5px] text-muted-foreground">
                                {T(g.label)}
                            </h2>
                            <ul>
                                {g.items.map((c) => (
                                    <li
                                        key={c.id}
                                        className={cn(
                                            "group/c relative flex items-center rounded-full transition-colors",
                                            c.id === current
                                                ? "bg-foreground/[0.08] dark:bg-white/[0.1]"
                                                : "hover:bg-foreground/[0.04] dark:hover:bg-white/[0.05]",
                                        )}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => onOpen(c)}
                                            aria-current={c.id === current ? "page" : undefined}
                                            title={c.turns[0].q.slice(0, 200)}
                                            className="h-10 min-w-0 flex-1 truncate rounded-full pl-3 pr-1 text-left text-[14px] pointer-coarse:h-11"
                                        >
                                            {c.turns[0].q}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => remove(c)}
                                            aria-label={T("“{q}” sohbetini sil", {
                                                q: c.turns[0].q.slice(0, 60),
                                            })}
                                            className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground opacity-0 transition-[color,opacity] hover:text-red-500 focus-visible:opacity-100 group-hover/c:opacity-100 pointer-coarse:opacity-100"
                                        >
                                            <Trash2 className="size-3.5" />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))
                )}
            </ScrollArea>
            <div
                role="status"
                className="flex min-h-12 shrink-0 items-center px-6 pb-[env(safe-area-inset-bottom)] text-xs text-muted-foreground"
            >
                {gone ? (
                    <>
                        <span className="min-w-0 flex-1 truncate">{T("Sohbet silindi")}</span>
                        <button
                            type="button"
                            onClick={() => {
                                clearTimeout(timer.current);
                                onRestore(gone);
                                setGone(null);
                            }}
                            className="flex h-9 items-center gap-1.5 text-[13px] text-link hover:underline"
                        >
                            <Undo2 className="size-3.5" />
                            {T("Geri al")}
                        </button>
                    </>
                ) : (
                    on && T("Sadece bu tarayıcıda saklanır")
                )}
            </div>
        </>
    );
}

export default function ChatSidebar({
    open,
    drawer,
    onHide,
    onClose,
    ...p
}: Props & { open: boolean; drawer: boolean; onHide: () => void; onClose: () => void }) {
    const box = useRef<HTMLDivElement>(null);
    useFocusTrap(drawer, box);
    useEffect(() => {
        if (!drawer) return;
        const wide = matchMedia("(min-width: 1024px)"),
            fit = () => {
                if (wide.matches) onClose();
            };
        const key = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        const was = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        document.addEventListener("keydown", key);
        wide.addEventListener("change", fit);
        return () => {
            document.body.style.overflow = was;
            document.removeEventListener("keydown", key);
            wide.removeEventListener("change", fit);
        };
    }, [drawer]);
    const close = {
        onOpen: (c: Chat) => {
            onClose();
            p.onOpen(c);
        },
        onNew: () => {
            onClose();
            p.onNew();
        },
    };
    return (
        <>
            {/* The column's width moves, its content keeps its own width, so no text wraps on the way. */}
            <AnimatePresence initial={false}>
                {open && (
                    <motion.aside
                        key="bar"
                        initial={{ width: 0 }}
                        animate={{ width: 272 }}
                        exit={{ width: 0 }}
                        transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
                        className="sticky top-0 hidden h-svh shrink-0 overflow-hidden bg-foreground/[0.02] lg:block dark:bg-white/[0.02]"
                    >
                        <div className="flex h-full w-[272px] flex-col border-r border-foreground/[0.06] dark:border-white/[0.06]">
                            <div className="flex h-14 shrink-0 items-center justify-between pl-6 pr-3">
                                <a
                                    href="/"
                                    aria-label={T("Ana sayfa")}
                                    className="flex items-center text-[22px] leading-none"
                                >
                                    <Wordmark />
                                </a>
                                <button
                                    type="button"
                                    onClick={onHide}
                                    aria-expanded
                                    aria-label={T("Kenar çubuğunu gizle")}
                                    title={T("Kenar çubuğunu gizle")}
                                    className={round}
                                >
                                    <PanelLeft className="size-[18px]" />
                                </button>
                            </div>
                            <List {...p} />
                        </div>
                    </motion.aside>
                )}
            </AnimatePresence>
            <AnimatePresence>
                {drawer && (
                    <div className="fixed inset-0 z-50 lg:hidden">
                        <motion.div
                            className="absolute inset-0 bg-black/50"
                            onClick={onClose}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.18 }}
                        />
                        <motion.div
                            ref={box}
                            role="dialog"
                            aria-modal="true"
                            aria-label={T("Sohbetler")}
                            initial={{ x: "-100%" }}
                            animate={{ x: 0 }}
                            exit={{ x: "-100%" }}
                            transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
                            className="absolute inset-y-0 left-0 flex w-[min(20rem,86vw)] flex-col bg-popover pt-[env(safe-area-inset-top)] text-popover-foreground"
                        >
                            <div className="flex h-14 shrink-0 items-center justify-between pl-6 pr-3">
                                <span className="text-[17px] font-medium">{T("Sohbetler")}</span>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label={T("Kapat")}
                                    className={round}
                                >
                                    <X className="size-[18px]" />
                                </button>
                            </div>
                            <List {...p} {...close} />
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </>
    );
}
