import assert from 'node:assert/strict'
import test from 'node:test'
import { freshPlan, mealDetails, menus } from './plan.ts'
import { editPurchase, reconcile, restoreShopping, shoppingRows } from './shopping.ts'

test('proposing a substitution keeps the current draft intact and only discards affected edits on acceptance', () => {
  const menu = menus[1]
  const plan = freshPlan(menu)
  plan.selected = ['tofu', 'greens']
  plan.stock = plan.stock.filter(item => item.name !== '鲜香菇')
  const before = mealDetails(menu, plan).gaps
  const [cabbage, mushrooms] = shoppingRows(before, plan.shopping)
  assert.equal(cabbage.gap.name, '白菜')
  assert.equal(mushrooms.gap.name, '鲜香菇')
  const edited = editPurchase(plan.shopping, { ...cabbage, amount: 200, note: '选嫩的', checked: true })
  const saved = editPurchase(edited, { ...mushrooms, note: '小朵' })
  const after = mealDetails(menu, { ...plan, swapped: ['tofu'] }).gaps
  const proposed = reconcile(saved, before, after)
  assert.deepEqual(proposed.impacts.map(item => item.before.name), ['白菜'])
  assert.deepEqual(shoppingRows(before, saved)[0], { ...cabbage, amount: 200, note: '选嫩的', checked: true })
  assert.deepEqual(shoppingRows(after, proposed.shopping).map(row => [row.gap.name, row.amount, row.note, row.checked]), [
    ['青菜', 50, '', false], ['鲜香菇', 100, '小朵', false],
  ])
})

test('pending quantity corrections apply only to the inventory they were made against', () => {
  const menu = menus[0]
  const plan = freshPlan(menu)
  plan.selected = ['tomato']
  const gapsFor = (amount: number) => mealDetails(menu, {
    ...plan, stock: plan.stock.map(item => item.name === '番茄' ? { ...item, amount, unit: 'g' } : item),
  }).gaps
  const before = gapsFor(300)
  const row = shoppingRows(before, plan.shopping)[0]
  assert.equal(row.amount, null)
  const confirmed = editPurchase(plan.shopping, { ...row, amount: 0 })
  assert.deepEqual(restoreShopping(confirmed, before), confirmed)
  const after = gapsFor(100)
  assert.equal(reconcile(confirmed, before, after).impacts.length, 1)
  assert.equal(shoppingRows(after, restoreShopping(confirmed, after))[0].amount, null)
  assert.deepEqual(restoreShopping(undefined, before), plan.shopping)
})
