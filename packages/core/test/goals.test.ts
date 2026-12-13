import {
  dailyTargets,
  GOAL_PRESETS,
  GOALS,
  isGoal,
  KCAL_PER_G,
  type DailyTargets,
} from '../src/goals';

const kcal = (t: DailyTargets) =>
  t.proteinG * KCAL_PER_G.protein + t.carbsG * KCAL_PER_G.carbs + t.fatG * KCAL_PER_G.fat;

describe('goal presets', () => {
  it.each(GOALS)('%s splits calories into shares that sum to 1', (goal) => {
    const { protein, carbs, fat } = GOAL_PRESETS[goal].split;
    expect(protein + carbs + fat).toBeCloseTo(1);
  });

  it('cuts below maintenance and bulks above it', () => {
    expect(GOAL_PRESETS.cutting.calorieFactor).toBeLessThan(1);
    expect(GOAL_PRESETS.maintenance.calorieFactor).toBe(1);
    expect(GOAL_PRESETS.bulking.calorieFactor).toBeGreaterThan(1);
  });

  it('gives cutting the highest protein share', () => {
    expect(GOAL_PRESETS.cutting.split.protein).toBeGreaterThan(
      GOAL_PRESETS.maintenance.split.protein,
    );
    expect(GOAL_PRESETS.cutting.proteinPerLb).toBeGreaterThan(
      GOAL_PRESETS.maintenance.proteinPerLb,
    );
  });

  it('recognises goal names', () => {
    expect(isGoal('cutting')).toBe(true);
    expect(isGoal('shredding')).toBe(false);
  });
});

describe('dailyTargets from the goal split', () => {
  it('maintenance keeps calories and splits 25/45/30', () => {
    expect(dailyTargets(2000, { goal: 'maintenance' })).toEqual({
      calories: 2000,
      proteinG: 125,
      carbsG: 225,
      fatG: 67,
    });
  });

  it('cutting takes 20% off and splits 35/35/30', () => {
    expect(dailyTargets(2000, { goal: 'cutting' })).toEqual({
      calories: 1600,
      proteinG: 140,
      carbsG: 140,
      fatG: 53,
    });
  });

  it('bulking adds 10% and splits 25/50/25', () => {
    expect(dailyTargets(2000, { goal: 'bulking' })).toEqual({
      calories: 2200,
      proteinG: 138,
      carbsG: 275,
      fatG: 61,
    });
  });

  it('rounds adjusted calories to the nearest 10', () => {
    expect(dailyTargets(2345, { goal: 'cutting' }).calories).toBe(1880);
    expect(dailyTargets(2345, { goal: 'bulking' }).calories).toBe(2580);
  });

  it('keeps maintenance calories exactly as entered', () => {
    expect(dailyTargets(2155, { goal: 'maintenance' }).calories).toBe(2155);
  });

  it.each(GOALS)('%s macros add back up to the calorie target', (goal) => {
    for (const maintenance of [1200, 1850, 2400, 3500]) {
      const t = dailyTargets(maintenance, { goal });
      // Each rounded gram is off by at most half a gram: 0.5 x (4 + 4 + 9) kcal.
      expect(Math.abs(kcal(t) - t.calories)).toBeLessThanOrEqual(8.5);
    }
  });
});

describe('dailyTargets with a body weight', () => {
  it('sets protein per pound and splits the rest in the goal ratio', () => {
    // Cutting: 1600 kcal, 180 g protein (720 kcal); 880 kcal left at 35:30 carbs to fat.
    expect(dailyTargets(2000, { goal: 'cutting', bodyWeightLb: 180 })).toEqual({
      calories: 1600,
      proteinG: 180,
      carbsG: 118,
      fatG: 45,
    });
  });

  it('bulking with a weight splits the rest 50:25 carbs to fat', () => {
    // 2750 kcal, 160 g protein (640 kcal); 2110 kcal left, two thirds carbs.
    expect(dailyTargets(2500, { goal: 'bulking', bodyWeightLb: 200 })).toEqual({
      calories: 2750,
      proteinG: 160,
      carbsG: 352,
      fatG: 78,
    });
  });

  it.each(GOALS)('%s keeps its carbs-to-fat calorie ratio with a weight', (goal) => {
    const t = dailyTargets(2400, { goal, bodyWeightLb: 170 });
    const { carbs, fat } = GOAL_PRESETS[goal].split;
    expect((t.carbsG * KCAL_PER_G.carbs) / (t.fatG * KCAL_PER_G.fat)).toBeCloseTo(carbs / fat, 1);
  });

  it('uses 0.8 g per lb for maintenance and bulking', () => {
    expect(dailyTargets(2500, { goal: 'maintenance', bodyWeightLb: 150 }).proteinG).toBe(120);
    expect(dailyTargets(2500, { goal: 'bulking', bodyWeightLb: 150 }).proteinG).toBe(120);
  });

  it('never goes below zero when protein alone exceeds the calories', () => {
    const t = dailyTargets(2000, {
      goal: 'cutting',
      bodyWeightLb: 700,
      overrides: { calories: 1000 },
    });
    expect(t).toEqual({ calories: 1000, proteinG: 700, carbsG: 0, fatG: 0 });
  });
});

describe('dailyTargets with numbers set by hand', () => {
  it('an overridden calorie target drives the split', () => {
    expect(dailyTargets(2000, { goal: 'maintenance', overrides: { calories: 1800 } })).toEqual({
      calories: 1800,
      proteinG: 113,
      carbsG: 203,
      fatG: 60,
    });
  });

  it('an overridden protein target wins over body weight', () => {
    const t = dailyTargets(2000, {
      goal: 'cutting',
      bodyWeightLb: 200,
      overrides: { proteinG: 150 },
    });
    expect(t.proteinG).toBe(150);
    expect(Math.abs(kcal(t) - t.calories)).toBeLessThanOrEqual(8.5);
  });

  it('fat fills what overridden carbs leave', () => {
    // 2000 kcal: 125 g protein (500) + 300 g carbs (1200) leaves 300 kcal of fat.
    expect(dailyTargets(2000, { goal: 'maintenance', overrides: { carbsG: 300 } })).toEqual({
      calories: 2000,
      proteinG: 125,
      carbsG: 300,
      fatG: 33,
    });
  });

  it('carbs fill what overridden fat leaves', () => {
    // 2000 kcal: 125 g protein (500) + 100 g fat (900) leaves 600 kcal of carbs.
    expect(dailyTargets(2000, { goal: 'maintenance', overrides: { fatG: 100 } }).carbsG).toBe(150);
  });

  it('floors the other macro at zero when one override takes every calorie left', () => {
    expect(dailyTargets(2000, { goal: 'maintenance', overrides: { carbsG: 500 } }).fatG).toBe(0);
    expect(dailyTargets(2000, { goal: 'maintenance', overrides: { fatG: 300 } }).carbsG).toBe(0);
  });

  it('keeps both carbs and fat when both are set, even if they do not add up', () => {
    const t = dailyTargets(2000, { goal: 'bulking', overrides: { carbsG: 50, fatG: 50 } });
    expect(t).toMatchObject({ carbsG: 50, fatG: 50 });
  });
});
