// A small square picture (suggestions, related searches, panels), or a search icon when there is none or it fails.
// Its own file: the home page's suggestions need it without loading the whole side panel.
import { useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

/** `logo`: a wordmark, shown whole on white instead of cropped. */
export function Thumb({ src, className, logo }: { src?: string; className?: string; logo?: boolean }) {
    const [ok, setOk] = useState(true);
    const [wide, setWide] = useState(false); // a wordmark: show all of it instead of its middle
    logo ||= wide;
    return (
        <span
            className={cn(
                "grid shrink-0 place-items-center overflow-hidden",
                src && ok ? (logo ? "bg-white" : "bg-muted") : "bg-muted dark:bg-white/[0.06]",
                className,
            )}
        >
            {src && ok ? (
                <img
                    src={src}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onError={() => setOk(false)}
                    onLoad={(e) =>
                        setWide(e.currentTarget.naturalWidth > e.currentTarget.naturalHeight * 1.6)
                    }
                    className={cn("size-full", logo ? "object-contain" : "object-cover")}
                />
            ) : (
                <Search className="size-3.5 text-muted-foreground" />
            )}
        </span>
    );
}
