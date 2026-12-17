# Performance and accessibility

## Lighthouse audit

Lighthouse 12, mobile preset (simulated slow 4G, mid-range phone), against the production build served by `vite preview`. Scores out of 100.

| Page | Performance | Accessibility | Best practices | SEO | Page weight |
|---|---|---|---|---|---|
| Home, before | 93 | 100 | 100 | 92 | 274 KiB |
| Home, after | 93 | 100 | 100 | **100** | **259 KiB** |
| Contact, before | 94 | 100 | 100 | 91 | 264 KiB |
| Contact, after | 94 | 100 | 100 | **100** | **250 KiB** |
| Sign in, before | 97 | 95 | 100 | 91 | 324 KiB |
| Sign in, after | **98** | **100** | 100 | **100** | **245 KiB** |

**Reading the scores.** Accessibility and best practices were already high because the A02 design was built around WCAG contrast. Performance is held back mainly by first contentful paint (about 2.0 to 2.5 s on the simulated slow connection), which comes from downloading and running the JavaScript bundle. The same pages served through the production nginx config (gzip on, which cuts the main script from 248 kB to 84 kB) scored the same: Home 92, Sign in 97, so the remaining cost is mostly JavaScript start-up time rather than download size.

## Improvements made because of the audit

1. **Code splitting (performance).** Before, every page was in one 416 kB JavaScript file. Every signed-in page is now loaded with `React.lazy` only when first opened, so the public pages no longer download the app. Page weight dropped on every page measured (Sign in: 324 to 245 KiB).
2. **Image optimisation (performance).** The sign-in photo was a 129 kB JPEG at 736x977 px, shown at 480x300. It is now a 600 px wide WebP of 62 kB. The home hero image has `fetchpriority="high"` because it is the largest element.
3. **robots.txt (SEO).** Lighthouse reported an invalid robots.txt (the app returned the HTML page for it). A real `public/robots.txt` now allows the public pages and disallows app pages. SEO went from 91-92 to 100 on all three pages.
4. **Touch target size (accessibility).** The password Show/Hide button was smaller than the 24x24 px minimum. It now has a 44x32 px target. Sign-in accessibility went from 95 to 100.
5. **Removed two libraries.** Tailwind CSS and Recharts were replaced by the single A02 stylesheet and a small SVG chart, which also removed the 500 kB bundle warning noted in `docs/scope-cuts.md`.

Full HTML reports: `docs/web-engineering/lighthouse/`.

## Accessibility checks beyond Lighthouse

- **axe-core** (WCAG 2.0/2.1 A and AA rules) run with Playwright on 42 page and screen-size combinations (public pages, sign in and every app page including Admin, at 1440, 768 and 390 px): 0 violations after the table-region fix above.
- **No horizontal overflow** on any of those 42 combinations (checked as `scrollWidth - innerWidth`).
- **Keyboard:** skip link on every page; visible focus ring; dialogs trap focus, close with Escape and return focus; tabs on the model page use arrow keys; dropdowns close with Escape.
- **Labels and alt text:** every input has a `<label for>` or a screen-reader label; errors are tied to inputs with `aria-describedby`; status badges always include text, never colour alone; decorative icons are `aria-hidden`.
- **Contrast:** Night Bordeaux on Ivory is 12.9:1; accent text uses Horizon Ink (#2F5F8F, 5.9:1), as documented in A02.
