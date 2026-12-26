// Public transport in the directions panel: when to travel, a card for each journey (its lines in their own
// colours), and the journey stop by stop. Times are those of the place travelled in, not of the reader's clock.
import { useState, type ComponentType } from "react";
import {
    Bus,
    CableCar,
    ChevronDown,
    ChevronRight,
    Footprints,
    Plane,
    Radio,
    Ship,
    TrainFront,
    TrainFrontTunnel,
    TramFront,
} from "lucide-react";
import { T, TX, locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
    distanceText,
    durationText,
    wallClock,
    type LatLon,
    type Leg,
    type Route,
    type When,
} from "@/lib/directions";
import { LEG_HUE } from "@/lib/transit";

const KIND: Record<Leg["kind"], { icon: ComponentType<{ className?: string }>; label: string }> = {
    walk: { icon: Footprints, label: TX("Yürüyüş") },
    bus: { icon: Bus, label: TX("Otobüs") },
    metro: { icon: TrainFrontTunnel, label: TX("Metro") },
    tram: { icon: TramFront, label: TX("Tramvay") },
    rail: { icon: TrainFront, label: TX("Tren") },
    ferry: { icon: Ship, label: TX("Vapur") },
    cable: { icon: CableCar, label: TX("Teleferik") },
    plane: { icon: Plane, label: TX("Uçak") },
    other: { icon: Bus, label: TX("Toplu taşıma") },
};
const TINT = "bg-foreground/[0.045] dark:bg-white/[0.06]";

const fmt = (iso: string, tz: string | undefined, o: Intl.DateTimeFormatOptions) => {
    try {
        return new Intl.DateTimeFormat(locale(), { ...o, timeZone: tz }).format(new Date(iso));
    } catch {
        return new Intl.DateTimeFormat(locale(), o).format(new Date(iso));
    }
};
const clock = (iso: string | undefined, tz?: string) =>
    iso ? fmt(iso, tz, { hour: "2-digit", minute: "2-digit" }) : "";
/** The day of a departure, only when it is not today there. */
const day = (iso: string, tz?: string) => {
    const o = { weekday: "short", day: "numeric", month: "short" } as const,
        d = fmt(iso, tz, o);
    return d === fmt(new Date().toISOString(), tz, o) ? "" : d;
};

/** A line as it is signed: its kind's glyph and its name on its own colour. */
function Line({ leg }: { leg: Leg }) {
    const { icon: Icon, label } = KIND[leg.kind];
    return (
        <span
            title={T(label)}
            style={{ backgroundColor: leg.color ?? LEG_HUE[leg.kind], color: leg.ink ?? "#fff" }}
            className="inline-flex h-[26px] min-w-0 max-w-[150px] items-center gap-1 rounded-lg px-2 text-[13px] font-medium"
        >
            <Icon aria-hidden className="size-3.5 shrink-0" />
            <span className="sr-only">{T(label)}</span>
            <span className="truncate">{leg.name || T(label)}</span>
        </span>
    );
}

/** Now, or a day and time to leave at or arrive by. */
export function WhenPicker({ when, onWhen }: { when: When; onWhen: (w: When) => void }) {
    const opts: { id: When["kind"]; label: string }[] = [
        { id: "now", label: T("Şimdi çık") },
        { id: "leave", label: T("Kalkış saati") },
        { id: "arrive", label: T("Varış saati") },
    ];
    return (
        <div className="mt-3 flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label={T("Ne zaman")} className="flex flex-wrap gap-1.5">
                {opts.map((o) => (
                    <button
                        key={o.id}
                        type="button"
                        role="radio"
                        aria-checked={when.kind === o.id}
                        onClick={() =>
                            onWhen({
                                ...when,
                                kind: o.id,
                                at: o.id === "now" ? "" : when.at || wallClock(new Date(), when.tz),
                            })
                        }
                        className={cn(
                            "h-8 rounded-full px-3 text-[13px] transition-colors",
                            when.kind === o.id
                                ? "bg-brand/15 text-brand-text"
                                : cn(TINT, "text-foreground/85 hover:bg-foreground/[0.09]"),
                        )}
                    >
                        {o.label}
                    </button>
                ))}
            </div>
            {when.kind !== "now" && (
                <input
                    type="datetime-local"
                    value={when.at}
                    onChange={(e) => {
                        if (e.target.value) onWhen({ ...when, at: e.target.value });
                    }}
                    aria-label={when.kind === "leave" ? T("Kalkış saati") : T("Varış saati")}
                    className={cn(
                        "h-10 w-full rounded-xl px-3 text-[16px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-brand dark:[color-scheme:dark] lg:text-[14.5px]",
                        TINT,
                    )}
                />
            )}
        </div>
    );
}

export function TransitCards({
    ways,
    alt,
    onAlt,
    onOpen,
}: {
    ways: Route[];
    alt: number;
    onAlt: (i: number) => void;
    onOpen: (i: number) => void;
}) {
    const quickest = Math.min(...ways.map((w) => w.duration));
    return (
        <ul aria-label={T("Rotalar")} className="flex flex-col gap-2">
            {ways.map((w, i) => {
                const on = i === alt,
                    later = day(w.start!, w.tz);
                return (
                    <li
                        key={i}
                        className={cn(
                            "relative rounded-2xl p-4 transition-colors",
                            TINT,
                            on ? "ring-2 ring-brand" : "hover:bg-foreground/[0.07]",
                        )}
                    >
                        {/* The whole card picks the journey; its stops open from the button over it. */}
                        <button
                            type="button"
                            aria-pressed={on}
                            aria-label={`${clock(w.start, w.tz)} – ${clock(w.end, w.tz)}, ${durationText(w.duration)}`}
                            onClick={() => onAlt(i)}
                            className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        />
                        <div className="flex items-baseline justify-between gap-3">
                            <span className="text-[22px] font-medium leading-none tabular-nums">
                                {durationText(w.duration)}
                            </span>
                            <span className="text-right text-[14.5px] tabular-nums">
                                {clock(w.start, w.tz)} – {clock(w.end, w.tz)}
                            </span>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-1.5">
                            {w.legs!.map((l, n) => (
                                <span key={n} className="inline-flex min-w-0 items-center gap-1">
                                    {n > 0 && (
                                        <ChevronRight
                                            aria-hidden
                                            className="size-3 shrink-0 text-muted-foreground"
                                        />
                                    )}
                                    {l.kind === "walk" ? (
                                        <span className="inline-flex items-center gap-0.5 text-[12.5px] tabular-nums text-muted-foreground">
                                            <Footprints aria-hidden className="size-3.5" />
                                            <span className="sr-only">{T("Yürüyüş")}</span>
                                            {durationText(l.duration)}
                                        </span>
                                    ) : (
                                        <Line leg={l} />
                                    )}
                                </span>
                            ))}
                        </div>
                        <div className="mt-2.5 flex items-center justify-between gap-3">
                            <span className="min-w-0 text-[12.5px] leading-snug text-muted-foreground tabular-nums">
                                {later && <span className="text-foreground">{later} · </span>}
                                {ways.length > 1 && w.duration === quickest && (
                                    <span className="text-brand-text">{T("En hızlı")} · </span>
                                )}
                                {w.transfers ? T("{n} aktarma", { n: w.transfers }) : T("Aktarmasız")}
                                {!!w.next?.length && (
                                    <span className="block">
                                        {T("Sonraki: {times}", {
                                            times: w.next.map((x) => clock(x, w.tz)).join(", "),
                                        })}
                                    </span>
                                )}
                            </span>
                            <button
                                type="button"
                                onClick={() => {
                                    onAlt(i);
                                    onOpen(i);
                                }}
                                className={cn(
                                    "relative h-9 shrink-0 rounded-full px-4 text-[14px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand",
                                    on
                                        ? "bg-primary font-medium text-primary-foreground hover:opacity-90"
                                        : "bg-foreground/[0.06] hover:bg-foreground/[0.1] dark:bg-white/[0.08]",
                                )}
                            >
                                {T("Adımlar")}
                            </button>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}

function Ride({ leg, tz, onStep }: { leg: Leg; tz?: string; onStep: (at: LatLon) => void }) {
    const [open, setOpen] = useState(false),
        color = leg.color ?? LEG_HUE[leg.kind],
        stops = leg.stops ?? [];
    const row = (s: Leg["from"], end?: boolean) => (
        <button
            type="button"
            onClick={() => onStep(s.at)}
            className="relative -ml-1 flex w-[calc(100%+4px)] items-baseline gap-2 rounded-lg px-1 py-0.5 text-left outline-none hover:bg-foreground/[0.05] focus-visible:ring-2 focus-visible:ring-brand"
        >
            <span
                aria-hidden
                style={{ borderColor: color }}
                className="absolute -left-[23px] top-[7px] size-3 rounded-full border-[3px] bg-background"
            />
            <span className={cn("min-w-0 flex-1 text-[15px] leading-snug", !end && "font-medium")}>
                {s.name}
                {s.track && (
                    <span className="block text-[12.5px] font-normal text-muted-foreground">
                        {T("Peron {n}", { n: s.track })}
                    </span>
                )}
            </span>
            <span className="shrink-0 text-[14px] tabular-nums">{clock(s.time, tz)}</span>
        </button>
    );
    return (
        <li className="relative pl-7">
            <span
                aria-hidden
                style={{ backgroundColor: color }}
                className="absolute bottom-3 left-[9px] top-3 w-1 rounded-full"
            />
            {row(leg.from)}
            <div className="py-2.5">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Line leg={leg} />
                    {leg.headsign && (
                        <span className="min-w-0 text-[13.5px] text-foreground/80">
                            {T("{place} yönü", { place: leg.headsign })}
                        </span>
                    )}
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-muted-foreground">
                    {stops.length ? (
                        <button
                            type="button"
                            aria-expanded={open}
                            onClick={() => setOpen((o) => !o)}
                            className="-ml-1 inline-flex h-7 items-center gap-0.5 rounded-full px-1 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand"
                        >
                            {T("{n} durak", { n: stops.length + 1 })}
                            <ChevronDown
                                className={cn("size-3.5 transition-transform", open && "rotate-180")}
                            />
                        </button>
                    ) : (
                        <span>{T("{n} durak", { n: 1 })}</span>
                    )}
                    <span className="tabular-nums">{durationText(leg.duration)}</span>
                    {leg.agency && <span>{leg.agency}</span>}
                    {leg.live && (
                        <span className="inline-flex items-center gap-1 text-brand-text">
                            <Radio aria-hidden className="size-3" />
                            {T("Canlı")}
                        </span>
                    )}
                </p>
                {open && (
                    <ol className="pt-1">
                        {stops.map((s, i) => (
                            <li key={i} className="relative">
                                <span
                                    aria-hidden
                                    className="absolute -left-[19px] top-[11px] size-1.5 rounded-full bg-background"
                                />
                                <button
                                    type="button"
                                    onClick={() => onStep(s.at)}
                                    className="flex w-full items-baseline gap-2 rounded-md py-1 text-left text-[13.5px] text-foreground/80 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand"
                                >
                                    <span className="min-w-0 flex-1">{s.name}</span>
                                    <span className="shrink-0 tabular-nums text-muted-foreground">
                                        {clock(s.time, tz)}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ol>
                )}
            </div>
            {row(leg.to, true)}
        </li>
    );
}

/** One journey, stop by stop. */
export function TransitSteps({ way, onStep }: { way: Route; onStep: (at: LatLon) => void }) {
    const later = day(way.start!, way.tz);
    return (
        <>
            <div className="mt-2 flex items-baseline justify-between gap-3">
                <span className="text-[24px] font-medium leading-none tabular-nums">
                    {durationText(way.duration)}
                </span>
                <span className="text-right text-[14.5px] tabular-nums">
                    {clock(way.start, way.tz)} – {clock(way.end, way.tz)}
                </span>
            </div>
            <p className="mt-1.5 text-[13.5px] text-muted-foreground">
                {later && `${later} · `}
                {way.transfers ? T("{n} aktarma", { n: way.transfers }) : T("Aktarmasız")}
            </p>
            <ol aria-label={T("Adımlar")} className={cn("mt-4 flex flex-col gap-2.5 rounded-2xl p-4", TINT)}>
                {way.legs!.map((l, i) =>
                    l.kind === "walk" ? (
                        <li key={i} className="relative pl-7">
                            <span
                                aria-hidden
                                className="absolute inset-y-0 left-[9px] border-l-4 border-dotted border-muted-foreground/45"
                            />
                            <button
                                type="button"
                                onClick={() => onStep(l.from.at)}
                                className="-ml-1 flex min-h-9 items-center gap-2 rounded-lg px-1 text-left text-[14px] text-foreground/80 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand"
                            >
                                <Footprints aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                                <span className="tabular-nums">
                                    {T("{time} yürü", { time: durationText(l.duration) })}
                                    {!!l.distance && (
                                        <span className="text-muted-foreground">
                                            {" "}
                                            · {distanceText(l.distance)}
                                        </span>
                                    )}
                                </span>
                            </button>
                        </li>
                    ) : (
                        <Ride key={i} leg={l} tz={way.tz} onStep={onStep} />
                    ),
                )}
            </ol>
        </>
    );
}

/** Whose timetables these are (its terms ask for a visible link), and that some may be missing. */
export const TransitCredit = () => (
    <p className="mt-4 text-[12px] leading-relaxed text-muted-foreground">
        {T("Seferler şehirlerin açık verisinden gelir, bazı hatlar eksik olabilir.")}{" "}
        <a
            href="https://transitous.org/sources/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-text hover:underline"
        >
            Transitous
        </a>
    </p>
);
