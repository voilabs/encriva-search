// API keys are sealed here with the server's public key (src/seal.ts) before they are stored.
// Nothing in this browser can open them again, so a key never shows up in storage or in a request.
const SEALED = /^s1\.([0-9a-f]{8})\.[\w-]{512}$/;
export const isSealed = (k?: string): k is string => SEALED.test(k ?? "");
/** The use a key is sealed for. Must match src/seal.ts and src/server.ts. */
export const GCSE = "gcse";
export const aiUse = (endpoint: string) => "ai " + endpoint.replace(/\/+$/, "");

let info: Promise<{ id: string; spki: string }> | undefined;
const server = () =>
    (info ??= fetch("/api/seal-key")
        .then((r) => {
            if (!r.ok) throw new Error("seal-key");
            return r.json();
        })
        .catch((e) => {
            info = undefined;
            throw e;
        }));

/** True when the server can no longer open this key (it lost its private key, or the key came from another server). */
export const isStale = async (k: string) => {
    try {
        return (await server()).id !== SEALED.exec(k)?.[1];
    } catch {
        return false;
    }
};

/** Throws where the browser has no crypto (plain http on another machine): a key is never sent readable instead. */
export async function seal(key: string, use: string): Promise<string> {
    const { id, spki } = await server();
    const enc = new TextEncoder();
    const pub = await crypto.subtle.importKey(
        "spki",
        Uint8Array.from(atob(spki), (c) => c.charCodeAt(0)),
        { name: "RSA-OAEP", hash: "SHA-256" },
        false,
        ["encrypt"],
    );
    const tag = [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(use)))]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    const out = new Uint8Array(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, pub, enc.encode(tag + key)));
    return `s1.${id}.${btoa(String.fromCharCode(...out))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "")}`;
}
