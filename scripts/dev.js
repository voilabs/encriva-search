// bun run dev: builds the web app once, then runs the server and restarts it when src/ changes.
import { join } from 'node:path';
import { paint, say, step } from '../src/term.js';

const root = join(import.meta.dir, '..'),
    web = join(root, 'web'),
    live = process.stdout.isTTY;
console.log();

const t0 = performance.now(),
    text = say('Arayüz derleniyor', 'Building the web app');
const build = Bun.spawn(['bun', 'run', 'build'], {
    cwd: web,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: undefined },
});
const frames = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
let i = 0;
const spin =
    live &&
    setInterval(() => process.stdout.write(`\r  ${paint.brand(frames[i++ % frames.length])} ${text}`), 80);
const [log, err, code] = await Promise.all([
    new Response(build.stdout).text(),
    new Response(build.stderr).text(),
    build.exited,
]);
if (spin) {
    clearInterval(spin);
    process.stdout.write('\r\x1b[K');
}
if (code) {
    step.fail(
        say('Arayüz derlenemedi', 'The web app could not be built'),
        say('Paketler eksikse: bun install --cwd web', 'If packages are missing: bun install --cwd web'),
    );
    console.log(
        '\n' +
            (log + err)
                .trim()
                .split('\n')
                .slice(-25)
                .map((l) => '    ' + l)
                .join('\n') +
            '\n',
    );
    process.exit(code);
}
step.ok(say('Arayüz derlendi', 'Web app built'), `${((performance.now() - t0) / 1000).toFixed(1)} s`);

const server = Bun.spawn(['bun', '--watch', '--no-clear-screen', 'src/server.ts'], {
    cwd: root,
    stdio: ['inherit', 'inherit', 'inherit'],
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => server.kill());
process.exit(await server.exited);
