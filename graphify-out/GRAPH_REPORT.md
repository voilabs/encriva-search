# Graph Report - open-search-engine  (2026-12-26)

## Corpus Check
- 264 files · ~335,354 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 17 file(s) not represented in the graph (top: (none) 10, .lock 2, .example 1)

## Summary
- 2304 nodes · 6107 edges · 103 communities (92 shown, 11 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 100 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0b0fac6d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- fetchText
- AiSummary.tsx
- summarize.ts
- Nodes
- vtiles.ts
- routes/web.ts
- dependencies
- components.json
- motion
- Encriva design
- answers.ts
- tsconfig.json
- web/README.md
- live.ts
- AGENTS.md
- README.md
- index.ts
- AppsMenu.tsx
- ref_bun_test
- lib/search.ts
- spyview.ts
- SidePanel.tsx
- lang.ts
- web/package.json
- settings.ts
- src/transit.ts
- src/answers.ts
- cn
- MapView.tsx
- SettingsPage.tsx
- compilerOptions
- placeinfo.ts
- InfoPage.tsx
- rank.js
- suggest.ts
- videos.ts
- i18n.ts
- Feeds.tsx
- routes/search.ts
- mapstyle.ts
- themes.ts
- places.ts
- SearchPage.tsx
- MapsApp.tsx
- react
- AppFrame.tsx
- Dropdown
- locale-pages.test.js
- ai.ts
- deployer.ts
- controller.js
- trends.ts
- MapsPage.tsx
- custom.ts
- T
- server.ts
- package.json
- site.ts
- map-extract.js
- pmtiles.ts
- spy.ts
- directions.ts
- AiPage.tsx
- panel.js
- CategoryTabs.tsx
- SettingsPage.tsx
- ImageGrid.tsx
- Reader
- loadtest.js
- seo.test.js
- maps.ts
- near.ts
- general.ts
- servePage
- imgproxy.ts
- KEY
- vtiles.ts
- request.sh
- brand.ts
- ImportMeta
- ci-tor.sh
- scripts
- http.ts
- devDependencies
- term.ts
- core.ts
- deploy-keys.ts
- suggest-sources.ts
- PrivacyPage.tsx
- images.ts
- try-engine.ts
- lib/search.ts
- entrypoint.sh
- shortcuts.ts
- own/social.ts
- AppLayout.astro
- TX
- frontends.ts
- bar
- zxyToTileId
- engines

## God Nodes (most connected - your core abstractions)
1. `T()` - 139 edges
2. `SearchPage()` - 85 edges
3. `react` - 48 edges
4. `fetchText()` - 37 edges
5. `lucide-react` - 35 edges
6. `uiLang()` - 35 edges
7. `SettingsPage()` - 34 edges
8. `Nodes` - 32 edges
9. `MapsPage()` - 30 edges
10. `search()` - 29 edges

## Surprising Connections (you probably didn't know these)
- `Home page` --references--> `SiteFooter()`  [INFERRED]
  DESIGN.md → web/src/components/SiteFooter.tsx
- `Results page patterns` --references--> `foreignLink()`  [INFERRED]
  .agents/skills/ose-design/SKILL.md → src/core.ts
- `Results page patterns` --references--> `applySitelinks()`  [INFERRED]
  .agents/skills/ose-design/SKILL.md → src/core.ts
- `Configuration` --references--> `off()`  [INFERRED]
  README.md → src/spymodes.ts
- `Results page patterns` --references--> `AiSummary()`  [INFERRED]
  .agents/skills/ose-design/SKILL.md → web/src/components/AiSummary.tsx

## Import Cycles
- None detected.

## Communities (103 total, 11 thin omitted)

### Community 0 - "fetchText"
Cohesion: 0.17
Nodes (22): homepageLinks(), cache, fetchIcon(), get(), Icon, iconType(), inflight, respond() (+14 more)

### Community 1 - "AiSummary.tsx"
Cohesion: 0.15
Nodes (26): AiMode(), Answer(), EASE, NEW, useFollow(), AiSearch, AiSources(), AiSummary() (+18 more)

### Community 2 - "summarize.ts"
Cohesion: 0.11
Nodes (42): pickProfile(), langName(), aiRoutes, aiUse(), AiEvent, Asker, asText(), call() (+34 more)

### Community 3 - "Nodes"
Cohesion: 0.10
Nodes (3): isTag(), Mapped, Nodes

### Community 4 - "vtiles.ts"
Cohesion: 0.13
Nodes (24): readBytesCapped(), TOR_PROXY, cache, CONTACT, inflight, LAYERS, serveTile(), SOURCES (+16 more)

### Community 5 - "routes/web.ts"
Cohesion: 0.12
Nodes (35): attr(), canonicalPath(), INDEXABLE, known(), langUrl(), localize(), OG_IMAGE, publicPage() (+27 more)

### Community 6 - "dependencies"
Cohesion: 0.10
Nodes (20): dependencies, astro, @astrojs/react, @base-ui/react, class-variance-authority, cn, @fontsource-variable/bricolage-grotesque, @fontsource-variable/dm-sans (+12 more)

### Community 7 - "components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 8 - "motion"
Cohesion: 0.15
Nodes (21): Scrolling, map zoom and routes, motion, AdvancedSearch(), build(), EASE, EMPTY, F, parse() (+13 more)

### Community 9 - "Encriva design"
Cohesion: 0.11
Nodes (15): Component details, Copy, Encriva design, Icons, Looks (layouts), Motion, Ready-made themes, Verification (+7 more)

### Community 10 - "answers.ts"
Cohesion: 0.08
Nodes (39): AnswerCard(), CopyBtn(), CryptoAnswer, CurrencyAnswer, DictAnswer, ICON, PkgAnswer, TextAnswer (+31 more)

### Community 11 - "tsconfig.json"
Cohesion: 0.22
Nodes (8): astro/tsconfigs/strict, compilerOptions, jsx, jsxImportSource, paths, exclude, extends, include

### Community 13 - "live.ts"
Cohesion: 0.12
Nodes (19): DISPLAY, DIST, fontCss(), MONO, SANS, ALLOWED, Bridge, ESC (+11 more)

### Community 15 - "README.md"
Cohesion: 0.15
Nodes (12): Beyond search, Configuration, Deploying from GitHub, Development, Features, License, Privacy, Quick start (+4 more)

### Community 16 - "index.ts"
Cohesion: 0.07
Nodes (18): BING_COLOR, clean(), DAY_S, RANGE, SAFE_BY_NATURE, STRICT_CATS, strip(), TIME (+10 more)

### Community 17 - "AppsMenu.tsx"
Cohesion: 0.21
Nodes (15): AppLogo(), APP, AppsMenu(), SPRING, APP_IDS, AppId, BROWSER_APP_URL, FIRST (+7 more)

### Community 18 - "ref_bun_test"
Cohesion: 0.07
Nodes (14): chrome, out, pub, root, work, seen, ./src/seal.ts, asked (+6 more)

### Community 19 - "lib/search.ts"
Cohesion: 0.09
Nodes (24): AnyAnswer, View, allowedMode(), b64url(), Bang, BuiltinCategory, cardCache, EngineStatus (+16 more)

### Community 20 - "spyview.ts"
Cohesion: 0.11
Nodes (22): Asset, ASSET_HEADERS, assetPath(), b64(), BI, cache, cleanNode(), DROP_ATTR (+14 more)

### Community 21 - "SidePanel.tsx"
Cohesion: 0.13
Nodes (20): EASE, FACT_TR, Icon(), label(), merge(), Props, RelatedRow(), SidePanel() (+12 more)

### Community 22 - "lang.ts"
Cohesion: 0.21
Nodes (11): CODES, COUNTRY, inLang(), langOf(), ofUrl(), Page, pickSources(), same (+3 more)

### Community 23 - "web/package.json"
Cohesion: 0.12
Nodes (16): astro, @astrojs/react, @fontsource-variable/bricolage-grotesque, @fontsource-variable/dm-sans, @fontsource-variable/jetbrains-mono, shadcn, tailwindcss, @tailwindcss/vite (+8 more)

### Community 24 - "settings.ts"
Cohesion: 0.08
Nodes (51): SecretField(), CustomBang, isBangName(), validBang(), validEdit(), validTarget(), setUiLang(), By (+43 more)

### Community 25 - "src/transit.ts"
Cohesion: 0.22
Nodes (16): at(), BASE, clean(), contact, decode(), KIND, Leg, lineColor() (+8 more)

### Community 26 - "src/answers.ts"
Cohesion: 0.08
Nodes (46): amountOf(), answer, answers, ASK, BARE_COINS, coinPrice(), COINS, crates() (+38 more)

### Community 27 - "cn"
Cohesion: 0.11
Nodes (7): @base-ui/react, class-variance-authority, cn, Button(), buttonVariants, TabsList(), tabsListVariants

### Community 28 - "MapView.tsx"
Cohesion: 0.12
Nodes (30): maplibre-gl, clampZ(), deeper(), ease(), farTiles, fit(), Inset, Label() (+22 more)

### Community 29 - "SettingsPage.tsx"
Cohesion: 0.05
Nodes (44): ACCENTS, ALL, BANG_EXAMPLES, CAT_LABEL, CORNERS, DataSec(), EASE, ECATS (+36 more)

### Community 30 - "compilerOptions"
Cohesion: 0.09
Nodes (21): compilerOptions, allowImportingTsExtensions, allowJs, checkJs, isolatedModules, jsx, lib, module (+13 more)

### Community 31 - "placeinfo.ts"
Cohesion: 0.09
Nodes (30): cache, cleanPlace(), commonsThumb(), KEYS, PlaceInfo, commons(), commonsPage(), Details (+22 more)

### Community 32 - "InfoPage.tsx"
Cohesion: 0.11
Nodes (23): BrowserSoon(), EASE, Code, COPY, EASE, ErrorPage(), Credit, CREDITS (+15 more)

### Community 33 - "rank.js"
Cohesion: 0.10
Nodes (30): ALSO, code(), fold, GO, HOME, INDEX, intent(), LAND (+22 more)

### Community 34 - "suggest.ts"
Cohesion: 0.10
Nodes (15): cacheOf(), cacheGet(), cacheSet(), cacheStale(), suggestions(), AiCache, box(), keyOf() (+7 more)

### Community 35 - "videos.ts"
Cohesion: 0.06
Nodes (49): CODE, cut(), join(), UA, day(), FILES, H, tline() (+41 more)

### Community 36 - "i18n.ts"
Cohesion: 0.15
Nodes (15): A(), MapCredits(), Section(), active(), CAT_ORDER, current, installRenderContext(), languagePack() (+7 more)

### Community 37 - "Feeds.tsx"
Cohesion: 0.07
Nodes (51): SOCIAL, ago(), Clip(), ClipStrip(), Common, Head(), link(), NewsStrip() (+43 more)

### Community 38 - "routes/search.ts"
Cohesion: 0.07
Nodes (32): AMAZON, bangList(), byId, CATEGORY, ENGINE, EXTERNAL, ExternalBang, INTERNAL (+24 more)

### Community 39 - "mapstyle.ts"
Cohesion: 0.29
Nodes (8): is(), MAP_COLORS, MapColors, MapSchema, mapStyle(), parts(), SIGNS, zw()

### Community 40 - "themes.ts"
Cohesion: 0.13
Nodes (23): THEMES, contrast(), lum(), copyTheme(), LayoutTile(), Look(), LookPreview(), ThemeEditor() (+15 more)

### Community 41 - "places.ts"
Cohesion: 0.16
Nodes (17): Results page patterns, PointCard(), Open(), autoPick(), DAY, DAY_TR, dayIdx(), daysOf() (+9 more)

### Community 42 - "SearchPage.tsx"
Cohesion: 0.06
Nodes (56): siteName(), hostOf(), openMenu(), SiteRows, SearchBoxHandle, engineLines(), LogLine, CATS (+48 more)

### Community 43 - "MapsApp.tsx"
Cohesion: 0.13
Nodes (24): hereUrl(), MapsApp(), MapsPage, placeId(), placeUrl(), Area, AreaHit, areaNamed() (+16 more)

### Community 44 - "react"
Cohesion: 0.13
Nodes (14): react, react-dom, Drawer, EASE, Menu, MenuItem, safeBottom(), Snap (+6 more)

### Community 45 - "AppFrame.tsx"
Cohesion: 0.20
Nodes (22): Apps(), asBack(), Favicon(), Frame(), goAi(), goMaps(), goSearch(), iconMiss (+14 more)

### Community 46 - "Dropdown"
Cohesion: 0.36
Nodes (8): CatEditor(), CustomSec(), EngineEditor(), LensPanel(), slug(), Dropdown(), fold(), wordsOf()

### Community 47 - "locale-pages.test.js"
Cohesion: 0.17
Nodes (13): PAGE_PATHS, PUBLIC_PAGES, SEO_TEXT, SeoPage, seoText(), Text, built, get() (+5 more)

### Community 48 - "ai.ts"
Cohesion: 0.12
Nodes (34): elysia, wikiPage(), publicConfig(), withTor(), torImg(), onionHost(), AiAsk, aiCache (+26 more)

### Community 49 - "deployer.ts"
Cohesion: 0.19
Nodes (18): Ask, cameUp(), compose(), deploy(), fetch(), imageId(), Job, mac() (+10 more)

### Community 50 - "controller.js"
Cohesion: 0.18
Nodes (15): browser(), cdp(), clamp(), close(), fetch(), MAX, message(), MODS() (+7 more)

### Community 51 - "trends.ts"
Cohesion: 0.27
Nodes (10): cache, count(), geoOf(), inflight, MAIN, parseTrends(), readable(), SCRIPTS (+2 more)

### Community 52 - "MapsPage.tsx"
Cohesion: 0.12
Nodes (35): coords(), dayName(), FACTS, Field, first(), From(), hoursText(), hoursWords() (+27 more)

### Community 53 - "custom.ts"
Cohesion: 0.09
Nodes (31): buildCustom(), CATS, clean(), CSE_TOKENS, cseTime(), CseToken, CustomDef, cxOf() (+23 more)

### Community 54 - "T"
Cohesion: 0.20
Nodes (24): Directions(), MODES, PlaceField(), RouteState, stepIcon(), viaOf(), clock(), day() (+16 more)

### Community 55 - "server.ts"
Cohesion: 0.10
Nodes (27): BUILTIN, DEFAULTS, flat(), KEYS, LISTS, loadSettings(), LOCKS, NAMES (+19 more)

### Community 56 - "package.json"
Cohesion: 0.07
Nodes (31): dependencies, css-select, dom-serializer, domhandler, domutils, elysia, htmlparser2, description (+23 more)

### Community 57 - "site.ts"
Cohesion: 0.10
Nodes (26): BUILD, FILE, fromOnion(), onionAddress(), PEERS, plain(), refresh(), torHost (+18 more)

### Community 58 - "map-extract.js"
Cohesion: 0.08
Nodes (19): AREAS, at, bbox, bytes, data, entries, found, groups (+11 more)

### Community 59 - "pmtiles.ts"
Cohesion: 0.22
Nodes (10): Bytes, Compression, Entry, Header, pushVarint(), ReadFn, setU64(), TileType (+2 more)

### Community 60 - "spy.ts"
Cohesion: 0.18
Nodes (15): moveTo(), page(), spyRoutes, svLang(), entryUrl(), has(), SV_LANGS, SV_TEXT() (+7 more)

### Community 61 - "directions.ts"
Cohesion: 0.16
Nodes (16): KIND_HUE, KIND_ICON, KIND_NAME, POINT_CARD, findPlaces(), findRoute(), fromWallClock(), Here (+8 more)

### Community 62 - "AiPage.tsx"
Cohesion: 0.15
Nodes (25): Turn, AiMode, AiPage(), ChatSidebar, hereUrl(), AiState, useHeldBack(), Props (+17 more)

### Community 63 - "panel.js"
Cohesion: 0.19
Nodes (18): load(), Query, brave(), clean(), cut(), Fact, factValue(), fold() (+10 more)

### Community 64 - "CategoryTabs.tsx"
Cohesion: 0.18
Nodes (14): react-ink, lineCls(), LineTabs(), PRIMARY, Props, RailTabs(), RoundTab(), RowTabs() (+6 more)

### Community 65 - "SettingsPage.tsx"
Cohesion: 0.09
Nodes (44): Encriva design, Implementation, Verification, Implementation, Settings page patterns, 4. Layouts, Home page, Maps (+36 more)

### Community 66 - "ImageGrid.tsx"
Cohesion: 0.29
Nodes (11): SiteIcon(), ACT_SOFT, fileName(), ImageGrid(), similar(), site(), Still(), Viewer() (+3 more)

### Community 67 - "Reader"
Cohesion: 0.24
Nodes (7): decompress(), findTile(), readDirectory(), Reader, readHeader(), readVarint(), u64()

### Community 68 - "loadtest.js"
Cohesion: 0.18
Nodes (10): agent, codes, errs, lat, [mode = 'same', conc = '500', secs = '15', port = '8891'], N, one(), p() (+2 more)

### Community 69 - "seo.test.js"
Cohesion: 0.29
Nodes (13): parse(), browserDefaults(), LANGS, localeParts(), LOCALES, pickUiLang(), resultLocale(), UI_CODES (+5 more)

### Community 70 - "maps.ts"
Cohesion: 0.18
Nodes (13): placeImage(), placeSources(), clean(), Found, geocode(), MODES, okPoint(), reverse() (+5 more)

### Community 71 - "near.ts"
Cohesion: 0.14
Nodes (19): Area, areaNamed(), areas(), clean(), fold(), json(), metres(), near() (+11 more)

### Community 72 - "general.ts"
Cohesion: 0.17
Nodes (12): anchorsIn(), BROWSER, DESKTOP, dropCookies(), jarKey(), jars, JSON_ACCEPT, pending (+4 more)

### Community 74 - "servePage"
Cohesion: 0.36
Nodes (9): acquire(), assetResponse(), checkTarget(), decode(), release(), sameSig(), serveAsset(), servePage() (+1 more)

### Community 75 - "imgproxy.ts"
Cohesion: 0.14
Nodes (24): ALLOW, allowed(), cache, fail(), fullImage(), Got, headersFor(), inflight (+16 more)

### Community 76 - "KEY"
Cohesion: 0.40
Nodes (5): KEY(), AiPanel(), savedArea(), aiVault(), resetAiVault()

### Community 77 - "vtiles.ts"
Cohesion: 0.15
Nodes (16): cache, inflight, Place, servePlaces(), FAITH, langsOf(), pickPlaces(), TilePoint (+8 more)

### Community 79 - "brand.ts"
Cohesion: 0.50
Nodes (4): logoMark(), NAME, VERSION, wordmark()

### Community 82 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, astro, build, check, dev, preview

### Community 83 - "http.ts"
Cohesion: 0.13
Nodes (21): scClientId(), busy(), egress, fetchTextNow(), free(), hold(), hostOpen, MAX_HOST (+13 more)

### Community 84 - "devDependencies"
Cohesion: 0.50
Nodes (4): devDependencies, @types/react, @types/react-dom, typescript

### Community 85 - "term.ts"
Cohesion: 0.12
Nodes (24): build, root, server, t0, text, web, ownKey(), pair() (+16 more)

### Community 86 - "core.ts"
Cohesion: 0.07
Nodes (47): Census, QUERY, applySitelinks(), cache, cleanUrl(), compact(), decode(), engineState() (+39 more)

### Community 88 - "suggest-sources.ts"
Cohesion: 0.23
Nodes (9): FetchOptions, TextResponse, fromSource(), JSON_ACCEPT, low(), openSearch(), Source, SOURCES (+1 more)

### Community 89 - "PrivacyPage.tsx"
Cohesion: 0.18
Nodes (12): About, Block, DataTable(), ext(), Lang, PrivacyBody(), Row, Section (+4 more)

### Community 91 - "images.ts"
Cohesion: 0.17
Nodes (6): flickrKey(), flickrSiteKey, IMAGES, J, json(), EngineResponse

### Community 92 - "try-engine.ts"
Cohesion: 0.25
Nodes (7): e, [file, id, q = 'linux', lang = 'en'], list, o, out, res, t0

### Community 93 - "lib/search.ts"
Cohesion: 0.15
Nodes (24): lucide-react, AiSaber(), LAYERS, domainOf(), EASE, Kbd(), SearchBox(), SugIcon() (+16 more)

### Community 94 - "entrypoint.sh"
Cohesion: 0.83
Nodes (3): lookup(), entrypoint.sh script, write_conf()

### Community 95 - "shortcuts.ts"
Cohesion: 0.28
Nodes (12): ShortcutHelp(), Keys(), actionFor(), ActionId, ACTIONS, cleanShortcuts(), keyLabel(), keyOf() (+4 more)

### Community 96 - "own/social.ts"
Cohesion: 0.29
Nodes (6): BR_LANGS, brSession(), brSid, SOCIAL, strip(), unmark()

### Community 98 - "TX"
Cohesion: 0.53
Nodes (4): OPTS, ThemeToggle(), TX(), onRadioKey()

### Community 99 - "frontends.ts"
Cohesion: 0.33
Nodes (4): FRONTEND_INFO, HOSTS, waybackUrl(), Frontend

### Community 100 - "bar"
Cohesion: 0.83
Nodes (4): modePath(), bar(), seal(), viewPath()

## Knowledge Gaps
- **13 isolated node(s):** `@types/bun`, `typescript`, `./src/seal.ts`, `@fontsource-variable/bricolage-grotesque`, `@fontsource-variable/dm-sans` (+8 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 803 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **11 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `T()` connect `T` to `AiSummary.tsx`, `motion`, `answers.ts`, `AppsMenu.tsx`, `SidePanel.tsx`, `settings.ts`, `MapView.tsx`, `SettingsPage.tsx`, `InfoPage.tsx`, `i18n.ts`, `Feeds.tsx`, `themes.ts`, `places.ts`, `SearchPage.tsx`, `MapsApp.tsx`, `react`, `AppFrame.tsx`, `Dropdown`, `locale-pages.test.js`, `MapsPage.tsx`, `directions.ts`, `AiPage.tsx`, `CategoryTabs.tsx`, `SettingsPage.tsx`, `ImageGrid.tsx`, `KEY`, `lib/search.ts`, `shortcuts.ts`, `AppLayout.astro`, `TX`?**
  _High betweenness centrality (0.045) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `T()` (e.g. with `Seo.astro` and `setUiLang()`) actually correct?**
  _`T()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `@types/bun`, `typescript`, `./src/seal.ts` to the rest of the system?**
  _13 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `summarize.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11074197120708748 - nodes in this community are weakly interconnected._
- **Why does `KEY()` connect `KEY` to `bar`, `vtiles.ts`, `MapsApp.tsx`, `AppsMenu.tsx`, `spyview.ts`, `term.ts`, `settings.ts`, `spy.ts`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `SearchPage()` (e.g. with `EMPTY` and `open()`) actually correct?**
  _`SearchPage()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `Nodes` be split into smaller, more focused modules?**
  _Cohesion score 0.10158730158730159 - nodes in this community are weakly interconnected._