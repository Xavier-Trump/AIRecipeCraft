import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cuisines,
  defaultFilters,
  flavors,
  levels,
  matchesFilters,
  restoreFilters,
  type Filters,
} from './filters.ts'
import { assess, freshPlan, menus } from './plan.ts'

function candidate(menuId: string, recipeId: string, swapped = false) {
  const menu = menus.find(item => item.id === menuId)
  assert.ok(menu)
  const recipe = menu.recipes.find(item => item.id === recipeId)
  assert.ok(recipe)
  const plan = freshPlan(menu)
  if (swapped) plan.swapped = [recipe.id]
  return assess(recipe, plan)
}

test('restoring filters accepts only listed options and safe positive limits', () => {
  assert.deepEqual(cuisines, ['中餐', '西餐', '日韩', '东南亚'])
  assert.deepEqual(flavors, ['辣', '甜', '咸', '酸', '清淡'])
  assert.deepEqual(levels, ['新手友好', '家常菜', '大厨级'])
  assert.deepEqual(defaultFilters, { cuisine: '', flavor: '', level: '', limit: 0 })
  assert.deepEqual(restoreFilters(), defaultFilters)

  const valid: Filters = { cuisine: '中餐', flavor: '甜', level: '新手友好', limit: 15 }
  assert.deepEqual(restoreFilters(valid), valid)

  assert.deepEqual(restoreFilters({
    cuisine: '火星菜',
    flavor: '苦',
    level: '地狱级',
    limit: 0,
  }), defaultFilters)

  for (const limit of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(restoreFilters({ limit }).limit, 0)
  }
  assert.equal(restoreFilters({ limit: 1 }).limit, 1)
  assert.equal(restoreFilters({ limit: Number.MAX_SAFE_INTEGER }).limit, Number.MAX_SAFE_INTEGER)
})

test('filters combine cuisine, flavor, level and an inclusive positive time limit with AND', () => {
  const dish = candidate('quick', 'tomato')
  assert.equal(dish.time, 12)

  const exact: Filters = { cuisine: '中餐', flavor: '酸', level: '新手友好', limit: 12 }
  assert.equal(matchesFilters(dish, exact), true)
  assert.equal(matchesFilters(dish, { ...exact, cuisine: '西餐' }), false)
  assert.equal(matchesFilters(dish, { ...exact, flavor: '咸' }), false)
  assert.equal(matchesFilters(dish, { ...exact, level: '家常菜' }), false)
  assert.equal(matchesFilters(dish, { ...exact, limit: 11 }), false)
  assert.equal(matchesFilters(dish, { ...exact, limit: 13 }), true)

  assert.equal(matchesFilters(dish, defaultFilters), true)
  assert.equal(matchesFilters(dish, { ...defaultFilters, limit: -5 }), true)
  assert.equal(matchesFilters(dish, { ...defaultFilters, limit: Number.NaN }), true)
})

test('explicit demo mappings cover every base and swapped variant', () => {
  const cases: ReadonlyArray<readonly [string, string, boolean, readonly string[]]> = [
    ['quick', 'tomato', false, ['甜', '酸']],
    ['quick', 'tomato', true, ['甜', '酸']],
    ['quick', 'pepper', false, ['咸']],
    ['quick', 'pepper', true, ['咸', '甜']],
    ['quick', 'rice', false, ['咸']],
    ['quick', 'rice', true, ['清淡']],
    ['fridge', 'tofu', false, ['清淡', '甜']],
    ['fridge', 'tofu', true, ['清淡', '甜']],
    ['fridge', 'greens', false, ['清淡']],
    ['fridge', 'greens', true, ['清淡']],
    ['fridge', 'pork', false, ['咸']],
    ['fridge', 'pork', true, ['咸', '甜']],
  ]

  for (const [menuId, recipeId, swapped, expected] of cases) {
    const dish = candidate(menuId, recipeId, swapped)
    const expectedSet = new Set(expected)
    for (const flavor of flavors) {
      assert.equal(
        matchesFilters(dish, { ...defaultFilters, flavor }),
        expectedSet.has(flavor),
        `${dish.variant} should ${expectedSet.has(flavor) ? '' : 'not '}match ${flavor}`,
      )
    }
  }
})

test('known swaps use their mapped profile instead of the inherited base flavor', () => {
  const rice = candidate('quick', 'rice', true)
  assert.equal(rice.flavor, '葱香咸鲜')
  assert.equal(matchesFilters(rice, { ...defaultFilters, flavor: '清淡' }), true)
  assert.equal(matchesFilters(rice, { ...defaultFilters, flavor: '咸' }), false)
})

test('unknown future variants fall back to substring matching on dish flavor', () => {
  const future = { ...candidate('quick', 'tomato'), variant: 'future-spicy', flavor: '香辣鲜香' }
  assert.equal(matchesFilters(future, { ...defaultFilters, flavor: '辣' }), true)
  assert.equal(matchesFilters(future, { ...defaultFilters, flavor: '甜' }), false)
  assert.equal(matchesFilters(future, { ...defaultFilters, flavor: '清淡' }), false)

  const inheritedName = { ...future, variant: 'constructor' }
  assert.equal(matchesFilters(inheritedName, { ...defaultFilters, flavor: '辣' }), true)
})
