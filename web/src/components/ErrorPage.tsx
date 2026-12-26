// /404, /429 and /500: the pages the server sends when an address leads nowhere, a browser asks too often or a request fails. Same shell as the
// info pages (wordmark, quiet way back, footer); the code is drawn large with the owl in place of each zero.
import { MotionConfig, motion } from "motion/react";
import { useEffect, useState } from "react";
import { ArrowLeft, Home, RotateCw } from "lucide-react";
import { LogoMark, Wordmark } from "@/components/Logo";
import SiteFooter, { REPO } from "@/components/SiteFooter";
import { T, TX, useUiLang } from "@/lib/i18n";
import { useSettings } from "@/lib/settings";

type Code = 404 | 429 | 500;

/** The server's Retry-After for 429, in seconds. */
const WAIT = 60;

const COPY: Record<Code, { title: string; text: string }> = {
    404: {
        title: TX("Bu sayfa bulunamadı"),
        text: TX(
            "Adres yanlış yazılmış ya da sayfa kaldırılmış olabilir. Aradığını ana sayfadan bulabilirsin.",
        ),
    },
    429: {
        title: TX("Biraz yavaşlayalım"),
        text: TX("Kısa sürede çok fazla istek geldi. Bir dakika bekleyip yeniden dene."),
    },
    500: {
        title: TX("Bir şeyler ters gitti"),
        text: TX(
            "Sunucu bu isteği tamamlayamadı. Birkaç saniye sonra yeniden dene, sorun sürerse bize bildir.",
        ),
    },
};

const EASE = [0.23, 1, 0.32, 1] as const;
const BTN =
    "inline-flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export default function ErrorPage({ code }: { code: Code }) {
    const [s, , , ready] = useSettings();
    useUiLang(s.ui, ready);
    const c = COPY[code];
    // 429: the retry button counts down the server's wait, then reloads the page that was refused.
    const [left, setLeft] = useState(code === 429 ? WAIT : 0);
    useEffect(() => {
        if (!left) return;
        const t = setTimeout(() => setLeft((n) => n - 1), 1000);
        return () => clearTimeout(t);
    }, [left]);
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
                    <motion.p
                        {...rise(0)}
                        aria-hidden
                        className="flex items-center font-display text-[104px] font-semibold leading-none tracking-[-0.04em] text-foreground/90 sm:text-[136px]"
                    >
                        {String(code)
                            .split("")
                            .map((d, i) =>
                                d === "0" ? (
                                    <LogoMark key={i} className="mx-[0.03em] size-[0.74em] shrink-0" />
                                ) : (
                                    <span key={i}>{d}</span>
                                ),
                            )}
                    </motion.p>
                    <motion.h1
                        {...rise(1)}
                        className="mt-8 font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]"
                    >
                        <span className="sr-only">{code} · </span>
                        {T(c.title)}
                    </motion.h1>
                    <motion.p
                        {...rise(2)}
                        className="mt-3 max-w-md text-[15.5px] leading-relaxed text-muted-foreground"
                    >
                        {T(c.text)}
                    </motion.p>

                    <motion.div
                        {...rise(3)}
                        className="mt-8 flex flex-wrap items-center justify-center gap-2"
                    >
                        {code !== 404 ? (
                            <>
                                <button
                                    type="button"
                                    onClick={() => location.reload()}
                                    disabled={left > 0}
                                    className={
                                        BTN +
                                        " bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-primary"
                                    }
                                >
                                    <RotateCw className="size-4" />
                                    {T("Yeniden dene")}
                                    {left > 0 && (
                                        <span
                                            className="font-mono text-[12.5px] tabular-nums opacity-80"
                                            aria-live="off"
                                        >
                                            {left}
                                        </span>
                                    )}
                                </button>
                                <a
                                    href="/"
                                    className={BTN + " bg-foreground/[0.05] text-foreground hover:bg-accent"}
                                >
                                    <Home className="size-4" />
                                    {T("Ana sayfaya dön")}
                                </a>
                            </>
                        ) : (
                            <>
                                <a
                                    href="/"
                                    className={
                                        BTN + " bg-primary text-primary-foreground hover:bg-primary/90"
                                    }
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
                            </>
                        )}
                    </motion.div>

                    {code === 500 && (
                        <motion.a
                            {...rise(4)}
                            href={REPO + "/issues"}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="mt-6 rounded-sm text-[13.5px] text-muted-foreground underline decoration-foreground/20 underline-offset-4 transition-colors hover:text-foreground hover:decoration-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                            {T("Sorunu GitHub üzerinden bildir")}
                        </motion.a>
                    )}
                </main>

                <SiteFooter className="mx-auto w-full max-w-2xl justify-center px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]" />
            </div>
        </MotionConfig>
    );
}
