# ModelGuard Website

Promotional / portfolio website for ModelGuard, built with the stack listed
in the project proposal: React, TypeScript, Vite, and Tailwind CSS. This is
a separate, standalone site from the application in `../frontend` (no auth,
no API calls); it exists to present the product, not to run it.

## Stack

- React 19 + TypeScript
- Vite 8
- Tailwind CSS v4 (CSS-first config, see `src/index.css`)

## Structure

```
src/
  components/   one file per section (Nav, Hero, RigorBand, SlimBar,
                FeatureSection, Stack, ClosingCTA, Footer)
  assets/       the three brand photos used on the page
  index.css     Tailwind import + custom theme tokens (ivory/dark/blue)
                and the small set of reusable utility classes (buttons,
                tickets, stickers, polaroid frame)
  App.tsx       assembles the sections
```

## Run it

```bash
npm install
npm run dev       # http://localhost:5173
npm run build      # production build to dist/
```

## Notes

- Colors, layout, and copy were ported directly from the reviewed design
  (ivory/night-bordeaux/cool-horizon palette), not re-derived from scratch,
  so this should match what was approved before implementation.
- All internal links are same-page anchors (`#platform`, `#rigor`, `#workflow`,
  `#stack`); there is no external CTA destination configured yet since the
  repo is private and there's no live deploy. Update `App.tsx`'s components
  once there's somewhere real to point to.
