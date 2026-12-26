// The home page (/): the logo, the search box and the footer. A search opens the results page (/search), a
// question in AI mode the AI page (/ai); this page itself runs no search.
import { useState } from "react";
import { motion } from "motion/react";
import SearchBox from "@/components/SearchBox";
import { Apps, Frame, SettingsLink, goAi, goSearch, useAppSettings } from "@/components/AppFrame";
import { Wordmark } from "@/components/Logo";
import SiteFooter from "@/components/SiteFooter";
import { resolveBang } from "@/lib/bangs";
import { cn } from "@/lib/utils";

const EASE = [0.23, 1, 0.32, 1] as const;

export default function HomePage() {
    const [settings, updateSettings, , ready] = useAppSettings();
    const [query, setQuery] = useState("");
    const [full, setFull] = useState(false); // phones: the box is a full-screen sheet
    const search = (q: string) => {
        q = q.trim();
        if (!q) return;
        // A bang that leads to another site goes there straight away, without a stop at the results page.
        const sent = settings.bangs ? resolveBang(q, settings.customBangs, settings.bangEdits) : null;
        if (sent?.url) {
            location.assign(sent.url);
            return;
        }
        goSearch(q, "web", settings);
    };
    return (
        <Frame settings={settings}>
            <div className="relative isolate flex min-h-svh flex-col text-foreground">
                {/* The home page's own light: a soft glow of the accent from the top. */}
                <div
                    aria-hidden
                    className="pointer-events-none fixed inset-0 -z-10"
                    style={{
                        background:
                            "var(--home-art, radial-gradient(70% 62% at 50% -8%, color-mix(in oklab, var(--brand) var(--home-glow), transparent) 0%, color-mix(in oklab, var(--brand) calc(var(--home-glow) * 0.36), transparent) 48%, transparent 100%), var(--background))",
                    }}
                />
                {/* Top right: only the apps and the settings. The theme is chosen in Ayarlar. */}
                <header className="flex h-16 items-center justify-end gap-2 px-4 sm:px-6 lg:h-[76px]">
                    <Apps q={query} settings={settings} current="web" />
                    <SettingsLink />
                </header>
                {/* The search sits a little above the middle, so the suggestions open into the screen and not past its bottom.
            pt leaves room for the logo, which hangs above the box. The page fits the screen and does not scroll. */}
                <main className="flex flex-1 items-start justify-center px-4 pb-10 pt-[calc(110px+24svh)]">
                    <div className="relative w-full max-w-[640px]">
                        <motion.div
                            className="absolute inset-x-0 bottom-full flex flex-col items-center gap-3 pb-8"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.6, ease: EASE }}
                        >
                            <h1 className="text-6xl sm:text-7xl">
                                <Wordmark />
                            </h1>
                        </motion.div>
                        <motion.div
                            className={cn("relative w-full", full ? "z-[70]" : "z-20")}
                            style={full ? { transform: "none" } : undefined}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.5, delay: 0.06, ease: EASE }}
                        >
                            <SearchBox
                                variant="home"
                                value={query}
                                onValue={setQuery}
                                settings={settings}
                                updateSettings={updateSettings}
                                onSearch={search}
                                onAsk={(q) => goAi(q, settings)}
                                onFull={setFull}
                                ready={ready}
                            />
                        </motion.div>
                    </div>
                </main>
                <SiteFooter className="justify-center px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6" />
            </div>
        </Frame>
    );
}
