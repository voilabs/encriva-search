import { Suspense, lazy, type ComponentProps, type ComponentType } from "react";

/** A component whose code loads the first time it is drawn, with its own empty Suspense boundary, so a page
 *  carries only the parts it shows. `load` is the dynamic import; call it early to fetch the code ahead. */
export function part<C extends ComponentType<any>>(load: () => Promise<{ default: C }>): C {
    const L = lazy(load);
    const P = (p: ComponentProps<C>) => (
        <Suspense fallback={null}>
            <L {...p} />
        </Suspense>
    );
    return P as unknown as C;
}
