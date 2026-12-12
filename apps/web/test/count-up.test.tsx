import { act, render, screen } from '@testing-library/react';

import { CountUp, parseFigure } from '@/components/ui/count-up';

import { installFakes } from './helpers/observer';

let fakes: ReturnType<typeof installFakes>;

beforeEach(() => {
  fakes = installFakes();
});

afterEach(() => jest.restoreAllMocks());

describe('parseFigure', () => {
  it.each([
    ['90.7%', { prefix: '', target: 90.7, decimals: 1, suffix: '%' }],
    ['145 ms', { prefix: '', target: 145, decimals: 0, suffix: ' ms' }],
    ['$37.85', { prefix: '$', target: 37.85, decimals: 2, suffix: '' }],
  ])('splits %s', (value, expected) => {
    expect(parseFigure(value)).toEqual(expected);
  });

  it('returns null without a number', () => {
    expect(parseFigure('n/a')).toBeNull();
  });
});

describe('CountUp', () => {
  it('starts at zero, counts to the value in view, and always reads the value aloud', () => {
    const { container } = render(<CountUp value="90.7%" />);
    const visible = container.querySelector('[aria-hidden="true"]');
    expect(visible).toHaveTextContent('0.0%');
    expect(screen.getByText('90.7%')).toHaveClass('sr-only');

    act(() => fakes.report(true));
    expect(visible).toHaveTextContent('90.7%');
  });

  it('shows the value straight away under reduced motion', () => {
    fakes.setReducedMotion(true);
    const { container } = render(<CountUp value="145 ms" />);
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('145 ms');
  });
});
