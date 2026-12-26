import { ArrowUpLeft, History, TrendingUp, X } from "lucide-react";
import { T } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Trend } from "@/lib/search";
import { Thumb } from "./Thumb";

/** What the search box shows before anything is typed: recent searches and the country's trends.
 *  `sel` counts through both lists, recent ones first, as the arrow keys do. `trends` null = loading, `rows` of them are expected. */
export function SearchIdle({
    recent,
    trends,
    rows,
    sel,
    setSel,
    onPick,
    onFill,
    onRemove,
    onClear,
}: {
    recent: string[];
    trends: Trend[] | null;
    rows: number;
    sel: number;
    setSel: (i: number) => void;
    onPick: (q: string) => void;
    onFill: (q: string) => void;
    onRemove: (q: string) => void;
    onClear: () => void;
}) {
    const row = (i: number) => ({
        id: `sug-${i}`,
        role: "option",
        "aria-selected": i === sel,
        "data-pill": true,
        onMouseEnter: () => setSel(i),
        className: cn(
            "group/s flex h-10 cursor-pointer pointer-coarse:h-11 items-center gap-3 rounded-2xl pl-1.5 pr-2 text-[15px] pointer-coarse:pl-2 transition-colors",
            i === sel ? "bg-accent dark:bg-white/[0.09]" : "hover:bg-accent/60",
        ),
    });
    const act =
        "grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-[color,background-color,opacity] hover:bg-background hover:text-foreground";
    const head = "flex h-9 items-center gap-2 pl-3 pr-1 text-[13px] font-medium text-muted-foreground";
    // The box keeps the focus: every button works on mousedown and never takes it.
    const hold = (f: () => void) => (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        f();
    };
    const showTrends = !trends || trends.length > 0;
    return (
        <div>
            <div id="sugs" role="listbox" aria-label={T("Öneriler")} className="flex flex-col gap-1.5">
                {recent.length > 0 && (
                    <div role="group" aria-label={T("Son aramalar")} className="min-w-0">
                        <div role="presentation" className={head}>
                            <span>{T("Son aramalar")}</span>
                            <button
                                type="button"
                                tabIndex={-1}
                                onMouseDown={hold(onClear)}
                                className="ml-auto h-8 rounded-lg px-2 font-normal transition-colors hover:bg-accent hover:text-foreground"
                            >
                                {T("Temizle")}
                            </button>
                        </div>
                        {recent.map((q, i) => (
                            <div key={q} {...row(i)} onMouseDown={hold(() => onPick(q))}>
                                <History className="mx-1.5 size-4 shrink-0 text-muted-foreground" />
                                <span className="min-w-0 flex-1 truncate">{q}</span>
                                <button
                                    type="button"
                                    tabIndex={-1}
                                    aria-label={T("“{q}” geçmişten sil", { q })}
                                    onMouseDown={hold(() => onRemove(q))}
                                    className={cn(
                                        act,
                                        i === sel
                                            ? "opacity-100"
                                            : "opacity-0 group-hover/s:opacity-100 pointer-coarse:opacity-100",
                                    )}
                                >
                                    <X className="size-4" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
                {showTrends && (
                    <div
                        role="group"
                        aria-label={T("Trend aramalar")}
                        aria-busy={!trends}
                        className="min-w-0"
                    >
                        <div role="presentation" className={head}>
                            <TrendingUp className="size-4" />
                            <span>{T("Trend aramalar")}</span>
                        </div>
                        <div role="presentation">
                            {trends
                                ? trends.map((t, k) => {
                                      const i = recent.length + k;
                                      return (
                                          <div key={t.q} {...row(i)} onMouseDown={hold(() => onPick(t.q))}>
                                              <Thumb src={t.img} className="size-7 rounded-lg" />
                                              <span className="min-w-0 flex-1 truncate">{t.q}</span>
                                              {t.n && i !== sel && (
                                                  <span
                                                      className="shrink-0 pr-1 text-[12px] tabular-nums text-muted-foreground"
                                                      title={T("{n} arama", { n: t.n })}
                                                  >
                                                      {t.n}
                                                  </span>
                                              )}
                                              {i === sel && (
                                                  <button
                                                      type="button"
                                                      tabIndex={-1}
                                                      aria-label={T("“{q}” kutuya al", { q: t.q })}
                                                      title={T("Kutuya al")}
                                                      onMouseDown={hold(() => onFill(t.q + " "))}
                                                      className={act}
                                                  >
                                                      <ArrowUpLeft className="size-4" />
                                                  </button>
                                              )}
                                          </div>
                                      );
                                  })
                                : [...Array(rows)].map((_, i) => (
                                      <div
                                          key={i}
                                          aria-hidden
                                          className="flex h-10 items-center gap-3 pl-1.5 pr-3 pointer-coarse:h-11 pointer-coarse:pl-2"
                                      >
                                          <span className="size-7 rounded-lg bg-muted" />
                                          <span
                                              className="h-3 rounded-full bg-muted"
                                              style={{ width: `${62 - (i % 3) * 14}%` }}
                                          />
                                      </div>
                                  ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
