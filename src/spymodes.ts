// Which SpyView modes the operator allows (.env). Switching a mode off is enforced here on the
// server: the routes refuse it, and every page of ours stops linking to it.
//   ENC_SPY_PRIVATE / ENC_SPY_READER / ENC_SPY_LIVE = true|false   the three modes
//   ENC_SPY_SOUND=false    no sound in the live view
//   ENC_SPY_DIRECT=false   no "visit site" links: results never open outside SpyView
//   ENC_SPY_MODE=private|reader|live   the mode a result opens in until the user picks another
//   ENC_LIVE_MAX_MIN=20    longest live session in minutes
export const MODES = ['private', 'reader', 'live'] as const;
export type SpyMode = (typeof MODES)[number];
const off = (v: unknown) => /^(false|off|no|0)$/i.test(String(v ?? '').trim());

const isMode = (m: string): m is SpyMode => (MODES as readonly string[]).includes(m);

export function loadSpy(env: Record<string, string | undefined> = process.env) {
    const allowed: Record<SpyMode, boolean> = {
        private: !off(env.ENC_SPY_PRIVATE),
        reader: !off(env.ENC_SPY_READER),
        live: !!env.RENDER_URL && !off(env.ENC_SPY_LIVE),
    };
    const want = String(env.ENC_SPY_MODE ?? '')
        .trim()
        .toLowerCase();
    const any = MODES.some((m) => allowed[m]);
    // The first allowed mode stands in for a disabled one; the operator's choice goes first.
    const order = [want, 'private', 'live', 'reader'].filter((m): m is SpyMode => isMode(m) && allowed[m]);
    return {
        ...allowed,
        any,
        sound: !off(env.ENC_SPY_SOUND),
        direct: !any || !off(env.ENC_SPY_DIRECT), // with every mode off, a direct link is all that is left
        pinned: isMode(want) && allowed[want] ? want : null,
        maxMin: Math.max(1, Math.min(240, Math.round(Number(env.ENC_LIVE_MAX_MIN)) || 20)),
        /** The wanted mode when allowed, else its stand-in, or null when all are off. */
        pick: (m: string): SpyMode | null => (isMode(m) && allowed[m] ? m : (order[0] ?? null)),
    };
}

export const SPY = loadSpy();
/** Address of a sealed token in a mode. */
export const modePath = (tok: string, lang?: string, mode?: string) => {
    const p = [lang && lang !== 'tr' && `l=${lang}`, mode === 'reader' && 'r=1'].filter(Boolean).join('&');
    return `/spyview/${mode === 'live' ? 'live/' : ''}${tok}${p ? '?' + p : ''}`;
};
