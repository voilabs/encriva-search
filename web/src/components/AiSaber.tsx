// The saber of light that runs around the home search box in AI mode. Drawn as dashes on the box's own outline
// (an SVG rect with the box's corners, pathLength 100), so it moves at one speed along the whole edge: a conic
// gradient turns by angle, which on a wide pill sweeps the long sides and jumps across the ends.
// Several dashes share one head and grow longer and fainter behind it, which makes the tail fade.
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const STEPS = 9;
const TAIL = 24; // length of the whole saber, in percent of the outline
// From the tail end to the head: deep tone, the accent, the light tone, then a near-white tip.
const LAYERS = Array.from({ length: STEPS }, (_, i) => {
    const t = i / (STEPS - 1); // 0 = longest, faintest; 1 = the tip
    const color =
        t < 0.5
            ? `color-mix(in oklab, var(--ai-mid) ${Math.round(t * 200)}%, var(--ai-deep))`
            : t < 0.9
              ? `color-mix(in oklab, var(--ai-light) ${Math.round(((t - 0.5) / 0.4) * 100)}%, var(--ai-mid))`
              : "color-mix(in oklab, var(--ai-light) 45%, white)";
    return { len: +(TAIL * (1 - t) + 2).toFixed(2), color, opacity: +(0.22 + 0.78 * t ** 0.8).toFixed(2) };
});

function Layers({ w, h, r }: { w: number; h: number; r: number }) {
    return LAYERS.map((l, i) => (
        <rect
            key={i}
            x={1}
            y={1}
            width={w + 2}
            height={h + 2}
            rx={r}
            ry={r}
            pathLength={100}
            fill="none"
            className="ai-saber-dash"
            strokeWidth={2}
            strokeLinecap="round"
            style={{
                stroke: l.color,
                strokeOpacity: l.opacity,
                strokeDasharray: `${l.len} ${100 - l.len}`,
                ["--l" as string]: l.len,
            }}
        />
    ));
}

export function AiSaber({ still }: { still?: boolean }) {
    const ref = useRef<SVGSVGElement>(null);
    const [box, setBox] = useState<{ w: number; h: number; r: number } | null>(null);
    useLayoutEffect(() => {
        const el = ref.current?.parentElement;
        if (!el) return;
        const measure = () => {
            const w = el.offsetWidth,
                h = el.offsetHeight;
            const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2) + 1; // the line sits 1px outside
            setBox((b) => (b && b.w === w && b.h === h && b.r === r ? b : { w, h, r }));
        };
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    const size = box ? { width: box.w + 4, height: box.h + 4 } : undefined;
    return (
        <>
            {/* The glow lies behind the box (opaque in this state); the line lies on its edge. */}
            <svg aria-hidden className={cn("ai-saber ai-saber-glow", still && "ai-saber-still")} style={size}>
                {box && <Layers {...box} />}
            </svg>
            <svg ref={ref} aria-hidden className={cn("ai-saber", still && "ai-saber-still")} style={size}>
                {box && <Layers {...box} />}
            </svg>
        </>
    );
}
