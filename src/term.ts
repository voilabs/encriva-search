// What the server writes to the terminal. Never anything about a search or a visitor.
import { NAME, VERSION } from './brand.js';

const env = process.env;
const color = !env.NO_COLOR && (env.FORCE_COLOR ? env.FORCE_COLOR !== '0' : !!process.stdout.isTTY);
const sgr =
    (a: number | string, b = 39) =>
    (s: unknown) =>
        color ? `\x1b[${a}m${s}\x1b[${b}m` : String(s);
export const paint = {
    brand: sgr('38;2;241;90;39'),
    bold: sgr(1, 22),
    dim: sgr(2, 22),
    green: sgr(32),
    yellow: sgr(33),
    red: sgr(31),
    link: sgr(4, 24),
};

// Turkish unless the operator chose another interface language (ENC_UI).
const tr = /^tr/i.test(env.ENC_UI || 'tr');
/** The text in the operator's language. */
export const say = (turkish: string, english: string) => (tr ? turkish : english);

// "Encriva" with its dots in the brand colour, whatever the name becomes.
export const title = () =>
    `${paint.brand('●')} ${NAME.split('.')
        .map((p) => paint.bold(p))
        .join(paint.brand('.'))} ${paint.dim(VERSION)}`;

const out = (s = '') => console.log(s ? '  ' + s : '');
export const step = {
    ok: (s: string, note = '') => out(`${paint.green('✓')} ${s}${note && ' ' + paint.dim(note)}`),
    fail: (s: string, hint = '') => {
        out(`${paint.red('✗')} ${s}`);
        if (hint) out(`  ${paint.dim(hint)}`);
    },
};

// Warnings from modules that load before the banner wait for it, so they stand under it.
let waiting: [string, string][] | null = [];
export function warn(s: string, hint = ''): void {
    if (waiting) waiting.push([s, hint]);
    else {
        out(`${paint.yellow('!')} ${s}`);
        if (hint) out(`  ${paint.dim(hint)}`);
    }
}
function flush() {
    const w = waiting || [];
    waiting = null;
    for (const [s, h] of w) warn(s, h);
    return w.length;
}
process.on('exit', flush); // a start that never got to the banner still shows them

/** rows: [label, value, note?]; empty entries are left out. */
export type BannerRow = [label: string, value: string, note?: string];
export function banner(all: (BannerRow | false | null | undefined | '')[], ms?: number) {
    const rows = all.filter((r): r is BannerRow => !!r);
    const w = Math.max(...rows.map(([l]) => l.length));
    out();
    out(title());
    out();
    for (const [l, v, note] of rows)
        out(`${paint.dim(l.padEnd(w + 3))}${v}${note ? '  ' + paint.dim(note) : ''}`);
    out();
    if (flush()) out();
    step.ok(say('Hazır', 'Ready'), ms ? `${Math.round(ms)} ms` : '');
    out();
}
