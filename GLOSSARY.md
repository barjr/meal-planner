# Glossary

Domain terms used across the code, tests and docs.

**Store planner**: plans, re-prices and costs meals for one Kroger store. It is the store-agnostic planner, bound to that store's recipes, prices and substitutes.
_Avoid_: plan service, week pricing.

**Goal**: what a person is eating for: maintenance, cutting (a calorie deficit) or bulking (a surplus). Sets their calorie target and macro split.
_Avoid_: diet (that word means a dietary restriction such as vegetarian), plan type.

**Maintenance calories**: the daily calories a person enters, the amount that holds their weight. A goal adjusts it into their calorie target.

**Macro targets**: daily grams of protein, carbs and fat a person aims for, from their goal, body weight or numbers set by hand.
_Avoid_: macros goal, nutrition targets.

**Macro accuracy**: 1 − the mean of |planned − target| / target over protein, carbs and fat. The macro counterpart of calorie accuracy.
