import test from 'node:test'
import assert from 'node:assert/strict'
import { batchKey, nextSession, readBatch } from './generation.ts'
import { freshPlan, mealDetails, menus, prepare } from './plan.ts'

const sample = menus[0]
const plan = freshPlan(sample)
const response = { requestId: 'test', source: 'fixture', recipes: sample.recipes }

test('reuse ignores presentation choices but includes stock, state, staples, servings and filters', () => {
  const key = batchKey(plan, 2)
  assert.equal(batchKey({ ...plan, stock: plan.stock.toReversed(), order: 'time', selected: ['rice'] }, 2), key)
  assert.notEqual(batchKey(plan, 4), key)
  assert.notEqual(batchKey({ ...plan, flavor: '清淡' }, 2), key)
  for (const change of [{ state: '冷冻' }, { amount: null }, { amount: 2 }, { unit: 'g' }, { staple: true }]) {
    const stock = [{ ...plan.stock[0], ...change }, ...plan.stock.slice(1)]
    assert.notEqual(batchKey({ ...plan, stock }, 2), key)
  }
})

test('a malformed or unrelated response never replaces the current recipes', () => {
  for (const data of [null, { ...response, source: 'other' }, { ...response, requestId: 'old' },
    { ...response, recipes: [] }, { ...response, recipes: [sample.recipes[0], sample.recipes[0]] },
    { ...response, recipes: [{ ...sample.recipes[0], steps: 'invalid' }] }]) {
    assert.equal(typeof readBatch(data, 'test', plan, 2), 'string')
  }
  assert.equal(typeof readBatch(response, 'test', plan, 4), 'string')
})

test('the default shortage order decides the five retained recipes before local sorting', () => {
  const recipes = Array.from({ length: 6 }, (_, i) => ({
    ...sample.recipes[0], id: String(i), time: 6 - i,
    needs: [{ name: i === 5 ? '白菜' : '鸡蛋', amount: 1, unit: '个' }],
  }))
  const result = readBatch({ ...response, recipes }, 'test', { ...plan, order: 'time' }, 2)
  assert.ok(Array.isArray(result))
  assert.deepEqual(result.map(dish => dish.id), ['4', '3', '2', '1', '0'])
})

test('new recommendations preserve earlier selections and keep sample data separate', () => {
  const batch = { recipes: sample.recipes, key: 'one', time: '12:00', reused: false }
  const previous = nextSession(sample, undefined, plan, batch)
  const first = previous.menu.recipes[0]
  assert.notEqual(first.id, sample.recipes[0].id)
  previous.plan.selected = [first.id]
  const recipe = { ...sample.recipes[1], alternative: undefined }
  const next = nextSession(sample, previous, previous.plan, { ...batch, recipes: [recipe], key: 'two' })
  assert.equal(prepare(next.menu.recipes[0], true).swapped, false)
  assert.deepEqual(mealDetails(next.menu, next.plan).dishes.map(dish => dish.id), [first.id])
  assert.deepEqual(plan.selected, [])
})
