import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { stats } from '@/content/site';

/**
 * The landing page quotes measured results. These tests read the benchmark reports
 * the numbers come from, so a re-run of `pnpm measure:planner` or `measure:savings`
 * that changes them fails here until the page is updated too.
 */
const docs = join(__dirname, '..', '..', '..', 'docs');
const plannerResults = readFileSync(join(docs, 'planner-results.md'), 'utf8');
const savings = readFileSync(join(docs, 'measurements', 'savings.md'), 'utf8');

/** The last cell of the first table row whose first cell starts with `label`. */
function lastCell(markdown: string, label: string): string {
  const row = markdown
    .split('\n')
    .find((line) => line.startsWith('|') && line.split('|')[1]?.trim().startsWith(label));
  if (!row) throw new Error(`No row starting with "${label}"`);
  const cells = row
    .split('|')
    .map((cell) => cell.trim())
    .filter(Boolean);
  return cells[cells.length - 1];
}

const valueOf = (label: string) => stats.find((s) => s.label === label)?.value;

describe('stats match the benchmark reports', () => {
  it('plans within budget', () => {
    expect(valueOf('of plans land at or under budget')).toBe(
      lastCell(plannerResults, 'Plans within budget'),
    );
  });

  it('calorie accuracy', () => {
    expect(valueOf('average calorie accuracy')).toBe(
      lastCell(plannerResults, 'Average calorie accuracy'),
    );
  });

  it('saving vs. buying recipe by recipe', () => {
    const cell = lastCell(savings, 'Average saving'); // e.g. **50.5%** ($119.40 a week)
    expect(valueOf('cheaper than shopping recipe by recipe')).toBe(cell.match(/[\d.]+%/)?.[0]);
  });

  it('median planning time', () => {
    const cell = lastCell(plannerResults, 'Planning time'); // e.g. 145 / 528 ms
    expect(valueOf('median time to plan a full week')).toBe(`${cell.split('/')[0].trim()} ms`);
  });
});
