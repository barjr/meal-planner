# Landing site

A one-page marketing site for the meal planner: hero with the app's real screens,
measured results, features, how it works and a call to action.

**Stack:** Next.js (App Router, static export), Tailwind CSS v4 and shadcn/ui
conventions (`components.json`, `cn()` and a `cva` button), so components from
[shadcn/ui](https://ui.shadcn.com) or [21st.dev](https://21st.dev) can be added with
`pnpm dlx shadcn@latest add <url>`. Colours and fonts match the mobile app's theme.

```bash
pnpm --filter @meal-planner/web dev        # http://localhost:3000
pnpm --filter @meal-planner/web test
pnpm --filter @meal-planner/web build      # static site in apps/web/out/
```

## Layout

```
src/app/                 Root layout (fonts, metadata), page and global styles/tokens
src/components/site/     Page sections: navbar, hero, stats, features, how it works, CTA
src/components/ui/       Reusable pieces: Button, SectionHeading, Reveal
src/content/site.ts      All copy, stats and links in one place
public/screens/          App screenshots (copied from docs/images)
```

## Animations

- **On load:** the hero's badge, headline, text, buttons and phones fade up in a stagger,
  and the two stat cards float.
- **Scroll-linked:** a progress bar under the navbar fills as you scroll, and the hero's
  phones fan apart while its stat cards drift (`hero-phones.tsx`).
- **Scroll-triggered:** as you scroll down, each section below the hero glides up and
  fades in as one piece (`<Reveal variant="section">`), then its items cascade in after
  it. Reveals run the first time content scrolls into view (IntersectionObserver, no animation library), with `up`, `left`,
  `right` and `scale` variants and staggered delays. The results count up from zero
  (`<CountUp>`); screen readers get the final number.
- **Smooth scrolling:** [Lenis](https://github.com/darkroomengineering/lenis) eases
  mouse-wheel scrolling so a notched wheel glides instead of jumping ~100px per click,
  and in-page links glide to their section. Touch scrolling stays native. Scroll-linked
  effects write `transform` directly, at most once a frame, with no React state.
- **Reduce motion:** with "reduce motion" on (on Windows, Settings > Accessibility >
  Visual effects > Animation effects off), content still fades in but nothing moves,
  floats or counts, and scrolling stays native. Content is visible until JavaScript runs, so nothing is lost with
  scripts off.

## Tests

- `test/page.test.tsx`: the page renders one headline, its links point somewhere real,
  each stat's number sits with its own label, and every feature and step appears.
- `test/stats.test.ts`: the quoted numbers match `docs/planner-results.md` and
  `docs/measurements/savings.md`, so re-running a benchmark that changes them fails until
  the page is updated.
- `test/reveal.test.tsx` and `test/count-up.test.tsx`: content is hidden until it scrolls
  into view, then shown once; numbers count to their value; nothing is hidden without
  IntersectionObserver; reduced motion still reveals and shows final numbers at once.

## Deploying

Any static host works. On Vercel: import the repository, set the root directory to
`apps/web`, and keep the detected Next.js settings. On Netlify or GitHub Pages, publish
`apps/web/out` after `pnpm --filter @meal-planner/web build`.
