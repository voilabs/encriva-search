import { AsyncLocalStorage } from "node:async_hooks";
import { defineMiddleware } from "astro:middleware";
import { installRenderContext, languagePack, pickUiLang } from "@/lib/i18n";

// Astro can render several language variants concurrently. Keep their dictionaries isolated.
const rendering = new AsyncLocalStorage<Awaited<ReturnType<typeof languagePack>>>();
installRenderContext(() => rendering.getStore());

export const onRequest = defineMiddleware(async ({ params }, next) => {
    const lang = pickUiLang(params.lang) ?? "tr";
    return rendering.run(await languagePack(lang), () => next());
});
