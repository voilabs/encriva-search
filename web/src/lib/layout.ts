import { createContext, useContext } from "react";
/** Looks of the home and results pages. Surfaces follow [data-layout] on <html> (styles/global.css); what differs in
 *  structure is chosen in the components with useBy(). The settings page keeps its own shape. */
export const LAYOUTS = ["classic", "kit"] as const;
export type Layout = (typeof LAYOUTS)[number];
export const isLayout = (x: unknown): x is Layout => (LAYOUTS as readonly unknown[]).includes(x);
export const LayoutCtx = createContext<Layout>("classic");
/** by(classic, kit): the value for the look on screen. */
export type By = <T>(classic: T, kit: T) => T;
export const pickBy =
    (l: Layout): By =>
    (classic, kit) =>
        l === "classic" ? classic : kit;
export const useBy = (): By => pickBy(useContext(LayoutCtx));
