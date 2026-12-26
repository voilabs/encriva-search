// The settings variables were called OSE_* before they became ENC_*. An old .env keeps working: each OSE_x
// that has no ENC_x is copied over, before any other module reads the environment (server.ts imports this first).
const old = Object.keys(process.env).filter((k) => k.startsWith('OSE_') && k !== 'OSE_WORKER');
for (const k of old) {
    const to = 'ENC_' + k.slice(4);
    if (process.env[to] === undefined) process.env[to] = process.env[k];
}
if (old.length)
    console.warn(
        `  ! .env: ${old.length} OSE_* variable(s) read as ENC_*; rename them (OSE_ → ENC_), the old names will stop working.`,
    );
