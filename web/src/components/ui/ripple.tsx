import Ink from "react-ink";
import { useReducedMotionConfig } from "motion/react";

// react-ink picks touch or mouse once, and would ignore the mouse on laptops with a touch screen.
const touch = typeof window !== "undefined" && matchMedia("(pointer: coarse)").matches;

/** A ripple where the parent was pressed. The parent must be positioned; corners are inherited. */
export function Ripple() {
    return useReducedMotionConfig() ? null : (
        <Ink background={false} opacity={0.16} duration={700} hasTouch={touch} />
    );
}
