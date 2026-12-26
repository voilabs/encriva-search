// What a visitor can check about this server: the code it says it runs and its onion address.
// Visitors who come through the onion address reach us from Tor's own address, never theirs.
import { readFileSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { join } from 'node:path';
import { TOR_PROXY } from './http.js';

const ONION = /^[a-z2-7]{56}\.onion$/;

/** The source this process was built from: the package version, and the commit if the build was told it. */
export const BUILD = {
    version: (() => {
        try {
            return String(
                JSON.parse(readFileSync(join(import.meta.dir, '..', 'package.json'), 'utf8')).version,
            );
        } catch {
            return '';
        }
    })(),
    commit: /^[0-9a-f]{7,40}$/i.test(process.env.SOURCE_COMMIT || '')
        ? process.env.SOURCE_COMMIT!.toLowerCase()
        : null,
};

// ONION_ADDRESS (set by hand) wins; else the file Tor's container publishes (docker-compose.yml), read
// again every minute because Tor writes it only once its service is up.
const FILE = join(process.env.ONION_DIR || '/onion', 'hostname');
let onion: string | null = null,
    onionAt = 0;
export function onionAddress(): string | null {
    const set = (process.env.ONION_ADDRESS || '').trim().toLowerCase();
    if (set) return ONION.test(set) ? set : null;
    if (Date.now() - onionAt > 60_000) {
        onionAt = Date.now();
        try {
            const v = readFileSync(FILE, 'utf8').trim().toLowerCase();
            onion = ONION.test(v) ? v : null;
        } catch {
            onion = null;
        }
    }
    return onion;
}

// Tor sends any name under an onion address to that service, so the address is given as encriva.<address>.onion.
const PREFIX = 'encriva.';
/** The onion host visitors are given (encriva.<address>.onion), or null when there is none. */
export const onionHost = () => {
    const a = onionAddress();
    return a ? PREFIX + a : null;
};

// Which peer is the onion service: ONION_PEER (IPs, comma-separated), else the Tor container, found by
// the host name in TOR_PROXY and looked up again every 5 minutes.
const PEERS = new Set(
    (process.env.ONION_PEER || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
);
let torPeers = new Set<string>();
const torHost = (() => {
    try {
        return TOR_PROXY ? new URL(TOR_PROXY).hostname : '';
    } catch {
        return '';
    }
})();
const plain = (a: string) => a.replace(/^::ffff:/, '');
async function refresh() {
    if (!torHost || PEERS.size) return;
    try {
        torPeers = new Set((await lookup(torHost, { all: true })).map((a) => plain(a.address)));
    } catch {
        /* keep the last */
    }
}
// Only a host name (Tor in a container of its own): Tor on 127.0.0.1 would make every local visitor look like one.
if (torHost && !PEERS.size && !/^[\d.]+$|:/.test(torHost)) {
    void refresh();
    setInterval(refresh, 300_000).unref();
}

/** This request came in through the onion service (by its peer: a Host header can be made up). */
export const fromOnion = (peer: string) => (PEERS.size ? PEERS : torPeers).has(plain(peer));
