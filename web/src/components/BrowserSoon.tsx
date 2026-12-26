// /browser: the Encriva browser app is not out yet. Same shell as the error pages (wordmark, footer): the app's
// icon, a quiet "Yakında" pill, a line on what it will be and the way back.
import { MotionConfig, motion } from "motion/react";
import { ArrowLeft, Home } from "lucide-react";
import { Wordmark } from "@/components/Logo";
import { AppLogo } from "@/components/AppLogo";
import SiteFooter from "@/components/SiteFooter";
import { T, useUiLang } from "@/lib/i18n";
import { useSettings } from "@/lib/settings";

const EASE = [0.23, 1, 0.32, 1] as const;
const BTN =
    "inline-flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export default function BrowserSoon() {
    const [s, , , ready] = useSettings();
    useUiLang(s.ui, ready);
    const back = () => (history.length > 1 ? history.back() : location.assign("/"));
    const rise = (i: number) => ({
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.5, delay: i * 0.06, ease: EASE },
    });

    return (
        <MotionConfig reducedMotion={s.motion === "reduced" ? "always" : "user"}>
            <div className="flex min-h-svh flex-col">
                <header className="flex h-16 items-center justify-between px-4 sm:px-6 lg:h-[76px]">
                    <a href="/" aria-label={T("Ana sayfa")} className="text-[22px] leading-none">
                        <Wordmark />
                    </a>
                </header>

                <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-5 pb-16 text-center">
                    <motion.div {...rise(0)}>
                        <AppLogo app="browser" className="size-24 rounded-[26px]" />
                    </motion.div>
                    <motion.p
                        {...rise(1)}
                        className="mt-8 rounded-full bg-brand/15 px-3 py-1 text-[13px] font-medium text-brand-text"
                    >
                        {T("Yakında")}
                    </motion.p>
                    <motion.h1
                        {...rise(2)}
                        className="mt-4 font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]"
                    >
                        {T("Encriva Tarayıcı geliyor")}
                    </motion.h1>
                    <motion.p
                        {...rise(3)}
                        className="mt-3 max-w-md text-[15.5px] leading-relaxed text-muted-foreground"
                    >
                        {T(
                            "İz bırakmadan gezinmen için kendi tarayıcımızı hazırlıyoruz. Hazır olduğunda buradan indirebileceksin.",
                        )}
                    </motion.p>
                    <motion.div
                        {...rise(4)}
                        className="mt-8 flex flex-wrap items-center justify-center gap-2"
                    >
                        <a
                            href="/"
                            className={BTN + " bg-primary text-primary-foreground hover:bg-primary/90"}
                        >
                            <Home className="size-4" />
                            {T("Ana sayfaya dön")}
                        </a>
                        <button
                            type="button"
                            onClick={back}
                            className={BTN + " bg-foreground/[0.05] text-foreground hover:bg-accent"}
                        >
                            <ArrowLeft className="size-4" />
                            {T("Geri")}
                        </button>
                    </motion.div>
                </main>

                <SiteFooter className="mx-auto w-full max-w-2xl justify-center px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]" />
            </div>
        </MotionConfig>
    );
}
