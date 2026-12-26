import type { Leg } from "@/lib/directions";

/** What a line is drawn in when its operator gives it no colour, by kind. All carry white text. */
export const LEG_HUE: Record<Leg["kind"], string> = {
    walk: "#8e959c",
    bus: "#2a6fd6",
    metro: "#c0392f",
    tram: "#2c7d46",
    rail: "#7a4fc4",
    ferry: "#0d7490",
    cable: "#a35a12",
    plane: "#4b5563",
    other: "#4b5563",
};
