// @ts-check
import { defineConfig } from "astro/config";

import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

// `astro dev` (port 4321) serves the UI with hot reload; API, images and favicons come from
// the backend (Docker on 8888, or `bun run start`). Override with API_URL.
const API = /** @type {any} */ (globalThis).process?.env.API_URL || "http://127.0.0.1:8888";

// https://astro.build/config
export default defineConfig({
    integrations: [react()],

    vite: {
        plugins: [tailwindcss()],
        build: { assetsInlineLimit: 0 }, // small fonts stay files: our CSP does not allow data: fonts
        server: {
            fs: { allow: [".", "../src/locales.ts", "../src/seo-text.ts"] },
            proxy: Object.fromEntries(
                [
                    "^/api/",
                    "^/img\\?",
                    "^/img/full\\?",
                    "^/favicon\\?",
                    "^/opensearch\\.xml",
                    "^/tile/",
                    "^/vt/",
                    "^/vp/",
                    "^/glyphs/",
                    "^/spyview",
                    "^/sv/",
                ].map((p) => [p, { target: API, changeOrigin: false }]),
            ),
        },
    },
});
