// This browser's secret for the server's AI answer cache (src/vault.ts). The server keeps answers encrypted
// under the question and this value, which stays here: without it nobody, the operator included, can read them.
const KEY = "ose-ai-vault";
const OK = /^[\w-]{43}$/;

/** The secret, made on first use. Empty where storage or crypto is missing: the answer is then not cached. */
export function aiVault(): string {
    try {
        const have = localStorage.getItem(KEY);
        if (have && OK.test(have)) return have;
        const b = crypto.getRandomValues(new Uint8Array(32));
        const v = btoa(String.fromCharCode(...b))
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/, "");
        localStorage.setItem(KEY, v);
        return v;
    } catch {
        return "";
    }
}

/** A new secret: every answer cached so far can no longer be found or opened. */
export function resetAiVault() {
    try {
        localStorage.removeItem(KEY);
    } catch {}
}
