# Encriva design guide

On the home page the search box is the focus; on the results page, the link titles are. While scanning the list, users should first recognise the source, then read the title and the short description. Engine details and site actions stay within reach without breaking that order.

## 1. Visual language

- Pages and panels stay in neutral tones. Separate sections with space, and rows of the same group with thin lines. Do not wrap each result in its own card.
- Turquoise is the default interaction colour. Use it for the active tab line, the focus ring, the primary action and the engine indicator. Result titles have link colours of their own.
- The home page has one fixed look: a soft glow of the accent from the top. It is not customisable. Do not add decorative effects to result lists or settings panels.
- Write short, natural copy. The source strings are Turkish (other languages come from `web/src/i18n`). Capitalise only the first word and proper names in labels. Button text names the action, e.g. “Dene” (Try), “Vazgeç” (Cancel), “Kaydet” (Save). In privacy notes, state the scope plainly; “Sadece bu tarayıcıda saklanır” (Stored only in this browser) is an example.

## 2. Colours and themes

Work from the **Encriva tokens** section of [global.css](web/src/styles/global.css). The shadcn values at the top of the file are overridden later. The table shows the base light and dark palettes; the built-in themes and a custom theme can change these values.

| CSS variable | Light | Dark | Use |
| --- | --- | --- | --- |
| `--background` | `oklch(98.6% 0 0)` | `#121214` | Page background |
| `--card` | `#ffffff` | `#18181b` | Panels |
| `--popover` | `#ffffff` | `#202023` | Popovers and menus |
| `--muted`, `--accent` | `oklch(95.5% 0 0)` | `#27272a` | Secondary surfaces, row highlight |
| `--foreground` | `oklch(19% 0 0)` | `#fafafa` | Body text |
| `--muted-foreground` | `oklch(47% 0 0)` | `#a1a1aa` | Descriptions, icons, timings |
| `--border` | `oklch(19% 0 0 / 9%)` | `#2e2e33` | Dividers |
| `--brand`, `--primary` | `#12A594` | `#12A594` | Accent the user can change |
| `--link` | `oklch(45% 0.19 264)` | `oklch(80% 0.125 258)` | Result and sitelink titles |
| `--link-visited` | `oklch(44% 0.15 310)` | `oklch(78% 0.13 312)` | When visited-link marking is on |

**Choosing a colour.** In Tailwind, `bg-accent` is a neutral surface. Use `bg-primary text-primary-foreground` for a coloured action and `text-brand-text` for coloured text on the background. In the light theme that text colour is 78% accent mixed with 22% black in OKLab; in the dark theme its OKLCH lightness is at least 0.74. Text on the accent follows `--user-ink`.

In engine states, green means success, amber a delay, red a block. Say the state in words too. Map categories use their own colours.

## 3. Type and sizes

| Role | Typeface | Size and behaviour |
| --- | --- | --- |
| Brand and page titles | Bricolage Grotesque Variable | Weight 600 in the wordmark |
| Home search field | DM Sans Variable | 17 px, 56 px tall input |
| Result title | DM Sans Variable | 19 px, 20 px from `sm` up, line height 1.3 |
| Result description | DM Sans Variable | 14.5 px, line height 1.6, at most 68ch |
| Sitelink | DM Sans Variable | 14.5 px title; from `sm` up a 15 px title and a 13 px one-line description |
| UI and helper text | DM Sans Variable | Body 15 px, source line 12–13 px, small labels 11 px |
| Timings, ids, shortcuts and bangs | JetBrains Mono Variable | Tabular figures in number columns |

Use weight 400 for normal text and 500 for emphasis. Pick icons from `lucide-react`: 16 px in rows and buttons, 14 px for small actions. An icon takes the colour of the text around it.

Build spacing in 4 px steps. Standard control `h-9`, chip `h-8`, list row `px-3 py-2`, horizontal panel padding `px-5`. Inner elements have smaller corners than their outer panel.

| Preference | Values | Default |
| --- | --- | --- |
| Corner radius | `sharp` 0.3rem · `medium` 0.625rem · `soft` and `pill` 0.9rem | `pill` |
| Text scale | `s` 93.75% · `m` 100% · `l` 106.25% | `m` |
| Result density | `comfortable` up to 3 lines · `compact` up to 2 lines | `comfortable` |
| Theme and motion | Follows the operating system at first | `system` |

Corner and scale values are applied in [index.astro](web/src/pages/index.astro) before the first paint. In new components, use the existing rounding classes and control variables rather than fixed radii.

## 4. Layouts

The home and results pages come in two looks. `useBy()` in [layout.ts](web/src/lib/layout.ts) handles the structural differences; `--seg`, `--ctl` and `--icon-r` under `[data-layout]` handle surfaces and corners.

| Look | Navigation | Results |
| --- | --- | --- |
| `classic` (default) | Horizontal tabs with a sliding line under the active one | Openly spaced rows on the page |
| `kit` | Icon navigation on the left | Results grouped on a lightly tinted shared surface |

### Home page

Keep the brand and the search field, at most 640 px wide, in the centre of the free height; the page fits the screen and never scrolls. Apps and Settings sit at the top right; the theme is chosen in Settings. The footer (`SiteFooter`) at the bottom links the source code, the privacy policy (`/privacy`) and the credits (`/credits`). The home page is not a new-tab page: it has no shortcuts, widgets or background choices.

### Search results

1. **Header.** Keep the search box within reach while scrolling. The results-page input is 44 px tall with 15 px text, 48 px from `sm` up. Custom categories follow the built-in ones.
2. **Filters.** Place the language, time and “Advanced search” controls next to the result count and timing. Show a “Reset” action when a filter is active.
3. **Content.** An instant answer, when there is one, sits above the list with an icon, a label and the key value. On wide screens the knowledge panel takes the right column; on narrow screens it joins the main flow. The engine list opens from the engine indicator next to the result count.
4. **Result row.** Start with the site icon, source name and URL path. The link title and description follow, one under the other. Break long titles inside words when needed. Show the engines behind a result in the three-dot menu. Boost, lower and block must work from the keyboard too.
5. **Sitelinks.** Use two columns. With two or three clean links show the first two, with four or more the first four. Hide the grid with fewer than two. Drop duplicate titles and unrelated language variants. On hover the right arrow moves 2 px forward.

Show image results full width, in columns that take images of different heights. The loading skeleton follows the size of the final content.

### Settings and the apps menu

- [SettingsPage.tsx](web/src/components/SettingsPage.tsx) uses grouped navigation, a content column and, on `xl` screens, a preview. Settings keeps its own layout; the preview follows the chosen search look.
- Gather a group of settings in a `Panel`. Each `Row` carries a title and a short hint on the left, and a `Toggle`, `Segmented`, `Dropdown` or input on the right. For a selected chip use `bg-brand/15 ring-1 ring-brand/40` and a check icon.
- Open an editor inside the panel with `rounded-2xl bg-background p-4`. At the bottom, “Try” and its result sit on the left, “Cancel” and “Save” on the right. Put a validation message next to the field it is about.
- [AppsMenu](web/src/components/AppsMenu.tsx) shows favourites on top and apps in three columns. Support arrow keys, Home and End. When Esc closes it, return focus to the button that opened it. App logos are shown as drawn: no backdrop is added behind them.

### Maps

[MapsPage](web/src/components/MapsPage.tsx) puts a 380 px panel on the left of the full-screen map on wide screens, and a bottom sheet on phones. Allow for the area the panel covers when centring a location. Use `overflow-clip` on the [MapView](web/src/components/MapView.tsx) container so keyboard focus does not scroll the markers.

A place type's icon and colour match in the list and on the map. The selected marker turns into a pin. Place details show only the photos, ratings, opening hours and actions the source provides; do not reserve room for missing data.

## 5. Interaction and accessibility

- Use spring motion from `motion/react` for tab indicators and switches: stiffness 400–600, damping 32–40. The soft ease-out curve is `cubic-bezier(0.23, 1, 0.32, 1)`.
- Results rise 8 px as they appear. On hover, a colour change or a small directional movement is enough. Limit transitions to the property that changes. Apply the reduced-motion preference through `MotionConfig`.
- Keep keyboard focus visible. Give icon-only actions an accessible name. Use the [shared components](web/src/components/ui/tips.tsx) for popover controls.
- An empty list gets a short explanation and, where it fits, an action to add an example. Loading, no results and a request error must look different from each other.
- Error pages (`ErrorPage.tsx`, `pages/404.astro`, `pages/429.astro`, `pages/500.astro`) use the info-page shell: the code drawn large with the owl in place of each zero, one title, one line of help, a filled primary action and a quiet second one. On 429 the retry button counts down the 60 s wait before it can be pressed. The server sends them only to browsers asking for a page; `/api/` calls, pictures and scripts keep the short text reply.

## 6. Privacy and resources

Serve fonts locally from the `@fontsource-variable` packages. Route outside images through `/img`, and allow new domains in the [image proxy](src/imgproxy.ts) list after checking them. Use the `/tile`, `/vt` and `/glyphs` endpoints for the map. Never add third-party tracking code, pixels or remotely loaded fonts.

[settings.ts](web/src/lib/settings.ts) manages user preferences and defaults. Do not put API keys, local tools or personal background images into shareable settings links.

`/privacy` (`PrivacyPage.tsx`) is a policy document: title, effective and updated dates, a short tinted summary with check marks, contents (a sticky column from lg up, a list below), then numbered sections in plain prose. What data is processed is one table (data, why, how long, shared with; one block per row on phones). Write every server-side promise as one, and say apart what a visitor can verify in the browser. Section 12 shows `/api/about` (version, commit, onion address). New data the server handles, or a new outside service, goes into the table and the third-party section in both languages.

## 7. Visual change checklist

- [ ] Try both `classic` and `kit` in the light and dark themes. With a custom accent, check that text and the focus ring stay readable.
- [ ] At 375 px width and at the large text scale, confirm the page does not overflow sideways.
- [ ] In the [search flow](web/src/components/SearchPage.tsx), try a long title, a long URL, no results, loading and an error.
- [ ] Navigate with Tab, the arrow keys and Esc. Check that the main actions work on a touch screen and with reduced motion on.
- [ ] In the network panel, confirm that new resources come from the app's own server.
