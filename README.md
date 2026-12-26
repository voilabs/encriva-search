<p align="center">
  <img src=".github/assets/banner.png" alt="Encriva" width="100%">
</p>

<p align="center">
  <b>A fast, anonymous, self-hosted metasearch engine.</b><br>
  One query, 190+ engines, zero trackers.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-AGPL--3.0-12A594?style=flat-square" alt="License: AGPL-3.0">
  <img src="https://img.shields.io/badge/runtime-Bun-12A594?style=flat-square" alt="Runtime: Bun">
  <img src="https://img.shields.io/badge/server-Elysia-12A594?style=flat-square" alt="Server: Elysia">
  <img src="https://img.shields.io/badge/web-Astro%20%2B%20React-12A594?style=flat-square" alt="Web: Astro + React">
  <img src="https://img.shields.io/badge/TypeScript-strict-12A594?style=flat-square" alt="TypeScript: strict">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#features">Features</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#development">Development</a> ·
  <a href="#license">License</a>
</p>

---

Encriva asks many search engines at once, merges and ranks what they return, and streams the results to you as they arrive. Your browser only ever talks to your own Encriva server: no tracking cookies, no query logs, no third-party scripts, fonts or images.

## Quick start

```sh
cp .env.example .env              # every option is documented in this file
docker compose up -d --build      # → http://127.0.0.1:8888
```

The compose file starts three containers: **encriva** (the app), **encriva-tor** (an optional Tor exit for engines and private views) and **encriva-render** (an isolated Chromium for the live view).

## Features

### Search
- **190+ engines in parallel**: web, images, videos, news, maps, code, science, files, social and more: DuckDuckGo, Bing, Brave, Mojeek, Startpage, Wikipedia, GitHub, Stack Overflow, arXiv, Openverse, and many others.
- **Streaming results**: engines report as they finish (NDJSON over `/api/stream`), so the first results show up in well under a second.
- **Smart ranking**: weighted reciprocal rank fusion; engines that agree with the consensus gain weight, and a filter can keep only results found by 2+ or 3+ engines.
- **Bangs**: `!g`, `!w`, `!yt`, `!gh` narrow a search to our own engines and stay anonymous; `!i`, `!n`, `!maps`, `!code` switch tabs; add your own in Settings.
- **Instant answers**: calculator, unit and currency conversion, world clock, weather, crypto prices, hashes and Wikipedia summaries.
- **Knowledge panel, sitelinks and related searches**, read from the result pages the engines already returned, with no extra requests.
- **Your rules**: boost, lower or block any site, with optional link cleaning (strips `utm_`, `fbclid`, `gclid`).

### Beyond search
- **AI mode**: answers and summaries grounded in the results, with citations. Use the operator's model or bring your own endpoint; keys are sealed in the browser before they are sent.
- **Maps** (`/maps`): a full-screen vector map, directions, public transit via [Transitous](https://transitous.org), and rich place details from OpenStreetMap, Wikidata, Wikipedia and Wikimedia Commons. Tiles and fonts are proxied by the server.
- **Private views**: open a result *inside* Encriva so the site never sees you: a script-free private view, a reader view, or a live view streamed from an isolated browser, through Tor when you want.
- **Installable**: a PWA with themes, accent colours, layouts and 15 interface languages.
- **Works without JavaScript**: a plain HTML fallback for Tor Browser's “Safest” level.

## Privacy

Encriva is built around what the operator **cannot** see.

| | |
|---|---|
| **No tracking** | No tracking cookies, analytics or query logs. A language preference cookie holds only the interface language code. |
| **Nothing leaks to third parties** | Every engine, thumbnail, favicon, map tile and suggestion is fetched by the server. Strict CSP, `no-referrer`, and your IP and headers are never forwarded. |
| **No stored IPs** | The rate limiter counts an HMAC of the IP under a random key that is dropped, with the counts, every minute. No IP is kept, and a past minute cannot be traced back even from a memory dump. |
| **Encrypted caches** | Cached results are keyed by an HMAC of the query and encrypted with a key derived from it (AES-256-GCM). The salt is random per start and never written to disk. |
| **Queries in the body** | The app's own requests carry the query in a POST body, so it never reaches access logs. Settings › Privacy can keep it out of the address bar too. |
| **Tor** | Route engines through Tor as a fallback, by preference, or always (`TOR_MODE`). Users can also ask for Tor-only searches. |
| **Onion address** | docker-compose gives the server a `.onion` address (`ONION=on`, the default), shown as `encriva.<address>.onion` (Tor sends any name under an onion address to its service). Visitors who use it reach the server from Tor's address: the operator sees queries but not who asks. It is shown on `/privacy`, sent as `Onion-Location` for Tor Browser, and its keys stay in the `tor-data` volume, so the address does not change. |
| **What it runs** | `/privacy` shows the version and, when the image was built with `SOURCE_COMMIT=$(git rev-parse HEAD) docker compose build`, the commit, linked to the source. |

> **Threat model.** While a request is being served, the query is in memory in plain text and is sent to engines (and to the AI model, if used). An operator who changes the code or dumps process memory can read live queries; nothing a browser can check rules that out, and the commit shown on `/privacy` is the server's own word. What Encriva can make hold without that trust is unlinkability: through the onion address the operator never learns who sent a query. `/privacy` keeps the two apart (what a visitor can check in the browser's developer tools, what needs trust in the server). Run Encriva behind HTTPS (`HSTS_MAX_AGE`).

**Interface language.** The server selects the HTML and metadata before sending any page, including searches. A valid language link (such as `?uil=fr-CA`) takes priority over a saved preference, then `ENC_UI`, then the browser’s `Accept-Language` preferences. English is the fallback. Locking `ui` in `ENC_DISABLED_SETTINGS` disables link and cookie overrides. Regular navigation keeps URLs clean. Language links remain available for explicit selection and indexing.

**Language cookie.** Selecting a language in Settings or through a language link stores only a two-letter code in the host-only `encriva_ui` cookie for 180 days. It is `HttpOnly`, `SameSite=Lax` and `Secure` except on local HTTP loopback. It contains no identifier, region or search history. Automatic detection sets no cookie. Existing local choices migrate on the next visit. Local storage remains a fallback if cookies are blocked. Reset Settings or clear site data to remove the preference.

**Result language and region.** The browser's region is used when available (for example `de-AT` or `en-GB`). `ENC_LANG` and the result language setting are independent of the interface. A search link can set a country with `gl` and a language with `hl`. For example, `/search?q=wetter&gl=de` searches Germany in German and `/search?q=news&gl=ch&hl=fr` searches Switzerland in French. A regional `hl=fr-CA` also works without `gl`.

**Localized pages.** Astro builds every page in all 15 interface languages. The server selects the HTML and metadata together. One share image without words (the banner above) serves every language. The long privacy and credits articles are available in Turkish and English, with English used for other interfaces. Public pages link their language versions through `hreflang` and the sitemap unless the interface is locked. Run `bun web/scripts/i18n.mjs` to check dictionaries and `bun scripts/og.ts` to redraw the share image.

## Configuration

Everything is configured with environment variables in a `.env` file next to `docker-compose.yml`.

```sh
cp .env.example .env     # every variable, commented out, with its default
nano .env                # uncomment and change what you need
docker compose up -d     # apply: the containers restart with the new values
```

**How values are read**

- A commented line (`# NAME=…`) keeps the built-in default, so you only write what you change.
- On/off values accept `true | false`, `on | off`, `yes | no` and `1 | 0`.
- Lists are comma-separated: `ENC_BLOCKED=pinterest.com,quora.com`.
- Secrets stay on the server. Map keys, AI keys and similar values are never sent to browsers.
- Without Docker, `bun run dev` and `bun start` read the same `.env`.

<details>
<summary><b>Server and load</b></summary>

| Variable | Default | What it does |
|---|---|---|
| `TOR_MODE` | `fallback` | How engines use Tor. `fallback`: direct first, Tor when an engine blocks. `prefer`: Tor first, direct when Tor is blocked. `always`: Tor only, which also pins "Tor only" for every user. |
| `RATE_LIMIT` | `300` | Requests per minute per IP (one search page makes several). Suggestions get 5× and images/tiles 20× this budget. |
| `WORKERS` | `1` | Server copies sharing one port; `auto` starts one per CPU core (Linux only). Each copy has its own cache. |
| `MAX_SEARCHES` | `1000` | Different searches running at once per copy. Past this, a cached answer or a quick "busy" is sent. |
| `MAX_UPSTREAM` | `1024` | Requests to engines in flight at once, in total. |
| `MAX_UPSTREAM_PER_HOST` | `48` | The same, for a single site. The rest wait in line. |
| `APP_URL` | | The public address, e.g. `https://search.example.com`. Requests for any other host (the bare IP, another domain) get `421`. The onion address and the container's own health check still work. Behind a reverse proxy pass the `Host` header on (`proxy_set_header Host $host`) or list the proxy in `TRUSTED_PROXIES` (then `X-Forwarded-Host` is read). It also makes the site public to search engines: `/robots.txt`, `/sitemap.xml`, canonical and share tags with this address, and a `/search?q=` search box for the home page. Searches and settings are never indexed; without `APP_URL` every page asks to be left out. |
| `SEND_TELEMETRY` | `true` | Tells `api.encriva.com/spaces` once a day that an Encriva runs at `APP_URL`: only the address and the version, nothing about visitors or searches. Sends nothing without `APP_URL` or outside production (`NODE_ENV=production`, as in the Docker image); `false` turns it off. |
| `TRUSTED_PROXIES` | | IPs of your own reverse proxies. Only their `X-Forwarded-For` is believed, so rate limits see real client IPs. |
| `HSTS_MAX_AGE` | `0` | Set it behind HTTPS, e.g. `31536000`. Adds `Strict-Transport-Security` and makes the browser search bar use `https://`. |

</details>

<details>
<summary><b>Secrets</b></summary>

Use long random values, e.g. `openssl rand -hex 32`. If one is left empty, the server generates it once and keeps it in `DATA_DIR`.

| Variable | What it signs or protects |
|---|---|
| `SV_SECRET` | Private-view links. |
| `IMG_SECRET` | Image proxy links (`/img`), so the proxy cannot be used for arbitrary URLs. |
| `SEAL_KEY` | Opens API keys users save in their settings. It is an RSA key in base64 PKCS#8 DER; see the command in `.env.example`. |
| `RENDER_SECRET` | Shared between the server and the isolated browser. **Required** by `docker-compose.yml`. |

</details>

<details>
<summary><b>AI mode</b></summary>

Any OpenAI-compatible API works: OpenAI, OpenRouter, a local Ollama or LM Studio, and others. The query and the top results are sent to it directly, not through Tor. Users can also bring their own endpoint in Settings.

| Variable | Default | What it does |
|---|---|---|
| `AI_ENDPOINT` | | Base URL, e.g. `http://host.docker.internal:11434` for Ollama on the host. Empty: AI is off for users without their own endpoint. |
| `AI_MODEL` | | Model name, e.g. `llama3.2`. Required together with `AI_ENDPOINT`. |
| `AI_PLAN_MODEL` | | Optional smaller, faster model on the same endpoint that plans the extra searches. Defaults to `AI_MODEL`. |
| `AI_TIMING` | | Set to log how long each step of an AI mode answer takes. |
| `AI_KEY` | | Bearer key, only if the service needs one. |
| `AI_CACHE_MAX` | `400` | Finished answers kept in memory, encrypted with a secret only the asking browser holds. |
| `AI_CACHE_HOURS` | `6` | How long they are kept. |

</details>

<details>
<summary><b>Maps</b></summary>

Every map request goes through this server: browsers never contact a tile or routing provider.

| Variable | Default | What it does |
|---|---|---|
| `MAP_VECTOR_URL` | OpenFreeMap | Vector tiles for the default style: a TileJSON URL or a `{z}/{x}/{y}` template. `off`: raster only. |
| `MAP_VECTOR_KEY` | | Put in place of `{key}` in `MAP_VECTOR_URL` and `MAP_GLYPHS_URL`. |
| `MAP_VECTOR_SCHEMA` | from the URL | `openmaptiles` (OpenFreeMap, MapTiler, Stadia) or `protomaps`. |
| `MAP_GLYPHS_URL` | OpenFreeMap | Label fonts, `{fontstack}/{range}`. |
| `MAP_VECTOR_CREDIT` | by provider | Attribution shown after "© OpenStreetMap". |
| `MAP_PMTILES` | | A local PMTiles file instead of `MAP_VECTOR_URL`; cut one with `bun scripts/map-extract.js --area=istanbul --out=data/map.pmtiles`. |
| `MAP_TILE_URL` | OpenStreetMap | Raster tiles for the "Standard" style and the fallback. |
| `MAP_SAT_URL` | EOX Sentinel-2 | Satellite tiles (non-commercial licence). `off` hides the style. |
| `ROUTE_URL` | routing.openstreetmap.de | OSRM server for directions (`{profile}`, `{coords}`). |
| `TRANSIT_URL` | Transitous | MOTIS server for public transport. |
| `TRANSIT_CONTACT` | | Contact address Transitous asks for in the user agent. |
| `TRANSIT_DAILY` | `720` | Daily requests to public Transitous; transit pauses until the next UTC day past it. |
| `MAP_CONTACT` | `TRANSIT_CONTACT` | Contact for the tile servers' user agent (OSM tile policy). |
| `FOURSQUARE_KEY` | | Adds Foursquare ratings, categories and hours to place details. |

</details>

<details>
<summary><b>Optional engines</b></summary>

| Variable | What it does |
|---|---|
| `GOOGLE_CSE_CX` | Your Google Programmable Search engine id. Empty: a public one. |
| `GOOGLE_CSE_KEY` | Its API key. Empty: the keyless way, which Google sometimes blocks. |
| `MARGINALIA_KEY` | Enables Marginalia (small, non-commercial web). The key is free on request. |

</details>

<details>
<summary><b>Private view</b></summary>

A mode set to `false` is refused by the server and disappears from every menu. If a user asks for a disabled mode, an allowed one opens instead.

| Variable | Default | What it does |
|---|---|---|
| `ENC_SPY_PRIVATE` | `true` | Page fetched through Tor, scripts removed. |
| `ENC_SPY_READER` | `true` | Article text only. |
| `ENC_SPY_LIVE` | `true` | The real page, scripts and all, in an isolated browser streamed to you. |
| `ENC_SPY_SOUND` | `true` | Sound in the live view. |
| `ENC_SPY_DIRECT` | `true` | `false`: no direct links to sites, and private view cannot be turned off. |
| `ENC_SPY_VIEW` | `true` | Default: results open in private view. |
| `ENC_SPY_MODE` | `private` | Default mode: `private`, `reader` or `live`. |
| `ENC_LIVE_SESSIONS` | `3` | Isolated browsers open at once, for all users (1–50). |
| `ENC_LIVE_MEMORY` | `1536m` | Memory for all of them together. Raise it with the session count. |
| `ENC_LIVE_IDLE_MIN` | `5` | Minutes without input before a session closes. |
| `ENC_LIVE_MAX_MIN` | `20` | Longest session, in minutes. |
| `ENC_LIVE_QUALITY` | `65` | Picture quality, 20–95. Higher uses more bandwidth. |
| `RENDER_NO_SANDBOX` | `0` | Leave at `0`. `1` turns off Chromium's own sandbox, only for hosts where it cannot start. |

</details>

<details>
<summary><b>User setting defaults and locks</b> (<code>ENC_&lt;SETTING&gt;</code>)</summary>

Each `ENC_<SETTING>` sets an instance-wide **default**: new users get it, and anyone can still change it.

To stop users from changing a setting, list it in `ENC_DISABLED_SETTINGS` without the `ENC_` prefix, e.g. `theme,lang,tor_only,engines` or `all`. Locked settings show a lock in Settings. Network and privacy settings in the first group are also **enforced by the server**, so they cannot be bypassed with a custom request.

```sh
ENC_THEME=dark                        # dark for new users, anyone can switch
ENC_TOR_ONLY=true                     # every engine request through Tor…
ENC_DISABLED_SETTINGS=tor_only,lang   # …and users cannot turn it off or change the language
```

| Group | Variables (built-in default) |
|---|---|
| **Network & privacy** | `ENC_TOR_ONLY` (`false`) · `ENC_LANG` (`tr-TR`) · `ENC_SAFE` (`1`; 0 off, 1 moderate, 2 strict) · `ENC_DISABLED_ENGINES` (e.g. `google,bing`; locked as `engines`) · `ENC_BANGS` (`true`) · `ENC_AUTOCOMPLETE` (`true`) · `ENC_SUGGEST_FROM` (bing, brave, duckduckgo, google, kagi, mwmbl, wikipedia, yandex, naver, baidu, 360search, seznam) · `ENC_TRENDS` (`true`) · `ENC_INSTANT` (`true`) |
| **Features** (`false` removes them) | `ENC_CUSTOM_ENGINES` · `ENC_CUSTOM_CATS` · `ENC_CUSTOM_BANGS` · `ENC_GCSE` (all `true`) |
| **Results** | `ENC_BLOCKED` · `ENC_BOOSTED` · `ENC_LOWERED` (site lists) · `ENC_DIVERSITY` (`true`) · `ENC_CLEAN_LINKS` (`true`) · `ENC_SLOP_FILTER` (`true`) · `ENC_SMALL_WEB` (`false`) · `ENC_PAYWALL` (`true`) · `ENC_ARCHIVE_LINK` (`true`) · `ENC_NEW_TAB` (`false`) |
| **History** | `ENC_NO_HISTORY` (`false`) · `ENC_KEEP_HISTORY` (`false`) · `ENC_KEEP_CHATS` (`true`) · `ENC_MARK_VISITED` (`false`) |
| **Results page** | `ENC_INFO_PANEL` · `ENC_ENGINE_PANEL` · `ENC_SITELINKS` · `ENC_FAVICONS` · `ENC_RELATED` · `ENC_WEB_NEWS` · `ENC_WEB_SOCIAL` · `ENC_DISCUSSIONS` · `ENC_MEDIA` · `ENC_MAP_VIEW` (all `true`) · `ENC_PLACE_OFF` (osm, wikidata, wikipedia, commons, foursquare) · `ENC_DEV_LOG` (`false`) |
| **Look** | `ENC_UI` (`tr`; tr en de fr es pt it nl pl ru uk az ja ko zh) · `ENC_THEME` (`system`; light, dark, black, tokyo, catppuccin, dracula, nord, gruvbox…) · `ENC_LAYOUT` (`classic` \| `kit`) · `ENC_ACCENT` (`#12A594`) · `ENC_RADIUS` (`pill`) · `ENC_SCALE` (`m`) · `ENC_DENSITY` (`comfortable`) · `ENC_MOTION` (`system`) |

> Upgrading from an older version? Variables named `OSE_*` are still read as `ENC_*` and print a warning at start; rename them when you can.

</details>

<details>
<summary><b>Only without Docker</b></summary>

`docker-compose.yml` and the `Dockerfile` already set these. Do not put them in `.env` when using Docker: `PORT` or `HOST` there makes the site unreachable.

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `8888` | Port to listen on. |
| `HOST` | `127.0.0.1` | `0.0.0.0` listens on every network. |
| `TOR_PROXY` | | Tor's HTTP proxy, e.g. `http://127.0.0.1:8118`. Empty: no Tor, so no private view. |
| `RENDER_URL` | | The isolated browser, e.g. `ws://127.0.0.1:9300`. Empty: no live view. |
| `DATA_DIR` | `data` | Where generated keys are kept. |
| `WEB_DIST` | `web/dist` | Folder of the built web app. |
| `API_URL` | `http://127.0.0.1:8888` | Backend used by `astro dev`. |
| `NO_COLOR` / `FORCE_COLOR` | | Terminal colours off / always on. |
| `RENDER_PROXY`, `RENDER_MAX`, `RENDER_IDLE_MIN`, `RENDER_MAX_MIN`, `RENDER_QUALITY` | | For `render/controller.js` run on its own. Compose fills them from `ENC_LIVE_*`. |

</details>

## Deploying from GitHub

A push to `main` runs the tests, builds the three images (`encriva`, `-tor`, `-render`) into GHCR and asks the
server to run them. The server pulls them, starts them, waits until they are healthy and goes back to the
previous images if they are not. The server's address appears at no step:

- **No inbound port.** The deployer (`deploy/deployer.ts`) has no route to the internet: its only network is
  internal, shared with Tor. GitHub reaches it through a second onion service that Tor serves only to the CI's
  client key (Tor client authorization). Without that key the address cannot even be looked up.
- **Pulls go through Tor.** GHCR sees a Tor exit, not the server.
- **Signed, single-use requests** (HMAC with `DEPLOY_SECRET`, five-minute window, no replays), images only from
  this repository and only by digest. A wrong signature gets a plain 404.
- **No lasting registry credential on the server.** The deploy job sends its own read-only token, which
  expires when the job ends.
- **Nothing to leak in GitHub.** The workflow holds no IP or host name; the onion address is a secret, so it is
  masked in the logs.

Setup, once:

1. On your own computer: `bun scripts/deploy-keys.ts`. It prints the lines for the server and for GitHub.
2. On the server, put `DEPLOY_SECRET`, `DEPLOY_CLIENT_KEY` and `DEPLOY_DIR` in `.env`, then
   `docker compose --profile deploy up -d --build`.
3. Read the deploy address once: `docker compose exec tor cat /var/lib/tor/deploy/hostname`.
4. In GitHub, under Settings › Environments › `production`, add the secrets `DEPLOY_SECRET`, `DEPLOY_AUTH_KEY`
   and `DEPLOY_ONION`. Until they are set, pushes still build the images but deploy nothing.

The first manual run (Actions › CI › Run workflow) deploys all three images; later pushes replace Tor and the
renderer only when their folder changed. A changed `docker-compose.yml` or `.env` is still copied to the
server by hand.

What this does not hide: if your domain's DNS record points straight at the server, the address is public
anyway. Put the site behind a proxy or tunnel, and copy files to the server with `scp` rather than cloning
from GitHub on it, which would show GitHub its address.

## Development

Requires [Bun](https://bun.sh) 1.3+.

```sh
bun install && bun install --cwd web
bun run dev        # builds the web app, then runs the server with --watch
bun test           # test suite
bun run check      # strict TypeScript check of the server
```

```
src/            Bun + Elysia server
├─ routes/      HTTP routes as Elysia plugins (search, info, maps, spy, ai, web)
├─ engines/     engine catalog and adapters
├─ lib/html.ts  fast HTML parsing (htmlparser2 + css-select)
└─ core.ts      fan-out, merging, ranking, engine health
web/            Astro + React 19 + Tailwind v4 front end, built statically and served same-origin
render/         isolated Chromium for the live view
tor/            Tor container config
test/           bun test suites
```

**API**: `POST /api/search` · `POST /api/stream` (NDJSON) · `GET /api/health` · `GET /api/engines` · `GET /api/bangs`.

## License

Encriva is free software under the [GNU AGPL v3.0 or later](LICENSE). If you run it as a public service, you must offer its source code to your users.
