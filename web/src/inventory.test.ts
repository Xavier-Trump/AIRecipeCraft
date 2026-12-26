import assert from 'node:assert/strict'
import test from 'node:test'
import { hasMain, readCombinations, readInventory, snapshot, water } from './inventory.ts'
import { assess, freshPlan, menus, quantity } from './plan.ts'

const eggs = { name: '鸡蛋', amount: 2, unit: '个' }
const salt = { name: '盐', amount: null, unit: 'g', staple: true }

test('a complete inventory restores just water and the chosen ingredients and seasonings', () => {
  assert.equal(hasMain([]), false)
  assert.equal(hasMain([water, salt, { ...eggs, amount: 0 }]), false)
  assert.equal(hasMain([{ ...eggs, amount: null }]), true)
  const menu = menus[0]
  const plan = freshPlan(menu)
  plan.stock = readInventory([eggs])
  assert.deepEqual(plan.stock, [water, eggs])
  assert.deepEqual(assess(menu.recipes[0], plan).gaps.map(gap => gap.name), ['番茄', '食用油', '盐'])
  plan.stock = readInventory([eggs, salt])
  assert.deepEqual(assess(menu.recipes[0], plan).gaps.map(gap => gap.name), ['番茄', '食用油'])
})

test('same-name stock in different states survives storage and explains the pending quantity', () => {
  const menu = menus[0]
  const plan = freshPlan(menu)
  const stock = [{ ...eggs, state: '新鲜' }, { ...eggs, amount: 1, state: '熟食' }]
  plan.stock = readInventory(stock)
  const gap = assess(menu.recipes[0], plan).gaps.find(row => row.name === '鸡蛋')
  assert.equal(gap?.status, 'confirm')
  assert.deepEqual(gap?.stock.map(quantity), ['新鲜 2个', '熟食 1个'])
})

test('saving and restoring combinations creates independent copies and isolates invalid records', () => {
  const current = readInventory([eggs, salt])
  const first = snapshot(' 两个 ', current)
  current[1].amount = 3
  const second = snapshot('三个', current)
  const saved = readCombinations([null, {}, first, first, { name: '损坏', stock: [null, salt] }, second])
  current[1].amount = 4
  assert.deepEqual(saved.map(item => item.name), ['两个', '三个'])
  assert.deepEqual(saved.map(item => item.stock[1].amount), [2, 3])
  saved[0].stock[1].amount = 5
  assert.equal(first.stock[1].amount, 2)
  assert.equal(second.stock[1].amount, 3)
})
