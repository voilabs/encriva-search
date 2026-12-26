// bun scripts/og.ts: draws the share image (web/public/og/banner.png, 1200x630) with a headless Chrome or Edge
// (CHROME=path to pick one). It is the README banner (.github/assets/banner.png) at the size link previews use,
// with no words, so one picture serves every language. web/public/og.png is a copy, for links to the old address.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dir, '..'),
    pub = join(root, 'web', 'public'),
    out = join(pub, 'og');
const chrome = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
].find((p) => p && Bun.file(p).size > 0);
if (!chrome) throw new Error('No Chrome or Edge found: set CHROME to its path.');

const logo = pathToFileURL(join(pub, 'logo.svg')).href;
const page = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{display:flex;background:#f7f7f5}
.l{width:650px;display:flex;align-items:center;padding-left:84px;box-sizing:border-box}
.l img{width:460px;display:block}
.r{flex:1;position:relative;overflow:hidden;background:#12A594}
.r svg{position:absolute;inset:0}
</style></head><body>
<div class="l"><img src="${logo}" alt=""></div>
<div class="r"><svg width="550" height="630" viewBox="0 0 550 630">
<defs><pattern id="d" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.8" fill="#c6efe6" opacity=".75"/></pattern></defs>
<rect x="330" y="0" width="220" height="240" fill="url(#d)"/>
<circle cx="0" cy="630" r="560" fill="#c6efe6"/>
<circle cx="0" cy="630" r="455" fill="#12A594"/>
<circle cx="0" cy="630" r="300" fill="#0b6b5f"/>
<path d="M550 380 Q470 600 300 630 L550 630Z" fill="#0b6b5f"/>
</svg></div></body></html>`;

mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'encriva-og-'));
try {
    const html = join(work, 'banner.html'),
        png = join(out, 'banner.png');
    writeFileSync(html, page);
    const run = Bun.spawnSync(
        [
            chrome,
            '--headless=new',
            '--disable-gpu',
            '--hide-scrollbars',
            '--no-first-run',
            `--user-data-dir=${join(work, 'profile')}`,
            '--allow-file-access-from-files',
            '--force-device-scale-factor=1',
            '--window-size=1200,630',
            '--virtual-time-budget=3000',
            `--screenshot=${png}`,
            pathToFileURL(html).href,
        ],
        { stdout: 'ignore', stderr: 'ignore' },
    );
    if (!Bun.file(png).size) throw new Error(`no picture (exit ${run.exitCode})`);
    console.log(`og/banner.png  ${Bun.file(png).size} bytes`);
    copyFileSync(png, join(pub, 'og.png'));
} finally {
    rmSync(work, { recursive: true, force: true });
}
