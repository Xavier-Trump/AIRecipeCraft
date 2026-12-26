import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import menus from './menus.json' with { type: 'json' };
import { calculate, type Ingredient } from './meal.ts';
import { assess, freshPlan, prepare, restoreStock, summary } from './plan.ts';

const recipes = menus.flatMap((menu) => menu.recipes);
const validUnits = new Set(['个', 'g', '根', 'mL', '瓣']);

function assertIngredient(ingredient: Ingredient): void {
  assert.ok(ingredient.name.trim(), 'ingredient name must not be empty');
  assert.ok(validUnits.has(ingredient.unit), `unsupported unit for ${ingredient.name}`);
  if (ingredient.amount === null) {
    assert.equal(ingredient.staple, true, `${ingredient.name} may be null only as a staple`);
  } else {
    assert.ok(
      Number.isFinite(ingredient.amount) && ingredient.amount > 0,
      `${ingredient.name} must have a positive amount`,
    );
  }
}

function gapSummary(needs: readonly Ingredient[], stock: readonly Ingredient[]) {
  return calculate(needs, stock).map(({ name, status, amount, unit }) => ({
    name,
    status,
    amount,
    unit,
  }));
}

test('sample menus contain complete, valid ingredients and recipes', () => {
  assert.deepEqual(menus.map((menu) => menu.id), ['quick', 'fridge']);
  for (const menu of menus) {
    assert.ok(menu.label.trim());
    assert.equal(menu.source, 'sample');
    assert.equal(menu.version, 1);
    assert.equal(menu.recipes.length, 3);

    const staples = menu.stock
      .filter((item) => item.staple)
      .map(({ name, amount, unit }) => ({ name, amount, unit }));
    assert.deepEqual(staples, [
      { name: '食用油', amount: null, unit: 'mL' },
      { name: '盐', amount: null, unit: 'g' },
      { name: '清水', amount: null, unit: 'mL' },
    ]);
    menu.stock.forEach(assertIngredient);

    for (const recipe of menu.recipes) {
      assert.ok(recipe.id.trim());
      assert.ok(recipe.name.trim());
      assert.ok(recipe.alias.trim());
      assert.ok(recipe.time > 0);
      assert.ok(recipe.level.trim());
      assert.equal(recipe.cuisine, '中餐');
      assert.ok(recipe.flavor.trim());
      assert.equal(recipe.servings, 2);
      assert.ok(recipe.needs.length > 0);
      assert.ok(recipe.steps.length > 0);
      assert.ok(recipe.steps.every((step) => step.trim().length > 0));
      recipe.needs.forEach(assertIngredient);
    }
  }
});

test('recipe and substitution IDs are unique and substitutions are complete', () => {
  const recipeIds = recipes.map((recipe) => recipe.id);
  const variantIds = recipes.map((recipe) => recipe.alternative.id);
  const allIds = [...recipeIds, ...variantIds];

  assert.equal(new Set(allIds).size, allIds.length);
  assert.deepEqual(recipeIds, ['tomato', 'pepper', 'rice', 'tofu', 'greens', 'pork']);

  for (const recipe of recipes) {
    const alternative = recipe.alternative;
    assert.ok(recipeIds.includes(recipe.id));
    assert.ok(alternative.id.trim());
    assert.ok(alternative.name.trim());
    assert.ok(alternative.alias.trim());
    assert.ok(alternative.time > 0);
    assert.ok(alternative.reason.trim());
    assert.ok(alternative.adjust.trim());
    assert.ok(alternative.flavor.trim());
    assert.ok(alternative.steps.length > 0);
    assert.ok(alternative.steps.every((step) => step.trim().length > 0));
    assert.ok(
      recipe.needs.some((need) => need.name === alternative.from),
      `${recipe.id} substitution source must be in its ingredient list`,
    );
    assertIngredient(alternative.to);
  }
});

test('tomato unit mismatch names the ingredient until the inventory is corrected', () => {
  const menu = menus[0];
  const plan = freshPlan(menu);
  const tomato = menu.recipes.find(recipe => recipe.id === 'tomato');
  assert.ok(tomato);
  const inventory = { name: '番茄', amount: 300, unit: 'g' };
  plan.stock = plan.stock.map(item => item.name === inventory.name ? inventory : item);
  const pending = assess(tomato, plan).gaps;
  assert.equal(summary(pending), '番茄待确认');
  assert.equal(pending[0].needs[0].amount, 2);
  assert.equal(pending[0].needs[0].unit, '个');
  assert.deepEqual(pending[0].stock, [inventory]);
  plan.stock = menu.stock;
  assert.equal(summary(assess(tomato, plan).gaps), '食材齐全');
});

test('restoring inventory keeps custom rows, folds aliases and protects sample staples', () => {
  const menu = menus[0];
  const custom = { name: '牛油果', amount: null, unit: '个' };
  const saved = restoreStock(menu, [
    { name: ' 西红柿 ', amount: 3, unit: '个' },
    { name: '盐', amount: 0, unit: 'g' },
    { ...custom, staple: true },
    { name: '鸡蛋', amount: -1, unit: '个' },
    { name: '坏数据', amount: 1, unit: '?' },
    { name: ' ', amount: 1, unit: 'g' },
  ]);
  const expected = menu.stock.map(row => row.name === '番茄' ? { ...row, amount: 3 } : row);
  assert.deepEqual(saved, [...expected, custom]);
  assert.deepEqual(restoreStock(menu, saved), saved);
});

test('every sample recipe image exists', () => {
  for (const recipe of recipes) {
    const imageUrl = new URL(`./images/dish-${recipe.id}.webp`, import.meta.url);
    assert.ok(existsSync(imageUrl), `Missing image: ${imageUrl.pathname}`);
  }
});

test('T03: egg dishes and the green swap calculate shortages from real menus', () => {
  const quick = menus.find((menu) => menu.id === 'quick');
  assert.ok(quick);
  const eggDishes = quick.recipes.filter(({ id }) => id === 'tomato' || id === 'pepper');
  assert.equal(
    eggDishes.flatMap((recipe) => recipe.needs).filter(({ name }) => name === '鸡蛋').length,
    2,
  );
  assert.deepEqual(
    gapSummary(eggDishes.flatMap((recipe) => recipe.needs), quick.stock),
    [{ name: '鸡蛋', status: 'buy', amount: 1, unit: '个' }],
  );

  const fridge = menus.find((menu) => menu.id === 'fridge');
  assert.ok(fridge);
  const soup = fridge.recipes.find(({ id }) => id === 'tofu');
  const greens = fridge.recipes.find(({ id }) => id === 'greens');
  assert.ok(soup);
  assert.ok(greens);
  const swapped = prepare(soup, true);
  assert.equal(swapped.time, 12);
  assert.deepEqual(swapped.steps, soup.alternative.steps);
  assert.deepEqual(
    gapSummary([...swapped.needs, ...greens.needs], fridge.stock),
    [{ name: '青菜', status: 'buy', amount: 50, unit: 'g' }],
  );
  assert.deepEqual(
    gapSummary([...prepare(soup, false).needs, ...greens.needs], fridge.stock),
    [{ name: '白菜', status: 'buy', amount: 100, unit: 'g' }],
  );
});
