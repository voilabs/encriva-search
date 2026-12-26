// The apps' logos, as they would sit on a home screen: full squares, the caller rounds the corners.
// No backdrop is added: each logo stands as it is drawn. The search draws the mark; the others are pictures in
// web/public (the AI's mark, the maps' own icon, the browser the app icon icon-512.png).
// Open Password's is its own logo (open-password.com/logo.png), kept with us.
import { LogoMark } from "@/components/Logo";
import type { AppId } from "@/lib/apps";
import { cn } from "@/lib/utils";
import openPassword from "@/assets/open-password.webp?inline";

export function AppLogo({ app, className }: { app: AppId; className?: string }) {
    const box = cn("relative block shrink-0 overflow-hidden", className);
    const pic = (src: string, cls = "size-full") => (
        <img src={src} alt="" draggable={false} className={cls} />
    );
    if (app === "web")
        return (
            <span aria-hidden className={cn(box, "grid place-items-center")}>
                <LogoMark className="size-[96%]" />
            </span>
        );
    if (app === "ai")
        return (
            <span aria-hidden className={cn(box, "grid place-items-center")}>
                {pic("/apps/ai.svg", "size-[100%]")}
            </span>
        );
    if (app === "maps")
        return (
            <span aria-hidden className={box}>
                {pic("/apps/maps.svg")}
            </span>
        );
    if (app === "browser")
        return (
            <span aria-hidden className={box}>
                {pic("/icon-512.png")}
            </span>
        );
    return (
        <span aria-hidden className={box}>
            {pic(openPassword, "size-full scale-[1.06]")}
        </span>
    );
}
