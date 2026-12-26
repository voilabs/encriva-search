declare module "react-ink" {
    import type { ComponentType, CSSProperties } from "react";
    const Ink: ComponentType<{
        background?: boolean;
        className?: string;
        duration?: number;
        opacity?: number;
        radius?: number;
        recenter?: boolean;
        hasTouch?: boolean;
        style?: CSSProperties;
    }>;
    export default Ink;
}
