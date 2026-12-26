import { cn } from "@/lib/utils";

/** The one switch of the app, after the iOS one: filled track (the accent, a touch deeper and more vivid), white
 *  knob that stretches while pressed. */
export function Toggle({
    on,
    onChange,
    label,
    small,
}: {
    small?: boolean;
    on: boolean;
    onChange: (v: boolean) => void;
    label: string;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={label}
            onClick={() => onChange(!on)}
            className={cn(
                "group/t relative block shrink-0 rounded-full transition-colors duration-300 after:absolute after:-inset-2 after:content-['']",
                small ? "h-[22px] w-[37px]" : "h-[29px] w-[49px]",
                on ? "bg-brand-vivid" : "bg-foreground/[0.16]",
            )}
        >
            <span
                className={cn(
                    "absolute left-0.5 top-0.5 rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.18),0_0_1px_rgb(0_0_0/0.2)] transition-[translate,width] duration-300 ease-[var(--ease-out-soft)]",
                    small
                        ? "h-[18px] w-[18px] group-active/t:w-[21px]"
                        : "h-[25px] w-[25px] group-active/t:w-[30px]",
                    on &&
                        (small
                            ? "translate-x-[15px] group-active/t:translate-x-[12px]"
                            : "translate-x-5 group-active/t:translate-x-[15px]"),
                )}
            />
        </button>
    );
}
