// Directions panel of the maps tab: start and end, how to travel, then the route turn by turn.
// Places are looked up and routes computed by our server; the browser talks to nobody else.
import { useEffect, useId, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import {
    ArrowUp,
    ArrowUpDown,
    ArrowUpLeft,
    ArrowUpRight,
    Bike,
    BusFront,
    Car,
    ChevronLeft,
    CornerUpLeft,
    CornerUpRight,
    Flag,
    Footprints,
    GitFork,
    ListOrdered,
    Loader2,
    LocateFixed,
    MapPin,
    Merge,
    Navigation,
    RotateCw,
    Undo2,
    X,
} from "lucide-react";
import { T, TX } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
    distanceText,
    durationText,
    findPlaces,
    myPlace,
    stepText,
    type LatLon,
    type Mode,
    type Route,
    type Spot,
    type Step,
    type When,
} from "@/lib/directions";
import { TransitCards, TransitCredit, TransitSteps, WhenPicker } from "@/components/Transit";

export type RouteState = "idle" | "loading" | "none" | "down";

const MODES: { id: Mode; label: string; icon: ComponentType<{ className?: string }> }[] = [
    { id: "car", label: TX("Araba"), icon: Car },
    { id: "transit", label: TX("Toplu taşıma"), icon: BusFront },
    { id: "foot", label: TX("Yürüyüş"), icon: Footprints },
    { id: "bike", label: TX("Bisiklet"), icon: Bike },
];

function stepIcon(s: Step) {
    if (s.type === "depart") return Navigation;
    if (s.type === "arrive") return Flag;
    if (/roundabout|rotary/.test(s.type)) return RotateCw;
    if (s.type === "fork") return GitFork;
    if (s.type === "merge") return Merge;
    switch (s.mod) {
        case "left":
        case "sharp left":
            return CornerUpLeft;
        case "right":
        case "sharp right":
            return CornerUpRight;
        case "slight left":
            return ArrowUpLeft;
        case "slight right":
            return ArrowUpRight;
        case "uturn":
            return Undo2;
        default:
            return ArrowUp;
    }
}

/** A start or end field: type a place, or pick "Konumum" or one of the places on the map. What it offers is drawn
 *  in `slot`, under the card of both fields: a popover would be cut at the edge of the panel. */
function PlaceField({
    label,
    value,
    onPick,
    quick,
    mine,
    near,
    lang,
    tor,
    autoFocus,
    slot,
}: {
    label: string;
    value?: Spot;
    onPick: (s: Spot | undefined) => void;
    quick: Spot[];
    mine?: boolean;
    near?: LatLon;
    lang: string;
    tor: boolean;
    autoFocus?: boolean;
    slot: HTMLElement | null;
}) {
    const [text, setText] = useState(value?.name ?? "");
    const [open, setOpen] = useState(false);
    const [found, setFound] = useState<Spot[]>([]);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState("");
    const [sel, setSel] = useState(-1);
    const id = useId(),
        field = useRef<HTMLInputElement>(null);
    useEffect(() => {
        setText(value?.name ?? "");
    }, [value?.name, value?.at[0], value?.at[1]]); // eslint-disable-line react-hooks/exhaustive-deps

    // Typed text: looked up after a short pause, through our server.
    const typed = text.trim() !== (value?.name ?? "") ? text.trim() : "";
    useEffect(() => {
        if (typed.length < 2) {
            setFound([]);
            return;
        }
        const ac = new AbortController();
        const t = setTimeout(() => {
            setBusy(true);
            findPlaces(typed, lang, near, tor, ac.signal)
                .then(
                    (xs) => {
                        setFound(xs);
                        setSel(-1);
                    },
                    () => {},
                )
                .finally(() => {
                    if (!ac.signal.aborted) setBusy(false);
                });
        }, 400);
        return () => {
            clearTimeout(t);
            ac.abort();
        };
    }, [typed]); // eslint-disable-line react-hooks/exhaustive-deps

    const locate = () => {
        setErr("");
        setBusy(true);
        myPlace()
            .then(
                (at) => {
                    onPick({ name: T("Konumum"), at, mine: true });
                    setOpen(false);
                    field.current?.blur();
                },
                () => setErr(T("Konum alınamadı. Tarayıcının konum iznini kontrol et.")),
            )
            .finally(() => setBusy(false));
    };
    type Row = { key: string; spot?: Spot; mine?: boolean };
    const rows: Row[] =
        typed.length >= 2
            ? found.map((s, i) => ({ key: "f" + i, spot: s }))
            : [
                  ...(mine ? [{ key: "me", mine: true }] : []),
                  ...quick.slice(0, 6).map((s, i) => ({ key: "q" + i, spot: s })),
              ];
    const choose = (r: Row) => {
        if (r.mine) return locate();
        onPick(r.spot);
        setOpen(false);
        field.current?.blur();
    };

    return (
        <div className="relative min-w-0 flex-1">
            <label htmlFor={id} className="sr-only">
                {label}
            </label>
            <input
                ref={field}
                id={id}
                value={text}
                placeholder={label}
                autoFocus={autoFocus}
                autoComplete="off"
                spellCheck={false}
                role="combobox"
                aria-expanded={open && rows.length > 0}
                aria-controls={id + "-list"}
                aria-autocomplete="list"
                aria-activedescendant={sel >= 0 ? `${id}-${sel}` : undefined}
                onFocus={() => setOpen(true)}
                onClick={() => setOpen(true)}
                onBlur={() => {
                    setOpen(false);
                    setSel(-1);
                }}
                onChange={(e) => {
                    setText(e.target.value);
                    setOpen(true);
                    setErr("");
                    if (value) onPick(undefined);
                }}
                onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setOpen(true);
                        setSel((i) => Math.min(rows.length - 1, i + 1));
                    } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setSel((i) => Math.max(-1, i - 1));
                    } else if (e.key === "Enter" && open && rows.length) {
                        e.preventDefault();
                        choose(rows[Math.max(0, sel)]);
                    } else if (e.key === "Escape" && open) {
                        e.stopPropagation();
                        setOpen(false);
                    }
                }}
                className="h-12 w-full rounded-xl bg-transparent pl-3 pr-10 text-[15px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
            />
            {busy ? (
                <Loader2 className="absolute right-3.5 top-4 size-4 animate-spin text-muted-foreground" />
            ) : (
                text && (
                    <button
                        type="button"
                        aria-label={T("Temizle")}
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={() => {
                            setText("");
                            onPick(undefined);
                            field.current?.focus();
                        }}
                        className="absolute right-2 top-2 grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                        <X className="size-3.5" />
                    </button>
                )
            )}
            {slot &&
                createPortal(
                    <>
                        {err && (
                            <p role="alert" className="px-1 pt-3 text-[13px] text-red-500">
                                {err}
                            </p>
                        )}
                        {open && rows.length > 0 && (
                            <ul id={id + "-list"} role="listbox" aria-label={label} className="pt-3">
                                {rows.map((r, i) => (
                                    <li
                                        key={r.key}
                                        id={`${id}-${i}`}
                                        role="option"
                                        aria-selected={i === sel}
                                        ref={
                                            i === sel
                                                ? (el) => el?.scrollIntoView({ block: "nearest" })
                                                : undefined
                                        }
                                        onPointerDown={(e) => e.preventDefault()}
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => choose(r)}
                                        className={cn(
                                            "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 transition-colors",
                                            i === sel ? "bg-accent" : "hover:bg-accent",
                                        )}
                                    >
                                        <span
                                            aria-hidden
                                            className={cn(
                                                "grid size-9 shrink-0 place-items-center rounded-full",
                                                r.mine
                                                    ? "bg-brand/[0.13] text-brand-text dark:bg-brand/[0.2]"
                                                    : "bg-foreground/[0.06] text-muted-foreground dark:bg-white/[0.08]",
                                            )}
                                        >
                                            {r.mine ? (
                                                <LocateFixed className="size-[18px]" />
                                            ) : (
                                                <MapPin className="size-[18px]" />
                                            )}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[15px]">
                                                {r.mine ? T("Konumum") : r.spot!.name}
                                            </span>
                                            {!r.mine && r.spot!.detail && (
                                                <span className="block truncate text-[12.5px] text-muted-foreground">
                                                    {r.spot!.detail}
                                                </span>
                                            )}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>,
                    slot,
                )}
        </div>
    );
}

/** The road the route spends longest on: "X üzerinden". */
function viaOf(route: Route) {
    const by = new Map<string, number>();
    for (const st of route.steps) {
        const road = stepText(st).road;
        if (road) by.set(road, (by.get(road) ?? 0) + st.distance);
    }
    return [...by].sort((a, b) => b[1] - a[1])[0]?.[0];
}

const TINT = "bg-foreground/[0.045] dark:bg-white/[0.06]";

/**
 * Directions, laid out like a map app's: start and end stacked in one card with the swap button, the
 * ways of travel with their times, a card for each way the router offers (time, length, the main road,
 * "Adımlar"), and the steps of the chosen one on a page of their own.
 */
export default function Directions({
    from,
    to,
    mode,
    onFrom,
    onTo,
    onMode,
    onSwap,
    ways,
    alt,
    onAlt,
    times,
    state,
    quick,
    near,
    lang,
    tor,
    onStep,
    when,
    onWhen,
}: {
    from?: Spot;
    to?: Spot;
    mode: Mode;
    onFrom: (s?: Spot) => void;
    onTo: (s?: Spot) => void;
    onMode: (m: Mode) => void;
    onSwap: () => void;
    ways: Route[];
    alt: number;
    onAlt: (i: number) => void;
    times: Partial<Record<Mode, number>>;
    state: RouteState;
    quick: Spot[];
    near?: LatLon;
    lang: string;
    tor: boolean;
    onStep: (at: LatLon) => void;
    when: When;
    onWhen: (w: When) => void;
}) {
    const [stepsOf, setStepsOf] = useState<number | null>(null);
    const [slot, setSlot] = useState<HTMLElement | null>(null);
    useEffect(() => {
        setStepsOf(null);
    }, [ways[0]?.line.length, ways[0]?.duration, ways[0]?.start]);
    const way = stepsOf !== null ? ways[stepsOf] : undefined;

    // The steps of one way: a page of their own, back to the ways at the top.
    if (way) {
        const steps = way.steps.filter(
            (s, i) => i === way.steps.length - 1 || s.distance > 0 || s.type === "depart",
        );
        const via = viaOf(way);
        return (
            <section aria-label={T("Adımlar")} className="flex min-w-0 flex-col">
                <button
                    type="button"
                    onClick={() => setStepsOf(null)}
                    className="-ml-1 flex h-8 w-fit items-center gap-1 rounded-full pl-1 pr-2.5 text-[13.5px] text-brand-text transition-colors hover:bg-foreground/[0.05]"
                >
                    <ChevronLeft className="size-4" />
                    {T("Rotalar")}
                </button>
                {way.legs ? (
                    <>
                        <TransitSteps way={way} onStep={onStep} />
                        <TransitCredit />
                    </>
                ) : (
                    <>
                        <div className="mt-2 flex items-baseline gap-2">
                            <span className="text-[24px] font-medium leading-none tabular-nums">
                                {durationText(way.duration)}
                            </span>
                            <span className="text-[14px] text-muted-foreground tabular-nums">
                                {distanceText(way.distance)}
                            </span>
                        </div>
                        {via && (
                            <p className="mt-1 truncate text-[13.5px] text-muted-foreground">
                                {T("{road} üzerinden", { road: via })}
                            </p>
                        )}
                        <ol
                            aria-label={T("Adımlar")}
                            className={cn("mt-4 flex flex-col overflow-hidden rounded-2xl", TINT)}
                        >
                            {steps.map((s, i) => {
                                const Icon = stepIcon(s),
                                    { text, road } = stepText(s),
                                    end = s.type === "arrive";
                                return (
                                    <li
                                        key={i}
                                        className="border-t border-foreground/[0.07] first:border-t-0 dark:border-white/[0.08]"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => onStep(s.at)}
                                            className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-foreground/[0.04]"
                                        >
                                            <span
                                                aria-hidden
                                                className={cn(
                                                    "grid size-9 shrink-0 place-items-center rounded-xl",
                                                    end
                                                        ? "bg-[#e0574f] text-white"
                                                        : "bg-brand/[0.13] text-brand-text dark:bg-brand/[0.2]",
                                                )}
                                            >
                                                <Icon className="size-[18px]" strokeWidth={2.25} />
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                {!end && s.distance > 0 && (
                                                    <span className="block text-[15px] font-medium tabular-nums">
                                                        {distanceText(s.distance)}
                                                    </span>
                                                )}
                                                <span className="block text-[13.5px] leading-snug text-foreground/80">
                                                    {text}
                                                    {road && (
                                                        <span className="text-muted-foreground">
                                                            {" "}
                                                            · {road}
                                                        </span>
                                                    )}
                                                </span>
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                        <p className="mt-4 text-[12px] leading-relaxed text-muted-foreground">
                            {T("Rota Encriva sunucusu üzerinden hesaplanır, rota servisi seni görmez.")}
                        </p>
                    </>
                )}
            </section>
        );
    }

    return (
        <section aria-label={T("Yol tarifi")} className="flex min-w-0 flex-col">
            <h2 className="sr-only">{T("Yol tarifi")}</h2>
            {/* Start and end in one card, a hairline between them, joined by a dotted line; swap at the right. */}
            <div className={cn("flex items-stretch rounded-2xl", TINT)}>
                <div aria-hidden className="flex w-9 shrink-0 flex-col items-center py-[18px] pl-2">
                    <span className="size-3 rounded-full border-[3px] border-brand bg-white" />
                    <span className="my-1 w-0 flex-1 border-l-2 border-dotted border-muted-foreground/50" />
                    <MapPin className="size-4 text-[#e0574f]" strokeWidth={2.5} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                    <PlaceField
                        label={T("Başlangıç")}
                        value={from}
                        onPick={onFrom}
                        quick={quick}
                        mine
                        near={near}
                        lang={lang}
                        tor={tor}
                        slot={slot}
                        autoFocus={!from}
                    />
                    <span aria-hidden className="h-px bg-foreground/[0.08] dark:bg-white/[0.1]" />
                    <PlaceField
                        label={T("Varış")}
                        value={to}
                        onPick={onTo}
                        quick={quick}
                        mine
                        near={near}
                        lang={lang}
                        tor={tor}
                        slot={slot}
                    />
                </div>
                <button
                    type="button"
                    onClick={onSwap}
                    aria-label={T("Başlangıç ve varışı değiştir")}
                    title={T("Başlangıç ve varışı değiştir")}
                    className="m-1 grid w-10 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
                >
                    <ArrowUpDown className="size-[18px]" />
                </button>
            </div>

            {/* What the field being filled offers; while it does, it stands in for everything under it. */}
            <div ref={setSlot} className="has-[[role=listbox]]:[&~*]:hidden" />

            {/* Ways of travel, each with its time once known. */}
            <div
                role="radiogroup"
                aria-label={T("Nasıl gideceksin")}
                className={cn("mt-3 grid grid-cols-4 gap-1 rounded-2xl p-1", TINT)}
            >
                {MODES.map(({ id, label, icon: Icon }) => {
                    const on = mode === id,
                        t = times[id];
                    return (
                        <button
                            key={id}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            aria-label={T(label)}
                            title={T(label)}
                            onClick={() => onMode(id)}
                            className={cn(
                                "flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[12.5px] transition-colors",
                                on
                                    ? "bg-card font-medium text-foreground shadow-[0_1px_3px_rgb(0_0_0/0.12)] dark:bg-white/[0.12]"
                                    : "text-muted-foreground hover:text-foreground",
                            )}
                        >
                            <Icon className={cn("size-[18px]", on && "text-brand-text")} />
                            <span className="max-w-full truncate px-1 tabular-nums">
                                {id === "transit" && t === undefined
                                    ? T(label)
                                    : from && to
                                      ? t !== undefined
                                          ? durationText(t)
                                          : on && state === "loading"
                                            ? "…"
                                            : "—"
                                      : T(label)}
                            </span>
                        </button>
                    );
                })}
            </div>

            {mode === "transit" && <WhenPicker when={when} onWhen={onWhen} />}

            <div aria-live="polite" className="pt-3">
                {state === "loading" && (
                    <p className="flex items-center gap-2 py-2 text-[14px] text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" />
                        {T("Rota hesaplanıyor…")}
                    </p>
                )}
                {state === "none" && (
                    <p className="py-2 text-[14px] text-muted-foreground">
                        {mode === "transit"
                            ? T(
                                  "Bu iki yer arasında sefer bulunamadı. Başka bir saat dene. Her şehrin sefer verisi yok.",
                              )
                            : T("Rota bulunamadı. Başka bir yol ya da yer dene.")}
                    </p>
                )}
                {state === "down" && (
                    <p className="py-2 text-[14px] text-muted-foreground">
                        {T("Rota servisine ulaşılamadı. Biraz sonra yeniden dene.")}
                    </p>
                )}
                {state === "idle" && !ways.length && (
                    <p className="py-2 text-[13.5px] text-muted-foreground">
                        {!from ? T("Nereden başlayacağını seç") : !to ? T("Nereye gideceğini seç") : ""}
                    </p>
                )}
            </div>

            {/* One card per way: the time large, length and the main road under it, the steps button. */}
            {state === "idle" && !!ways[0]?.legs && (
                <TransitCards ways={ways} alt={alt} onAlt={onAlt} onOpen={setStepsOf} />
            )}
            {state === "idle" && ways.length > 0 && !ways[0].legs && (
                <ul aria-label={T("Rotalar")} className="flex flex-col gap-2">
                    {ways.map((w, i) => {
                        const on = i === alt,
                            via = viaOf(w);
                        return (
                            <li key={i}>
                                <div
                                    role="button"
                                    tabIndex={0}
                                    aria-pressed={on}
                                    onClick={() => onAlt(i)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault();
                                            onAlt(i);
                                        }
                                    }}
                                    className={cn(
                                        "flex cursor-pointer items-center gap-3 rounded-2xl p-4 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand",
                                        TINT,
                                        on ? "ring-2 ring-brand" : "hover:bg-foreground/[0.07]",
                                    )}
                                >
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[24px] font-medium leading-none tabular-nums">
                                            {durationText(w.duration)}
                                        </span>
                                        <span className="mt-1.5 block truncate text-[13.5px] text-muted-foreground tabular-nums">
                                            {distanceText(w.distance)}
                                            {via && ` · ${T("{road} üzerinden", { road: via })}`}
                                        </span>
                                        {i === 0 && ways.length > 1 && (
                                            <span className="mt-1 block text-[12.5px] text-brand-text">
                                                {T("En hızlı")}
                                            </span>
                                        )}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onAlt(i);
                                            setStepsOf(i);
                                        }}
                                        className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
                                    >
                                        <ListOrdered className="size-[18px]" />
                                        {T("Adımlar")}
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            {mode === "transit" && <TransitCredit />}
            <p className="mt-4 text-[12px] leading-relaxed text-muted-foreground">
                {T("Rota Encriva sunucusu üzerinden hesaplanır, rota servisi seni görmez.")}
            </p>
        </section>
    );
}
