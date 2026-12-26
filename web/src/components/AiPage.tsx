// The AI page (/ai?q=…&id=…): a conversation with the AI mode and the list of earlier ones. The address names
// the conversation, so a reload, back and forward open the same one. "Aramaya dön" opens the results page.
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, PanelLeft, SquarePen } from "lucide-react";
import {
    Apps,
    Frame,
    SettingsLink,
    goSearch,
    siteName,
    useAppSettings,
    useHeldBack,
} from "@/components/AppFrame";
import { LogoMark, Wordmark } from "@/components/Logo";
import type { Turn } from "@/components/AiMode";
import { takeBack } from "@/lib/back";
import { loadChats, removeChat, restoreChat, saveChat, type Chat } from "@/lib/chats";
import { viaFrontend } from "@/lib/frontends";
import { part } from "@/lib/part";
import { aiUrl, viaSpy } from "@/lib/search";
import { cleanUrl, isLocked } from "@/lib/settings";
import { T, uiLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const AiMode = part(() => import("@/components/AiMode")),
    ChatSidebar = part(() => import("@/components/ChatSidebar"));
const hereUrl = () => location.pathname + location.search;
const ROUND =
    "grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground pointer-coarse:size-10";

export default function AiPage() {
    const [settings, updateSettings, , settingsReady] = useAppSettings();
    // The open conversation, and its questions and answers. Memory only, unless the user keeps the history.
    const [chat, setChat] = useState<{ q: string; id: number } | null>(null);
    const [turns, setTurns] = useState<Turn[]>([]);
    const turnsRef = useRef(turns);
    turnsRef.current = turns;
    const aiStop = useRef<AbortController | null>(null); // the running answer
    const haltAi = () => {
        const c = aiStop.current;
        aiStop.current = null;
        c?.abort();
    };
    const aiPending = useRef(""); // a question the last reload cut off
    const chatId = useRef(0); // the conversation in `turns`, also while another tab is open
    const [chats, setChats] = useState<Chat[]>([]);
    const [chatBar, setChatBar] = useState(true);
    const [chatMenu, setChatMenu] = useState(false);
    useEffect(() => {
        setChats(loadChats());
        try {
            setChatBar(localStorage.getItem("ose:chatbar") !== "0");
        } catch {}
    }, []);
    const showBar = (on: boolean) => {
        setChatBar(on);
        try {
            localStorage.setItem("ose:chatbar", on ? "1" : "0");
        } catch {}
    };
    // Every finished (or stopped) answer is stored, when the user keeps the history.
    const stash = () => {
        if (settings.keepChats && chatId.current && turnsRef.current.length)
            setChats(saveChat(chatId.current, turnsRef.current));
    };
    useEffect(() => {
        if (settingsReady && !turns.at(-1)?.st.busy) stash();
    }, [turns, settingsReady, settings.keepChats]);
    useEffect(() => {
        const leave = () => {
            if (settings.keepChats && chatId.current && turnsRef.current.at(-1)?.st.busy)
                saveChat(chatId.current, turnsRef.current, true);
        };
        window.addEventListener("pagehide", leave);
        return () => window.removeEventListener("pagehide", leave);
    }, [settings.keepChats]);
    // Does the server have its own model (AI_ENDPOINT)?
    const [aiOp, setAiOp] = useState(false),
        [aiAsked, setAiAsked] = useState(false);
    useEffect(() => {
        fetch("/api/ai")
            .then((r) => r.json())
            .then((j) => setAiOp(!!j.operator))
            .catch(() => {})
            .finally(() => setAiAsked(true));
    }, []);

    /** Opens a conversation on a question, or empty; `seed` is one to go on with, `id` the one it is stored under. */
    const openChat = (text: string, seed?: Turn[], id?: number) => {
        const q = text.trim(),
            cur = turnsRef.current;
        aiPending.current = "";
        stash(); // what was open keeps its place in the list, even when its answer was still being written
        const same =
            (!!id && id === chatId.current && cur.length > 0) ||
            (!!q && cur[0]?.q === q && (seed?.length ? !id && cur[0].st.text === seed[0].st.text : true));
        const next = same ? cur : seed?.length ? seed : [];
        if (!same) haltAi();
        chatId.current = id ?? (same && chatId.current ? chatId.current : Date.now());
        turnsRef.current = next;
        setTurns(next);
        setChat({ q, id: chatId.current });
        document.title = !q ? `${T("AI Modu")} — Encriva` : settings.noHistory ? "Encriva" : `${q} — Encriva`;
        const url = aiUrl(settings.noHistory || !q || q.length > 300 ? "" : q, chatId.current);
        // A bare /ai only gets its conversation's id: no second history entry for the same empty page.
        const bare = !new URLSearchParams(location.search).has("id");
        if (hereUrl() !== url)
            history[bare || settings.noHistory ? "replaceState" : "pushState"](history.state, "", url);
        window.scrollTo({ top: 0 });
    };
    const openRef = useRef(openChat);
    openRef.current = openChat;
    useEffect(() => {
        if (!settingsReady) return; // the conversation is stored (or not) by the saved settings, not the defaults
        const fromUrl = () => {
            // Back from the settings or a private view page, or a question handed over by another page.
            const back = takeBack();
            if (back?.c === "ai") {
                openRef.current(back.q, back.chat?.length ? back.chat : undefined, back.id);
                return;
            }
            const u = new URLSearchParams(location.search),
                q = u.get("q")?.trim() ?? "";
            // The address names the conversation, so a reload opens the same one.
            const id = Number(u.get("id")) || 0,
                kept = id && id !== chatId.current ? loadChats().find((c) => c.id === id)?.turns : undefined;
            const cut = kept?.at(-1)?.cut ? kept.at(-1)!.q : "";
            openRef.current(
                kept?.[0].q ?? (id && id === chatId.current ? turnsRef.current[0]?.q : undefined) ?? q,
                cut ? kept!.slice(0, -1) : kept,
                id || undefined,
            );
            aiPending.current = cut;
        };
        fromUrl();
        window.addEventListener("popstate", fromUrl);
        return () => window.removeEventListener("popstate", fromUrl);
    }, [settingsReady]);
    const dropChat = (c: Chat) => {
        setChats(removeChat(c.id));
        if (c.id !== chatId.current) return;
        turnsRef.current = []; // so that leaving it does not store it again
        openChat("");
    };
    // What "back to search" on a private view page and the settings return to: this conversation.
    const keep = useHeldBack(() =>
        chat && (turns[0]?.q ?? chat.q)
            ? {
                  q: turns[0]?.q ?? chat.q,
                  c: "ai",
                  lang: "",
                  time: "",
                  lens: "",
                  verb: false,
                  img: {},
                  id: chat.id,
                  chat: turns.map((t) => ({ ...t, st: { ...t.st, busy: false } })),
              }
            : null,
    );
    const href = (u: string) =>
        viaSpy(viaFrontend(settings.cleanLinks ? cleanUrl(u) : u, settings.frontends), uiLang());
    const own = !!(settings.ai?.endpoint && settings.ai.model);
    const first = (turns[0]?.q ?? chat?.q ?? "").slice(0, 400);

    return (
        <Frame settings={settings}>
            <div className="flex min-h-svh">
                <ChatSidebar
                    open={chatBar}
                    drawer={chatMenu}
                    onHide={() => showBar(false)}
                    onClose={() => setChatMenu(false)}
                    chats={chats}
                    current={chat?.id ?? 0}
                    on={settings.keepChats}
                    onEnable={isLocked("keepChats") ? undefined : () => updateSettings({ keepChats: true })}
                    onOpen={(c) => {
                        if (c.id !== chat?.id) openChat(c.turns[0].q, c.turns, c.id);
                    }}
                    onNew={() => openChat("")}
                    onRemove={dropChat}
                    onRestore={(c) => setChats(restoreChat(c))}
                />
                <div className="flex min-w-0 flex-1 flex-col">
                    {/* No category tabs here: one button leads back to the search. lg: the logo is in the sidebar. */}
                    <header
                        className={cn(
                            "sticky top-0 z-20 border-b bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150",
                            turns.length
                                ? "border-foreground/[0.06] dark:border-white/[0.06]"
                                : "border-transparent",
                        )}
                    >
                        <div className="flex h-14 items-center gap-x-2 px-4 sm:px-6">
                            <button
                                type="button"
                                onClick={() => setChatMenu(true)}
                                aria-haspopup="dialog"
                                aria-expanded={chatMenu}
                                aria-label={T("Sohbetler")}
                                className={cn(ROUND, "-ml-2 lg:hidden")}
                            >
                                <PanelLeft className="size-[18px]" />
                            </button>
                            {!chatBar && (
                                <button
                                    type="button"
                                    onClick={() => showBar(true)}
                                    aria-expanded={false}
                                    aria-label={T("Kenar çubuğunu göster")}
                                    title={T("Kenar çubuğunu göster")}
                                    className={cn(ROUND, "-ml-2 hidden lg:grid")}
                                >
                                    <PanelLeft className="size-[18px]" />
                                </button>
                            )}
                            <motion.a
                                key={String(chatBar)}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ duration: 0.25, delay: 0.08 }}
                                href="/"
                                className={cn(
                                    "flex h-9 items-center text-[22px] leading-none lg:mr-3",
                                    chatBar && "lg:hidden",
                                )}
                                aria-label={T("Ana sayfa")}
                            >
                                <LogoMark className="size-7 sm:hidden" />
                                <Wordmark className="max-sm:hidden" />
                            </motion.a>
                            {turns.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => goSearch(first, "web", settings)}
                                    aria-label={T("Aramaya dön")}
                                    className={cn(
                                        "flex h-9 shrink-0 items-center gap-2 rounded-full px-3 text-[13.5px] max-sm:hidden text-muted-foreground transition-colors hover:bg-accent hover:text-foreground pointer-coarse:h-10",
                                        chatBar && "lg:-ml-3",
                                    )}
                                >
                                    <ArrowLeft className="size-4" />
                                    <span className="hidden sm:inline">{T("Aramaya dön")}</span>
                                </button>
                            )}
                            <div className="ml-auto flex items-center gap-1">
                                {turns.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => openChat("")}
                                        aria-label={T("Yeni sohbet")}
                                        title={T("Yeni sohbet")}
                                        className={cn(ROUND, chatBar && "lg:hidden")}
                                    >
                                        <SquarePen className="size-[18px]" />
                                    </button>
                                )}
                                <Apps
                                    q={first}
                                    settings={settings}
                                    current="ai"
                                    onAi={() => openChat("")}
                                    keep={keep}
                                />
                                <SettingsLink onOpen={keep} />
                            </div>
                        </div>
                    </header>
                    {chat && (
                        <AiMode
                            key={chat.id}
                            stop={aiStop}
                            pending={aiPending}
                            start={chat.q}
                            turns={turns}
                            setTurns={setTurns}
                            ai={settings.ai}
                            ready={own || (aiAsked ? aiOp : null)}
                            href={href}
                            newTab={settings.newTab}
                            site={siteName}
                            onSettings={keep}
                            onFirst={(q) => setChat((c) => c && { ...c, q })}
                            search={{
                                lang: settings.lang,
                                exclude: settings.disabled,
                                tor: settings.torOnly,
                                safe: settings.safe,
                                block: settings.blocked,
                            }}
                        />
                    )}
                </div>
            </div>
        </Frame>
    );
}
