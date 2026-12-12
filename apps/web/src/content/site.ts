/**
 * Everything the landing page says, in one place. The stats are measured results from
 * the repository's benchmark reports; `test/stats.test.ts` fails if they drift from
 * docs/planner-results.md or docs/measurements/savings.md.
 */

export const REPO_URL = 'https://github.com/barjr/meal-planner';

export const nav = [
  { label: 'Features', href: '#features' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Results', href: '#results' },
  { label: 'GitHub', href: REPO_URL },
];

export type Stat = { value: string; label: string; source: string };

export const stats: Stat[] = [
  {
    value: '90.7%',
    label: 'of plans land at or under budget',
    source: 'planner-results: Plans within budget',
  },
  {
    value: '91.4%',
    label: 'average calorie accuracy',
    source: 'planner-results: Average calorie accuracy',
  },
  {
    value: '50.5%',
    label: 'cheaper than shopping recipe by recipe',
    source: 'savings: Average saving',
  },
  {
    value: '191 ms',
    label: 'median time to plan a full week',
    source: 'planner-results: Planning time, median',
  },
];

export type Feature = {
  icon: 'budget' | 'store' | 'leaf' | 'swap' | 'list' | 'video';
  title: string;
  body: string;
};

export const features: Feature[] = [
  {
    icon: 'budget',
    title: 'Hard budget, soft calories',
    body: 'The planner treats your budget as a limit and calories as a target, then searches for the best week that fits both.',
  },
  {
    icon: 'store',
    title: 'Live Kroger prices',
    body: 'Every ingredient is priced at the store you pick, refreshed daily, with the update time shown.',
  },
  {
    icon: 'leaf',
    title: 'Less waste',
    body: 'Meals share ingredients, so one bag of spinach covers two recipes. Whole packages, and staples counted once.',
  },
  {
    icon: 'swap',
    title: 'Swap anything',
    body: 'See every recipe that fits a slot. Ones that would break the budget are flagged, not hidden.',
  },
  {
    icon: 'list',
    title: 'Shopping list by aisle',
    body: 'Grouped by store section with per-item prices, price per ounce and a total.',
  },
  {
    icon: 'video',
    title: 'Creator credits',
    body: 'Recipes inspired by TikTok creators credit them and play the original video in the official embed.',
  },
];

export const steps = [
  {
    title: 'Set your budget and household',
    body: "Enter a weekly budget and each person's daily calories and diet.",
  },
  {
    title: 'Get a plan, swap what you like',
    body: 'Swap any meal and see budget left and calories planned before you commit.',
  },
  {
    title: 'Shop the list or fill your cart',
    body: 'A list by store aisle with Kroger prices, or one tap to fill your kroger.com cart.',
  },
];
