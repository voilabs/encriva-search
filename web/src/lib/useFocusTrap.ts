import { useEffect, type RefObject } from "react";

const FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * While `open`: Tab and Shift+Tab cycle inside `ref` (when `trap`), and on close focus goes back
 * to whatever had it before opening. Non-modal panels pass trap = false and only get the return.
 */
export function useFocusTrap(open: boolean, ref: RefObject<HTMLElement | null>, trap = true) {
    useEffect(() => {
        if (!open) return;
        const opener = document.activeElement as HTMLElement | null;
        const onKey = (e: KeyboardEvent) => {
            if (!trap || e.key !== "Tab" || !ref.current) return;
            const els = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
                (el) => el.offsetParent !== null,
            );
            if (!els.length) return;
            const first = els[0],
                last = els[els.length - 1];
            if (!ref.current.contains(document.activeElement)) {
                e.preventDefault();
                first.focus();
            } else if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("keydown", onKey);
            if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
        };
    }, [open, trap]);
}
