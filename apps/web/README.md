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
src/components/ui/       Reusable pieces: Button, SectionHeading
src/content/site.ts      All copy, stats and links in one place
public/screens/          App screenshots (copied from docs/images)
```

## Animations

None: the page is static. Hover states change colour only.

## Tests

- `test/page.test.tsx`: the page renders one headline, its links point somewhere real,
  and every stat, feature and step appears.
- `test/stats.test.ts`: the quoted numbers match `docs/planner-results.md` and
  `docs/measurements/savings.md`, so re-running a benchmark that changes them fails until
  the page is updated.

## Deploying

Any static host works. On Vercel: import the repository, set the root directory to
`apps/web`, and keep the detected Next.js settings. On Netlify or GitHub Pages, publish
`apps/web/out` after `pnpm --filter @meal-planner/web build`.
