import assert from 'node:assert/strict'
import test from 'node:test'
import { batchKey, nextSession } from './generation.ts'
import { readLegacy } from './legacy.ts'
import { assess, forVariant, mealDetails, menus, restorePreview, withMealChanges } from './plan.ts'
import { backup, emptyWorkspace, historyRow, mergeLegacy, previousBatch, readBackup } from './workspace.ts'

const quick = menus[0]
const batch = { key: 'two', recipes: quick.recipes, time: '12:00', reused: false }

test('existing preview favorites retain the version selected before the upgrade', () => {
  const saved = restorePreview({ plans: { quick: { favorites: ['tomato'], swapped: ['tomato'] } } })
  assert.deepEqual(saved.plans.quick.favorites, ['tomato-alt'])
  assert.deepEqual(saved.plans.quick.cooked, [])
})

test('backup restores draft, rating, original history and bookmarked alternative across serving changes', () => {
  const work = emptyWorkspace()
  const first = nextSession(quick, undefined, work.preview.plans.quick, batch)
  const original = first.menu.recipes[0]
  const variant = original.alternative!.id
  first.plan.selected = [original.id]
  first.plan.swapped = [original.id]
  first.plan.cooked = [variant]
  first.plan.favorites = [variant]
  first.plan.reviews[variant] = { score: 4, note: '少油' }
  work.history = [historyRow(first)]
  const recipes = quick.recipes.map(item => ({ ...item, servings: 4 }))
  const next = nextSession(quick, first, first.plan, { ...batch, recipes, key: 'four' })
  work.sessions[next.menu.id] = next
  work.preview.active = next.menu.id
  const restored = readBackup(JSON.parse(backup(work)))
  const { plan, menu } = restored.sessions[restored.preview.active]
  assert.equal(menu.recipes.find(item => item.id === plan.selected[0])?.servings, 4)
  assert.equal(restored.history[0].ids[0], original.id)
  assert.deepEqual(plan.cooked, plan.favorites)
  assert.equal(plan.reviews[variant].score, 4)
  assert.equal(assess(original, forVariant(plan, original, original.id)).name, '番茄滑蛋')
  assert.equal(assess(original, forVariant(plan, original, variant)).name, '番茄豆腐')
})

test('V1 merge is repeatable and damaged references fail before applying a backup', () => {
  const recipe = { id: '100_0', name: '炒蛋', ingredients: { has: ['鸡蛋（2个）'] }, steps: ['炒熟'] }
  const data = readLegacy({ historyRecipes: [{ recipe }], collectRecipes: [recipe], shoppingList: ['青椒两个'] })
  const work = mergeLegacy(emptyWorkspace(), data)
  assert.equal(work.personal.entries[0].recipe.needs[0].amount, 2)
  assert.deepEqual(mergeLegacy(work, data), work)
  const file = JSON.parse(backup(work))
  assert.equal(readBackup(file).personal.plan.favorites.length, 1)
  file.work.history[0].ids = ['missing']
  assert.throws(() => readBackup(file))
  assert.equal(work.history[0].ids[0], work.personal.entries[0].recipe.id)
})

test('a restored AI history hit keeps version IDs and never crosses into the free demo', () => {
  const work = emptyWorkspace()
  const plan = work.preview.plans.quick
  const key = batchKey(plan, 2, 'deepseek')
  assert.notEqual(key, batchKey(plan, 2))
  const first = nextSession(quick, undefined, plan, { ...batch, source: 'deepseek', key })
  work.history = [historyRow(first)]
  const recipes = batch.recipes.map(item => ({ ...item, servings: 3 }))
  const recent = nextSession(quick, first, plan, { ...batch, recipes, source: 'deepseek', key: 'other' })
  work.sessions[recent.menu.id] = recent
  const restored = readBackup(JSON.parse(backup(work)))
  assert.equal(previousBatch(restored, quick, 'fixture', key), undefined)
  const hit = previousBatch(restored, quick, 'deepseek', key)
  assert.ok(hit?.reused)
  const reused = nextSession(quick, recent, plan, hit)
  assert.deepEqual(reused.menu.recipes.slice(0, 3), first.menu.recipes)
  assert.equal(reused.menu.recipes.length, 6)
  restored.history = []
  assert.equal(previousBatch(restored, quick, 'deepseek', key), undefined)
})

test('coordinated swaps deduct shared stock once and retain the exact bookmarked dish after undo', () => {
  const work = emptyWorkspace()
  const fridge = menus[1]
  const plan = work.preview.plans.fridge
  const [tofu, greens] = fridge.recipes
  plan.selected = [tofu.id, greens.id]
  const id = 'meal-' + crypto.randomUUID()
  const version = { ...tofu, alternative: { ...tofu.alternative!, id } }
  plan.meal = withMealChanges(plan, [version])
  plan.favorites.push(id)
  const restored = readBackup(JSON.parse(backup(work))).preview.plans.fridge
  assert.deepEqual(mealDetails(fridge, restored).gaps.map(row => [row.name, row.amount]), [['青菜', 50]])
  restored.meal!.active = restored.meal!.undo!.active
  assert.deepEqual(mealDetails(fridge, restored).gaps.map(row => [row.name, row.amount]), [['白菜', 100]])
  const saved = forVariant(restored, tofu, restored.favorites[0])
  assert.equal(assess(tofu, saved).variant, id)
  assert.equal(assess(tofu, restored).name, '白菜豆腐汤')
})
