import { useState } from "react";
import {
    Hash,
    ArrowRightLeft,
    Bitcoin,
    BookOpen,
    Calculator,
    Check,
    Clock,
    CloudSun,
    Coins,
    Copy,
    Languages,
    Package,
    Wrench,
} from "lucide-react";
import { fmt, type LocalAnswer } from "@/lib/answers";
import { T, locale } from "@/lib/i18n";

export interface CurrencyAnswer {
    type: "currency";
    from: string;
    to: string;
    amount: number;
    rate: number;
    value: number;
    date: string;
    source: string;
}
export interface WeatherAnswer {
    type: "weather";
    place: string;
    temp: number;
    feels: number;
    humidity: number;
    wind: number;
    desc: string;
    icon: string;
    days: { date: string; max: number; min: number; icon: string }[];
    source: string;
}
export interface CryptoAnswer {
    type: "crypto";
    coin: string;
    to: string;
    amount: number;
    price: number;
    value: number;
    change: number | null;
    source: string;
}
export interface WikiAnswer {
    type: "wiki";
    title: string;
    desc: string;
    extract: string;
    url?: string;
    thumb: string | null;
    source: string;
}
export interface TextAnswer {
    type: "text";
    label: string;
    value: string;
    source: string;
}
export interface DictAnswer {
    type: "dict";
    word: string;
    lang: string;
    entries: { pos: string; defs: string[] }[];
    url: string;
    source: string;
}
export interface PkgAnswer {
    type: "pkg";
    reg: "npm" | "pypi" | "crates";
    name: string;
    version: string;
    desc: string;
    license: string;
    home: string;
    url: string;
    install: string;
}
export type AnyAnswer =
    | LocalAnswer
    | TextAnswer
    | CurrencyAnswer
    | WeatherAnswer
    | CryptoAnswer
    | WikiAnswer
    | DictAnswer
    | PkgAnswer;

function CopyBtn({ text }: { text: string }) {
    const [ok, setOk] = useState(false);
    return (
        <button
            type="button"
            aria-label={T("Kopyala")}
            title={T("Kopyala")}
            onClick={() => {
                navigator.clipboard?.writeText(text).then(() => {
                    setOk(true);
                    setTimeout(() => setOk(false), 1200);
                });
            }}
            className="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
            {ok ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        </button>
    );
}

const ICON = {
    pkg: Package,
    tool: Wrench,
    dict: Languages,
    calc: Calculator,
    unit: ArrowRightLeft,
    time: Clock,
    currency: Coins,
    weather: CloudSun,
    crypto: Bitcoin,
    wiki: BookOpen,
    text: Hash,
};

export default function AnswerCard({
    a,
    href,
    newTab,
}: {
    a: AnyAnswer;
    href: (u: string) => string;
    newTab: boolean;
}) {
    const link = { target: newTab ? "_blank" : undefined, rel: "noopener noreferrer nofollow" };
    const Icon = ICON[a.type];
    let top = "",
        big = "",
        foot = "";
    if (a.type === "calc") {
        top = a.expr + " =";
        big = a.value;
        foot = T("Hesap makinesi · tarayıcında hesaplandı");
    }
    if (a.type === "unit") {
        top = `${fmt(a.amount)} ${a.from} =`;
        big = `${fmt(+a.value.toPrecision(10))} ${a.to}`;
        foot = T("Birim dönüştürme · tarayıcında hesaplandı");
    }
    if (a.type === "time") {
        top = T("{place} için yerel saat", { place: a.label });
        big = a.time;
        foot = a.date;
    }
    if (a.type === "weather") {
        const day = (d: string) =>
            new Date(d + "T12:00:00").toLocaleDateString(locale(), { weekday: "short" });
        return (
            <div className="mb-6 rounded-3xl bg-(--seg) p-5">
                <p className="text-sm text-muted-foreground">{a.place}</p>
                <div className="mt-1 flex items-center gap-4">
                    <span className="text-5xl" aria-hidden>
                        {a.icon}
                    </span>
                    <div>
                        <p className="text-4xl font-semibold tracking-tight">{a.temp}°C</p>
                        <p className="text-sm text-muted-foreground">
                            {a.desc} ·{" "}
                            {T("hissedilen {n}° · nem %{h} · rüzgâr {w} km/s", {
                                n: a.feels,
                                h: a.humidity,
                                w: a.wind,
                            })}
                        </p>
                    </div>
                </div>
                <ol className="mt-4 grid grid-cols-5 gap-1 text-center text-sm">
                    {a.days.map((d, i) => (
                        <li key={d.date} className="rounded-lg py-2 hover:bg-accent/50">
                            <p className="text-xs text-muted-foreground">
                                {i === 0 ? T("Bugün") : day(d.date)}
                            </p>
                            <p className="my-1 text-xl" aria-hidden>
                                {d.icon}
                            </p>
                            <p>
                                <b>{d.max}°</b> <span className="text-muted-foreground">{d.min}°</span>
                            </p>
                        </li>
                    ))}
                </ol>
            </div>
        );
    }
    if (a.type === "tool") {
        return (
            <section className="mb-2 rounded-3xl bg-(--seg) p-5" aria-label={T("Anlık cevap")}>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Icon className="size-4 text-brand" />
                    {T(a.label)}
                    {a.input && <span className="truncate font-mono text-xs">· {a.input}</span>}
                </div>
                <div className="mt-1 flex items-start gap-3">
                    {a.swatch && (
                        <span
                            className="mt-1 size-9 shrink-0 rounded-lg border"
                            style={{ background: a.swatch }}
                            aria-hidden
                        />
                    )}
                    <div
                        className={`min-w-0 flex-1 break-all font-semibold tracking-tight ${a.value.length > 24 ? "font-mono text-lg" : "text-3xl"}`}
                    >
                        {a.value}
                    </div>
                    <CopyBtn text={a.value} />
                </div>
                {a.rows && (
                    <dl className="mt-3 divide-y divide-border/70 border-t border-border/70 text-sm">
                        {a.rows.map(([k, v]) => (
                            <div key={k} className="flex items-center gap-3 py-1.5">
                                <dt className="w-32 shrink-0 text-muted-foreground">{T(k)}</dt>
                                <dd className="min-w-0 flex-1 truncate font-mono text-[13px]">{v}</dd>
                                <CopyBtn text={v} />
                            </div>
                        ))}
                    </dl>
                )}
                <div className="mt-2 text-xs text-muted-foreground">{T("Tarayıcında hesaplandı")}</div>
            </section>
        );
    }
    if (a.type === "pkg") {
        const reg = { npm: "npm", pypi: "PyPI", crates: "crates.io" }[a.reg];
        return (
            <section className="mb-2 rounded-3xl bg-(--seg) p-5" aria-label={T("Paket")}>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Icon className="size-4 text-brand" />
                    {reg}
                </div>
                <h2 className="mt-1 flex items-baseline gap-2 text-2xl font-medium [overflow-wrap:anywhere]">
                    {a.name}
                    <span className="font-mono text-sm text-muted-foreground">{a.version}</span>
                </h2>
                {a.desc && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{a.desc}</p>}
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-muted px-3 py-2 font-mono text-[13px] dark:bg-white/[0.07]">
                    <span className="min-w-0 flex-1 truncate">{a.install}</span>
                    <CopyBtn text={a.install} />
                </div>
                <p className="mt-3 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    {a.license && (
                        <span>
                            {T("Lisans")}: {a.license}
                        </span>
                    )}
                    <a className="underline" href={href(a.url)} {...link}>
                        {reg}
                    </a>
                    {a.home && (
                        <a className="underline" href={href(a.home)} {...link}>
                            {T("Ana sayfa")}
                        </a>
                    )}
                </p>
            </section>
        );
    }
    if (a.type === "dict") {
        return (
            <section className="mb-2 rounded-3xl bg-(--seg) p-5" aria-label={T("Sözlük")}>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Icon className="size-4 text-brand" />
                    {T("Sözlük")}
                </div>
                <h2 className="mt-1 text-2xl font-medium">{a.word}</h2>
                {a.entries.slice(0, 3).map((e) => (
                    <div key={e.pos} className="mt-3">
                        <p className="text-xs text-muted-foreground">{e.pos}</p>
                        <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm leading-relaxed">
                            {e.defs.slice(0, 4).map((d) => (
                                <li key={d}>{d}</li>
                            ))}
                        </ol>
                    </div>
                ))}
                <p className="mt-3 text-[13.5px]">
                    <a className="text-link hover:underline" href={href(a.url)} {...link}>
                        {a.source}
                    </a>
                </p>
            </section>
        );
    }
    if (a.type === "wiki") {
        return (
            <section className="mb-6 flex gap-4 rounded-3xl bg-(--seg) p-5" aria-label={T("Bilgi kartı")}>
                {a.thumb && (
                    <img
                        src={a.thumb}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="size-24 shrink-0 rounded-xl object-cover"
                    />
                )}
                <div className="min-w-0">
                    <h2 className="text-xl font-semibold">{a.title}</h2>
                    {a.desc && <p className="text-sm text-muted-foreground">{a.desc}</p>}
                    <p className="mt-2 text-sm leading-relaxed">{a.extract}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                        {a.url && (
                            <a
                                className="text-[13.5px] text-link hover:underline"
                                href={href(a.url)}
                                {...link}
                            >
                                {a.source}
                            </a>
                        )}
                    </p>
                </div>
            </section>
        );
    }
    if (a.type === "crypto") {
        top = `${fmt(a.amount)} ${a.coin} =`;
        big = `${fmt(+a.value.toFixed(2))} ${a.to}`;
        foot =
            `1 ${a.coin} = ${fmt(a.price)} ${a.to}` +
            (a.change != null ? ` · ${T("24s")} ${a.change > 0 ? "+" : ""}${a.change}%` : "");
    }
    if (a.type === "text") {
        top = a.label;
        big = a.value;
    }
    if (a.type === "currency") {
        top = `${fmt(a.amount)} ${a.from} =`;
        big = `${fmt(+a.value.toFixed(2))} ${a.to}`;
        foot = `1 ${a.from} = ${fmt(a.rate)} ${a.to} · ${a.date}`;
    }
    return (
        <section className="mb-2 rounded-3xl bg-(--seg) p-5" aria-label={T("Anlık cevap")}>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Icon className="size-4 text-brand" />
                {top}
            </div>
            <div
                className={`mt-1 break-all font-semibold tracking-tight tabular-nums ${big.length > 24 ? "font-mono text-lg" : "text-4xl"}`}
            >
                {big}
            </div>
            {foot && <div className="mt-2 text-xs text-muted-foreground">{foot}</div>}
        </section>
    );
}
