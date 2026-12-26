// Interface translations: collects every T("…") / TX("…") / TN("…") key from src and reports, per
// language in src/i18n, the keys that are missing or no longer used.
//   bun scripts/i18n.mjs          report
//   bun scripts/i18n.mjs --keys   print all keys as JSON (Turkish source texts)
//   bun scripts/i18n.mjs --prune  drop unused keys from the dictionaries
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const files = (d) =>
    readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? files(p) : /\.(tsx?|astro)$/.test(f) ? [p] : [];
    });
const keys = new Set();
for (const f of files(SRC)) {
    if (f.endsWith("i18n.ts")) continue;
    for (const m of readFileSync(f, "utf8").matchAll(/\b(?:T|TX|TN)\(\s*"((?:[^"\\]|\\.)*)"/g))
        keys.add(JSON.parse(`"${m[1]}"`));
}
const all = [...keys].sort((a, b) => a.localeCompare(b, "tr"));
if (process.argv.includes("--keys")) {
    console.log(JSON.stringify(all, null, 1));
    process.exit(0);
}
const dir = join(SRC, "i18n");
let bad = 0;
for (const f of readdirSync(dir)
    .filter((x) => x.endsWith(".json"))
    .sort()) {
    const d = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const missing = all.filter((k) => !(k in d)),
        unused = Object.keys(d).filter((k) => !keys.has(k));
    // a translation must keep every {placeholder} of its key
    const holes = all.filter((k) => k in d && (k.match(/\{\w+\}/g) ?? []).some((p) => !d[k].includes(p)));
    console.log(
        `${f.padEnd(8)} ${all.length - missing.length}/${all.length}${missing.length ? `  missing ${missing.length}` : ""}${unused.length ? `  unused ${unused.length}` : ""}${holes.length ? `  placeholder ${holes.length}` : ""}`,
    );
    for (const k of [...missing, ...holes].slice(0, 5)) console.log("   ·", k);
    if (process.argv.includes("--prune") && unused.length) {
        for (const k of unused) delete d[k];
        writeFileSync(join(dir, f), JSON.stringify(d, null, 1) + "\n");
    }
    bad += missing.length + holes.length;
}
process.exitCode = bad ? 1 : 0;
