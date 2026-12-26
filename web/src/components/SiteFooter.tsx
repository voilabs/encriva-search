// The quiet line at the foot of the home page and the info pages: where the code lives, the privacy policy
// and the thanks to the projects Encriva is built on.
import { T } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const REPO = "https://github.com/voilabs/encriva-search";

/** GitHub's mark (lucide has no brand icons). */
export const GithubMark = ({ className }: { className?: string }) => (
    <svg viewBox="0 0 16 16" aria-hidden className={className} fill="currentColor">
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
);

/** "© 2026 — Encriva": on every page but the maps. */
export const Copyright = ({ className }: { className?: string }) => (
    <p className={cn("text-[12px] text-muted-foreground/80", className)}>
        &copy; {new Date().getFullYear()} — Encriva
    </p>
);

export default function SiteFooter({ className }: { className?: string }) {
    const link =
        "rounded-sm transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
    return (
        <footer
            className={cn(
                "flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12.5px] text-muted-foreground",
                className,
            )}
        >
            <a
                href={REPO}
                target="_blank"
                rel="noreferrer noopener"
                className={cn(link, "flex items-center gap-1.5")}
            >
                <GithubMark className="size-3.5" />
                {T("Açık kaynak")}
            </a>
            <a href="/privacy" className={link}>
                {T("Gizlilik")}
            </a>
            <a href="/credits" className={link}>
                {T("Teşekkürler")}
            </a>
            <span className="font-mono text-[11.5px] opacity-70">AGPL-3.0</span>
            <Copyright className="text-[12.5px] text-muted-foreground" />
        </footer>
    );
}
