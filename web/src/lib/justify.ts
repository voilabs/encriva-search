// Rows of pictures that keep their own shape and fill the width exactly.
export interface Row {
    from: number;
    to: number;
    h: number;
}

export const clampRatio = (r: number) => Math.min(2.6, Math.max(0.56, r || 1.4));

/** Splits pictures (as width / height ratios) into rows about `target` pixels high. */
export function justify(ratios: number[], width: number, target: number, gap: number): Row[] {
    const rows: Row[] = [];
    let from = 0,
        sum = 0;
    for (let i = 0; i < ratios.length; i++) {
        sum += clampRatio(ratios[i]);
        const h = (width - gap * (i - from)) / sum;
        if (h <= target) {
            rows.push({ from, to: i + 1, h });
            from = i + 1;
            sum = 0;
        }
    }
    // The last row keeps the usual height instead of being stretched.
    if (from < ratios.length) rows.push({ from, to: ratios.length, h: target });
    return rows;
}
