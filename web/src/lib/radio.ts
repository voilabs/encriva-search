import type { KeyboardEvent } from "react";

/**
 * Keyboard for a role="radiogroup" of buttons, as native radios behave: the arrow keys move the
 * selection and focus together, Home and End jump to the ends. Pair it with a roving tabindex
 * (0 on the checked radio, -1 on the others) so Tab enters and leaves the group in one step.
 */
export function onRadioKey<V>(
    e: KeyboardEvent<HTMLElement>,
    ids: readonly V[],
    value: V,
    pick: (v: V) => void,
) {
    const n = ids.length,
        i = Math.max(0, ids.indexOf(value));
    const next =
        e.key === "ArrowRight" || e.key === "ArrowDown"
            ? (i + 1) % n
            : e.key === "ArrowLeft" || e.key === "ArrowUp"
              ? (i - 1 + n) % n
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? n - 1
                  : -1;
    if (next < 0) return;
    e.preventDefault();
    pick(ids[next]);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
}
