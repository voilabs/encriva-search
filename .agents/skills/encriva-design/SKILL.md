---
name: encriva-design
description: Apply the Encriva design system when building or reviewing the Astro, React and Tailwind UI in web/src, including search, maps, settings and themes.
---

# Encriva design

Read [DESIGN.md](../../../DESIGN.md) before visual changes. Use its relevant sections for layout, typography, component states, Turkish copy, motion and privacy. Check the current component for exact behavior. When an intentional design change affects a shared rule, update DESIGN.md alongside it.

## Implementation

- Read the Encriva tokens block in `web/src/styles/global.css` and the active theme overrides. Use `bg-accent` for neutral hover, `text-brand-text` for emphasis and `bg-primary text-primary-foreground` for actions. Keep result links and visited links distinct.
- Check defaults in `web/src/lib/settings.ts` and first paint in `web/src/pages/index.astro`. Preserve user accent, radius, scale, density and reduced motion. Use local fonts and existing same-origin image and map endpoints.
- In `SearchApp.tsx`, use `useBy()(classic, kit)` for structural differences and layout variables for surfaces. Keep the settings preview in sync with the selected layout.
- Keep engine status beside the result count. Open the engine list on demand. Keep per-result actions in the overflow menu, accessible on focus and touch. Clamp snippets to three lines or two in compact mode.
- After `tidyLinks`, render two sitelink columns with 0, 2 or 4 items. Match the skeleton. Show descriptions from sm up. Keep the host search action independent of the grid.
- Reuse `Panel`, `Row`, `Toggle` and `Segmented` in SettingsPage and shared menus in `ui/tips.tsx`. Use the translation helper for new UI strings.
- For maps, check MapsPage, MapView, PlaceIcon and lib/mapstyle.ts together. Keep the panel inset, keyboard focus and pin coordinates aligned. Use only sourced place details.

## Verification

For visual changes, use the checklist in DESIGN.md on the affected screens. Check both layouts, light and dark themes, 375px, keyboard focus and long content. Run relevant checks such as `bun test` at the root and `bunx -p typescript tsc --noEmit` inside web. Report any skipped checks.
