// Makes the keys for deploying from GitHub Actions (README, "Deploying from GitHub"): bun scripts/deploy-keys.ts
//  - DEPLOY_SECRET signs every deploy request (the server and GitHub both hold it);
//  - a Tor client key pair: the server's Tor serves the deploy onion only to the private half, which only
//    GitHub holds. Run it on your own computer and copy each line where it says; keep nothing else.
import { generateKeyPairSync, randomBytes } from 'node:crypto';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(buf: Uint8Array): string {
    let bits = 0,
        value = 0,
        out = '';
    for (const b of buf) {
        value = (value << 8) | b;
        bits += 8;
        while (bits >= 5) {
            out += ABC[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) out += ABC[(value << (5 - bits)) & 31];
    return out;
}

export function deployKeys() {
    const { publicKey, privateKey } = generateKeyPairSync('x25519');
    const raw = (k: string | undefined) => Buffer.from(k!, 'base64url');
    return {
        secret: randomBytes(32).toString('hex'),
        pub: base32(raw(publicKey.export({ format: 'jwk' }).x)),
        priv: base32(raw(privateKey.export({ format: 'jwk' }).d)),
    };
}

if (import.meta.main) {
    const k = deployKeys();
    console.log(`On the server, in .env next to docker-compose.yml:

DEPLOY_SECRET=${k.secret}
DEPLOY_CLIENT_KEY=${k.pub}
DEPLOY_DIR=<absolute path of that folder, e.g. /opt/encriva>

In GitHub: Settings > Environments > production > Environment secrets:

DEPLOY_SECRET    ${k.secret}
DEPLOY_AUTH_KEY  ${k.priv}
DEPLOY_ONION     <on the server: docker compose exec tor cat /var/lib/tor/deploy/hostname>
`);
}
