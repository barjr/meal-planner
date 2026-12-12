# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People evaluating the meal planner from a link: chiefly recruiters and engineers reviewing the owner's portfolio, and anyone curious about a phone app that plans a week of meals within a grocery budget.

## Product Purpose

A one-page landing site for the Grocery Budget Meal Planner phone app. It shows the app's real screens, its measured results, its features and how it works, then points the visitor to the app and its source. Success is a visitor who understands in seconds what the app does and why it is credible.

## Positioning

The app plans a household's week at or under a grocery budget using live prices from the shopper's own Kroger store while hitting each person's calorie target, and the site can back that with measured results rather than claims.

## Operating Context

Static Next.js export (App Router), Tailwind CSS v4 and shadcn/ui conventions. All copy, stats and links live in `src/content/site.ts`. Colours and fonts match the mobile app's theme. The page is deliberately static, with no animations; hover states change colour only.

## Capabilities and Constraints

- Sections: navbar, hero with real app screens, stats, features, how it works, call to action.
- No animations (a deliberate decision by the owner).
- Product facts and terminology follow `apps/mobile/PRODUCT.md`.

## Brand Commitments

No tone of voice or brand rules beyond the existing name and the mobile app's theme (confirmed with the owner, 2026-12-12).

## Evidence on Hand

- Screens: `public/screens/` (copied from `docs/images/`).
- Measured results: `docs/planner-results.md` and `docs/measurements/` in the repo root. Quote only these numbers.
- No testimonials, user counts or press exist; do not invent any.

## Product Principles

- Show the real app, not mockups.
- Every number on the page comes from a measurement in the repo.
- Static and fast: no motion.
