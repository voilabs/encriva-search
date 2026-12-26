// The surface of the info panel, the answer boxes and (kit) the results: borderless tinted pieces in a stack.
// Tint, gap, and inner corners come from the chosen look ([data-layout] in global.css), outer corners from the radius setting.
const SHAPE =
    "look-stack flex flex-col gap-(--seg-gap) [&>*]:rounded-(--seg-in) [&>*:first-child]:rounded-t-3xl [&>*:last-child]:rounded-b-3xl";
export const STACK = SHAPE;
export const SEG = "bg-(--seg)";
export const SEG_HOVER = "transition-colors hover:bg-(--seg-hover)";
/** A stack that tints its own children: results, news rows. */
export const PIECES = `${SHAPE} [&>*]:bg-(--seg)`;
/** A round, tinted control in the bars. */
export const ROUND = "bg-(--ctl) transition-colors hover:bg-(--ctl-hover)";
// Site icons: a full circle, the picture edge to edge (half a pixel keeps its rim off the page).
export const ICON = "relative grid shrink-0 place-items-center overflow-hidden rounded-(--icon-r)";
export const ICON_ON = "bg-white p-[0.5px]";
export const ICON_IMG = "size-full rounded-(--icon-r) object-cover";
/** Text fields: a pill a step lighter than its surface, with a hairline. On focus only the hairline takes the accent. */
const INK =
    "min-w-0 bg-background text-sm text-foreground caret-brand outline-none ring-1 ring-inset ring-foreground/[0.13] transition-[background-color,box-shadow] placeholder:font-sans placeholder:text-muted-foreground/85 hover:ring-foreground/[0.24] focus:ring-[1.5px] focus:ring-brand/75 disabled:cursor-not-allowed disabled:bg-transparent disabled:ring-foreground/[0.08] dark:bg-white/[0.07] dark:ring-white/[0.1] dark:hover:bg-white/[0.1] dark:hover:ring-white/[0.16] dark:focus:bg-white/[0.05] dark:focus:ring-brand/75 dark:disabled:bg-transparent dark:disabled:ring-white/[0.07]";
export const FIELD = `${INK} h-10 rounded-full px-4`;
/** Text areas and code boxes: the same surface with soft corners. */
export const AREA = `${INK} block w-full resize-y rounded-2xl px-4 py-3 font-mono text-[13px] leading-relaxed`;
