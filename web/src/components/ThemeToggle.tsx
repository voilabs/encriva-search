import { Monitor, Moon, Palette, Sun } from "lucide-react";
import { motion } from "motion/react";
import { useId } from "react";
import { cn } from "@/lib/utils";
import type { Settings } from "@/lib/settings";
import { T, TX } from "@/lib/i18n";
import { readyTheme } from "@/lib/themes";
import { onRadioKey } from "@/lib/radio";

const OPTS = [
    { id: "light", label: TX("Açık tema"), icon: Sun },
    { id: "system", label: TX("Sistem teması"), icon: Monitor },
    { id: "dark", label: TX("Koyu tema"), icon: Moon },
] as const;

/** Pill switch: light / system / dark, plus the ready-made theme in use. Stored in settings (localStorage only). */
export default function ThemeToggle({
    value,
    onChange,
    className,
}: {
    value: Settings["theme"];
    onChange: (t: Settings["theme"]) => void;
    className?: string;
}) {
    const uid = useId();
    // A ready-made theme is on: it gets its own place, so the switch still shows what is active.
    const own = value === "custom" ? { id: value, label: TX("Kendi teman") } : readyTheme(value);
    const opts = [...OPTS, ...(own ? [{ id: own.id, label: own.label, icon: Palette }] : [])];
    return (
        <div
            role="radiogroup"
            aria-label={T("Tema")}
            onKeyDown={(e) =>
                onRadioKey(
                    e,
                    opts.map((o) => o.id),
                    value,
                    onChange,
                )
            }
            className={cn("inline-flex items-center gap-0.5 rounded-(--ctl-r) bg-(--ctl) p-1", className)}
        >
            {opts.map(({ id, label, icon: Icon }) => (
                <button
                    key={id}
                    role="radio"
                    aria-checked={value === id}
                    tabIndex={value === id ? 0 : -1}
                    aria-label={T(label)}
                    title={T(label)}
                    onClick={() => onChange(id)}
                    className={cn(
                        "relative grid size-8 place-items-center rounded-(--ctl-in) transition-colors pointer-coarse:size-9",
                        value === id ? "text-(--vivid-ink)" : "text-muted-foreground hover:text-foreground",
                    )}
                >
                    {value === id && (
                        <motion.span
                            layoutId={"theme-pill" + uid}
                            className="absolute inset-0 rounded-(--ctl-in) bg-brand-vivid"
                            transition={{ type: "spring", stiffness: 520, damping: 36 }}
                        />
                    )}
                    <motion.span
                        key={value === id ? "on" : "off"}
                        className="relative"
                        initial={value === id ? { rotate: -60, scale: 0.6 } : false}
                        animate={{ rotate: 0, scale: 1 }}
                        transition={{ type: "spring", stiffness: 400, damping: 20 }}
                    >
                        <Icon className="size-3.5" />
                    </motion.span>
                </button>
            ))}
        </div>
    );
}
