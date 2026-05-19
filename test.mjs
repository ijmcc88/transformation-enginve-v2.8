import assert from 'node:assert/strict';
import {
  PROGRAMME_MODES, makeRows, generateTrainingPlan, generateDietPlan, buildShoppingList, validateReport,
  mealNutrition, dailyTemplate, roundNutrition, offPlanWarnings, reportSummary, WORKOUTS, DIET_TEMPLATES
} from './engine.mjs';

const settings = { startDate: '2026-06-01', weeks: 1, mode: 'hardShred', workoutTemplate: PROGRAMME_MODES.hardShred.workoutTemplate, dietTemplate: PROGRAMME_MODES.hardShred.dietTemplate };
let rows = makeRows(settings.startDate, settings.weeks).map((r) => ({ ...r, shift: 'Off', equipment: 'Full gym' }));
assert.equal(rows.length, 7, '1-week plan should create 7 rows');
let training = generateTrainingPlan(rows);
assert.equal(training.filter((r) => ['Upper Push','Lower + Core','Upper Pull','Super Arms'].includes(r.session)).length, 4, 'full-gym week should schedule 4 lifts');
assert.equal(training.filter((r) => r.session === 'Cardio/Swim').length, 1, 'full-gym week should schedule cardio/swim');
let diet = generateDietPlan(rows, training, settings);
assert.equal(diet.length, 7, 'diet should preserve row count');
assert.ok(diet[0].nutrition.kcal >= 1750, 'full Hard Shred day should not be an accidental 880 kcal day');
assert.ok([1780,1834,1884,1839,1886].includes(diet[0].nutrition.kcal), 'Hard Shred should use exact uploaded weekday macro targets');
const partialRows = rows.map((r, i) => i === 1 ? { ...r, mealsMode: 'select', meals: { breakfast: true, lunch: true, snack: true, dinner: false } } : r);
const partialDiet = generateDietPlan(partialRows, training, settings);
assert.equal(partialDiet[1].isPartial, true, 'selected meals should create a partial day');
assert.ok(partialDiet[1].nutrition.kcal < diet[1].nutrition.kcal, 'partial day should reduce planned kcal');
assert.ok(roundNutrition(mealNutrition('hsThuBreakfast')).protein >= 50, 'Hard Shred yoghurt breakfast should be high protein');
let shopping = buildShoppingList(diet, {}, rows.slice(0,7).map((r) => r.date), {});
assert.ok(shopping.some((item) => item.label.includes('Yoghurt')), 'shopping list should include yoghurt');
assert.ok(shopping.some((item) => item.amount.includes('Exact use:') && item.amount.includes('buy')), 'shopping list should show exact use and rounded buy guidance');
assert.ok(shopping.some((item) => item.label.includes('rice') && item.amount.includes('dry rice')), 'rice shopping should show cooked-to-dry estimate');
const mealStatus = {};
diet[0].selectedMeals.forEach((key) => mealStatus[`${diet[0].date}:${key}`] = { status: 'done_on_plan', note: '' });
shopping = buildShoppingList(diet, mealStatus, [diet[0].date], {});
assert.equal(shopping.length, 0, 'completed/locked meals should be excluded from live shopping');
const workoutStatus = {};
training.filter((r) => r.session !== 'Rest / flexible').forEach((r) => workoutStatus[r.date] = { status: 'completed', note: '' });
const allMealStatus = {};
diet.forEach((day) => day.selectedMeals.forEach((key) => allMealStatus[`${day.date}:${key}`] = { status: 'done_on_plan', note: '' }));
const valid = validateReport({ trainingPlan: training, dietPlan: diet, workoutStatus, mealStatus: allMealStatus, partialReasons: {}, alcoholStatus: 'Within plan', subjectiveNote: 'Good week' });
assert.equal(valid.canGenerate, true, 'complete report fields should allow generation');
const invalid = validateReport({ trainingPlan: training, dietPlan: partialDiet, workoutStatus, mealStatus: allMealStatus, partialReasons: {}, alcoholStatus: 'Within plan', subjectiveNote: 'Good week' });
assert.equal(invalid.canGenerate, false, 'partial day should require explanation');
const offWarnings = offPlanWarnings(partialDiet.map((d) => ({ ...d, selectedMeals: [] })), {});
assert.ok(offWarnings.length > 0, 'off-plan equivalent should create warning when >2/week');
assert.ok(reportSummary({ trainingPlan: training, dietPlan: diet, workoutStatus, mealStatus: allMealStatus, partialReasons: {} }).plannedLifts === 4, 'summary should count planned lifts');
assert.equal(WORKOUTS['Cardio/Swim'].length, 3, 'cardio/swim should have three parts');
assert.ok(dailyTemplate('performanceCut', 0, 'Lower + Core').dinner, 'performance diet should generate dinner');
assert.equal(DIET_TEMPLATES.hardShred, 'Hard Shred Diet', 'Hard Shred label should be present');
console.log('Transformation Engine v2.8 self-tests passed.');
