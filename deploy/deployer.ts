// The deployer: when the CI asks (a signed request), it pulls the new images from GHCR and restarts their
// services, then checks they come up healthy and goes back to the previous images if they do not.
//
// Nothing reaches it from the internet. It sits on an internal Docker network with Tor only, and the CI
// reaches it through its own onion service, which Tor serves only to the CI's client key
// (tor/entrypoint.sh, DEPLOY_CLIENT_KEY). The pulls go out through Tor as well (DEPLOY_PROXY), so neither
// GitHub Actions nor GHCR ever learns this server's address.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const env = process.env;
const SECRET = env.DEPLOY_SECRET || '';
const REPO = (env.DEPLOY_REPO || '').toLowerCase().replace(/\/+$/, '');
const DIR = env.DEPLOY_DIR || '';
const PROXY = env.DEPLOY_PROXY ?? 'socks5://tor:9050';
const PORT = Number(env.PORT) || 9400;
const SKEW = 300; // seconds a signed request stays valid

// service → image suffix in GHCR, tag docker-compose.yml runs, container. Tor goes last: it carries the
// connection the CI is waiting on.
const SERVICES = {
    encriva: { suffix: '', tag: 'encriva:latest', box: 'encriva' },
    render: { suffix: '-render', tag: 'encriva-render:latest', box: 'encriva-render' },
    tor: { suffix: '-tor', tag: 'encriva-tor:latest', box: 'encriva-tor' },
} as const;
type Svc = keyof typeof SERVICES;
const ORDER = Object.keys(SERVICES) as Svc[];

if (SECRET.length < 32 || !/^ghcr\.io\/[a-z0-9._-]+\/[a-z0-9._-]+$/.test(REPO) || !DIR.startsWith('/')) {
    console.error(
        'deployer: set DEPLOY_SECRET (32+ characters), DEPLOY_REPO (ghcr.io/owner/name) and DEPLOY_DIR (absolute path of the folder with docker-compose.yml)',
    );
    process.exit(1);
}

// ---- requests ----
const mac = (ts: string, msg: string) => createHmac('sha256', SECRET).update(`${ts}.${msg}`).digest();
let lastTs = 0;
/** The CI signs "<unix time>.<body>" (or ".status") with DEPLOY_SECRET. */
function signed(req: Request, msg: string, fresh: boolean): boolean {
    const ts = req.headers.get('x-deploy-time') || '',
        sig = req.headers.get('x-deploy-signature') || '';
    if (!/^\d{10}$/.test(ts) || !/^[0-9a-f]{64}$/.test(sig)) return false;
    const t = Number(ts);
    if (Math.abs(Date.now() / 1000 - t) > SKEW || (fresh && t <= lastTs)) return false;
    if (!timingSafeEqual(mac(ts, msg), Buffer.from(sig, 'hex'))) return false;
    if (fresh) lastTs = t; // a deploy request is used once
    return true;
}

type Ask = { commit: string; actor: string; token: string; images: Partial<Record<Svc, string>> };
function parse(text: string): Ask | null {
    let a: any;
    try {
        a = JSON.parse(text);
    } catch {
        return null;
    }
    if (
        !a ||
        !/^[0-9a-f]{40}$/.test(a.commit) ||
        typeof a.token !== 'string' ||
        !a.token ||
        a.token.length > 512
    )
        return null;
    if (typeof a.actor !== 'string' || !/^[A-Za-z0-9-]{1,39}(\[bot\])?$/.test(a.actor)) return null;
    const keys = Object.keys(a.images || {});
    if (!keys.length || keys.some((k) => !(k in SERVICES))) return null;
    // Only this repository's images, and only by digest: a tag could be moved after the request was signed.
    for (const k of keys as Svc[])
        if (
            a.images[k] !== undefined &&
            !new RegExp(`^${REPO.replace(/[.]/g, '\\.')}${SERVICES[k].suffix}@sha256:[0-9a-f]{64}$`).test(
                a.images[k],
            )
        )
            return null;
    return a as Ask;
}

// ---- work ----
type Job = {
    commit: string;
    state: 'running' | 'done' | 'failed' | 'rolled-back';
    step: string;
    services: Svc[];
    at: number;
};
let job: Job | null = null;

/** Runs a command with a clean environment (compose would otherwise read this process's variables). */
async function run(cmd: string[], extra: Record<string, string> = {}): Promise<string> {
    const p = Bun.spawn(cmd, {
        cwd: DIR,
        stdout: 'pipe',
        stderr: 'pipe',
        env: {
            PATH: env.PATH || '/usr/local/bin:/usr/bin:/bin',
            HOME: env.HOME || '/work',
            TMPDIR: tmpdir(),
            ...extra,
        },
    });
    const [out, err, code] = await Promise.all([
        new Response(p.stdout).text(),
        new Response(p.stderr).text(),
        p.exited,
    ]);
    if (code !== 0) throw new Error(`${cmd[0]} ${cmd[1]}: ${err.trim().slice(-400)}`);
    return out;
}
const imageId = (tag: string) =>
    run(['docker', 'image', 'inspect', '-f', '{{.Id}}', tag]).then(
        (s) => s.trim(),
        () => '',
    );
const previous = (tag: string) => tag.replace(/:latest$/, ':previous');
const compose = (svcs: Svc[]) =>
    run(['docker', 'compose', '--project-directory', DIR, 'up', '-d', '--no-build', '--no-deps', ...svcs]);

/** Pulls one image through Tor into a file, then loads it: the Docker socket is never asked through a proxy. */
async function pull(ref: string, tag: string, auth: string) {
    const dir = mkdtempSync(join(tmpdir(), 'img-'));
    try {
        const via = PROXY ? { HTTPS_PROXY: PROXY, HTTP_PROXY: PROXY } : {};
        await run(
            [
                'skopeo',
                'copy',
                '--quiet',
                '--retry-times',
                '3',
                '--authfile',
                auth,
                `docker://${ref}`,
                `docker-archive:${dir}/i.tar:${tag}`,
            ],
            via,
        );
        await run(['docker', 'load', '-q', '-i', `${dir}/i.tar`]);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

/** Healthy (or, without a health check, still running after 15 s) within 3 minutes. */
async function cameUp(box: string): Promise<boolean> {
    const end = Date.now() + 180_000;
    while (Date.now() < end) {
        const [state, health] = (
            await run([
                'docker',
                'inspect',
                '-f',
                '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}',
                box,
            ]).catch(() => '')
        )
            .trim()
            .split(' ');
        if (state === 'exited' || state === 'dead' || health === 'unhealthy') return false;
        if (state === 'running' && health === 'healthy') return true;
        if (state === 'running' && !health) {
            await Bun.sleep(15_000);
            return (
                (await run(['docker', 'inspect', '-f', '{{.State.Status}}', box]).catch(() => '')).trim() ===
                'running'
            );
        }
        await Bun.sleep(3_000);
    }
    return false;
}

async function deploy(a: Ask, j: Job) {
    const step = (s: string) => {
        j.step = s;
        j.at = Date.now();
        console.log(`deploy ${a.commit.slice(0, 7)}: ${s}`);
    };
    const work = mkdtempSync(join(tmpdir(), 'auth-')),
        auth = join(work, 'auth.json');
    const changed: Svc[] = [];
    try {
        // The CI's own short-lived token (read-only, valid while its job waits on this one): no lasting
        // registry credential is kept on the server.
        writeFileSync(
            auth,
            JSON.stringify({
                auths: { 'ghcr.io': { auth: Buffer.from(`${a.actor}:${a.token}`).toString('base64') } },
            }),
            { mode: 0o600 },
        );
        for (const s of ORDER) {
            const ref = a.images[s];
            if (!ref) continue;
            const { tag } = SERVICES[s],
                before = await imageId(tag);
            step(`pulling ${s}`);
            if (before) await run(['docker', 'image', 'tag', tag, previous(tag)]);
            await pull(ref, tag, auth);
            if ((await imageId(tag)) !== before) changed.push(s);
        }
    } catch (e) {
        console.error(String(e));
        step('pull failed');
        j.state = 'failed';
        return;
    } finally {
        rmSync(work, { recursive: true, force: true });
    }

    if (!changed.length) {
        step('nothing changed');
        j.state = 'done';
        return;
    }
    try {
        for (const s of changed) {
            step(`starting ${s}`);
            await compose([s]);
            if (!(await cameUp(SERVICES[s].box))) throw new Error(`${s} did not come up healthy`);
        }
        step(`running ${changed.join(', ')}`);
        j.state = 'done';
    } catch (e) {
        console.error(String(e));
        step(`${String(e).slice(0, 80)}; going back`);
        try {
            for (const s of changed) {
                const { tag } = SERVICES[s];
                if (await imageId(previous(tag))) await run(['docker', 'image', 'tag', previous(tag), tag]);
            }
            await compose(changed);
            step(`back on the previous images (${changed.join(', ')})`);
            j.state = 'rolled-back';
        } catch (e2) {
            console.error(String(e2));
            step('rollback failed');
            j.state = 'failed';
        }
    }
}

const NOT_FOUND = () => new Response('not found', { status: 404 });
Bun.serve({
    port: PORT,
    hostname: '0.0.0.0',
    maxRequestBodySize: 16 * 1024,
    async fetch(req) {
        const path = new URL(req.url).pathname;
        if (req.method === 'GET' && path === '/status') {
            if (!signed(req, 'status', false)) return NOT_FOUND();
            return Response.json(
                job
                    ? { commit: job.commit, state: job.state, step: job.step, services: job.services }
                    : { state: 'idle' },
            );
        }
        if (req.method === 'POST' && path === '/deploy') {
            const text = await req.text();
            if (!signed(req, text, true)) return NOT_FOUND(); // a wrong signature learns nothing, not even that this is the deployer
            const a = parse(text);
            if (!a) return new Response('bad request', { status: 400 });
            if (job?.state === 'running')
                return job.commit === a.commit
                    ? Response.json({ accepted: true }, { status: 202 })
                    : new Response('busy', { status: 409 });
            const j: Job = {
                commit: a.commit,
                state: 'running',
                step: 'accepted',
                services: Object.keys(a.images) as Svc[],
                at: Date.now(),
            };
            job = j;
            deploy(a, j).catch((e) => {
                console.error(String(e));
                j.state = 'failed';
                j.step = 'error';
            });
            return Response.json({ accepted: true }, { status: 202 });
        }
        return NOT_FOUND();
    },
});
console.log(
    `deployer: listening on ${PORT} (internal network only), images from ${REPO}${PROXY ? ', pulled through Tor' : ''}`,
);
