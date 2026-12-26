// What is at a point pressed on the map: name, address and coordinates in a card at the bottom, with directions and
// share. The address comes through our server (/api/reverse); coordinates are there at once, whatever it says.
import { useEffect, useState } from "react";
import { Check, ChevronRight, Copy, CornerUpRight, MapPin, Share2, X } from "lucide-react";
import { motion } from "motion/react";
import { KIND_HUE, KIND_ICON } from "@/components/PlaceIcon";
import { whatIsAt, type Here, type LatLon } from "@/lib/directions";
import { T, uiLang } from "@/lib/i18n";
import { kindOf } from "@/lib/places";
import { cn } from "@/lib/utils";

/** Its height with the gap under it, about: the map keeps the point clear of it. */
export const POINT_CARD = 150;
const ROUND =
    "grid size-11 shrink-0 place-items-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2";

/** `left`, `bottom`: what the panel covers there. `onOpen`: the known place under the point, in full. */
export default function PointCard({
    at,
    tor,
    left,
    bottom,
    onClose,
    onOpen,
    onRoute,
}: {
    at: LatLon;
    tor: boolean;
    left: number;
    bottom: number;
    onClose: () => void;
    onOpen: (h: Here) => void;
    onRoute: (name: string, detail?: string) => void;
}) {
    const [here, setHere] = useState<Here | null | undefined>(); // undefined while asked
    const [done, setDone] = useState<"copy" | "share" | null>(null);
    useEffect(() => {
        const ac = new AbortController();
        whatIsAt(at, uiLang(), tor, ac.signal)
            .catch(() => null)
            .then((h) => {
                if (!ac.signal.aborted) setHere(h);
            });
        return () => ac.abort();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        const esc = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        addEventListener("keydown", esc);
        return () => removeEventListener("keydown", esc);
    }, [onClose]);
    useEffect(() => {
        if (!done) return;
        const t = setTimeout(() => setDone(null), 1500);
        return () => clearTimeout(t);
    }, [done]);

    const coords = at.map((n) => n.toFixed(6)).join(", ");
    const name = here === undefined ? T("Burada ne var bakılıyor…") : (here?.name ?? T("Seçilen nokta"));
    const copy = (text: string, what: "copy" | "share") =>
        navigator.clipboard?.writeText(text).then(
            () => setDone(what),
            () => {},
        );
    const share = () => {
        const url = `https://www.openstreetmap.org/?mlat=${at[0].toFixed(6)}&mlon=${at[1].toFixed(6)}#map=18/${at[0].toFixed(6)}/${at[1].toFixed(6)}`;
        const text = [here?.name, here?.detail, coords].filter(Boolean).join("\n");
        if (navigator.share) navigator.share({ title: here?.name ?? coords, text, url }).catch(() => {});
        else copy(text + "\n" + url, "share");
    };
    const k = here?.osm ? kindOf(here.type) : "place",
        Icon = here?.osm ? KIND_ICON[k] : MapPin;
    return (
        <div
            className="pointer-events-none absolute inset-x-0 z-10 flex justify-center px-3 pb-3 lg:pb-7"
            style={{ left, bottom }}
        >
            <motion.section
                data-point
                aria-label={T("Seçilen nokta")}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
                className="pointer-events-auto relative flex w-full max-w-[460px] items-center gap-3 rounded-[24px] border bg-card p-3 pr-11 shadow-lg shadow-black/15"
            >
                <span
                    aria-hidden
                    style={{ backgroundColor: (here?.osm && KIND_HUE[k]) || undefined }}
                    className={cn(
                        "hidden size-14 shrink-0 place-items-center rounded-2xl min-[420px]:grid",
                        here?.osm && KIND_HUE[k] ? "text-white" : "bg-brand/[0.13] text-brand-text",
                    )}
                >
                    <Icon className="size-6" />
                </span>
                <div aria-live="polite" className="min-w-0 flex-1">
                    {here?.osm ? (
                        <button
                            type="button"
                            onClick={() => onOpen(here)}
                            title={T("Ayrıntıları aç")}
                            className="flex max-w-full items-center gap-0.5 rounded-md text-left text-[16px] font-medium leading-snug outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand"
                        >
                            <span className="line-clamp-2">{name}</span>
                            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                        </button>
                    ) : (
                        <p
                            className={cn(
                                "line-clamp-2 text-[16px] font-medium leading-snug",
                                here === undefined && "text-muted-foreground",
                            )}
                        >
                            {name}
                        </p>
                    )}
                    {here?.detail && (
                        <p className="mt-0.5 line-clamp-2 text-[13.5px] leading-snug text-muted-foreground">
                            {here.detail}
                        </p>
                    )}
                    <button
                        type="button"
                        onClick={() => copy(coords, "copy")}
                        aria-label={`${T("Koordinatları kopyala")}: ${coords}`}
                        title={T("Koordinatları kopyala")}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-md text-[13px] tabular-nums text-brand-text outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand"
                    >
                        {done === "copy" ? T("Kopyalandı") : coords}
                        {done === "copy" ? (
                            <Check aria-hidden className="size-3.5" />
                        ) : (
                            <Copy aria-hidden className="size-3.5 opacity-70" />
                        )}
                    </button>
                </div>
                <button
                    type="button"
                    onClick={() => onRoute(here?.name ?? coords, here?.detail)}
                    aria-label={T("Yol tarifi")}
                    title={T("Yol tarifi")}
                    className={cn(ROUND, "bg-primary text-primary-foreground hover:opacity-90")}
                >
                    <CornerUpRight className="size-5" />
                </button>
                <button
                    type="button"
                    onClick={share}
                    aria-label={done === "share" ? T("Kopyalandı") : T("Paylaş")}
                    title={T("Paylaş")}
                    className={cn(ROUND, "bg-brand/[0.13] text-brand-text hover:bg-brand/20")}
                >
                    {done === "share" ? (
                        <Check className="size-[18px]" />
                    ) : (
                        <Share2 className="size-[18px]" />
                    )}
                </button>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={T("Kapat")}
                    title={T("Kapat")}
                    className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand"
                >
                    <X className="size-4" />
                </button>
            </motion.section>
        </div>
    );
}
