import assert from 'node:assert/strict'
import test from 'node:test'
import { readLegacy } from './legacy.ts'

const generatedRecipe = {
  id: '1730000000000_0',
  name: '金玉满堂',
  cuisine: '中餐',
  time: '约1小时30分钟',
  difficulty: '新手友好',
  ingredients: {
    has: ['鸡蛋 2个', '盐适量'],
    lack: ['番茄 1个', '葱 少许'],
  },
  steps: ['鸡蛋打散', '与番茄同炒'],
}

test('reads all five V1 stores, links records, and isolates damaged rows', () => {
  const result = readLegacy({
    historyRecipes: JSON.stringify([
      {
        id: '1730000000000_0',
        createTime: '2026/12/26 10:00:00',
        ingredients: '鸡蛋2个、番茄',
        seasonings: '盐',
        filter: {
          cuisine: '中餐',
          taste: '清淡',
          cookTime: '15分钟以内',
          difficulty: '新手友好',
        },
        recipe: generatedRecipe,
      },
      {
        id: '1730000000000_1',
        createTime: '2026/12/26 10:00:00',
        ingredients: '鸡蛋2个、番茄',
        seasonings: '盐',
        filter: {
          cuisine: '中餐',
          taste: '清淡',
          cookTime: '15分钟以内',
          difficulty: '新手友好',
        },
        recipe: { ...generatedRecipe, id: '1730000000000_1', name: '翠玉抱金' },
      },
      { id: 'broken', recipe: { id: 'broken' } },
    ]),
    collectRecipes: JSON.stringify([
      generatedRecipe,
      { ...generatedRecipe, id: '1730000000000_2', name: '旧藏小炒' },
      null,
    ]),
    tryRecipes: JSON.stringify({
      '1730000000000_0': { score: 4, comment: '酸甜刚好' },
      stray: { score: 5, comment: '找不到原菜谱' },
      broken: { score: 9, comment: '无效评分' },
    }),
    commonIngredientGroups: [
      {
        name: ' 早餐 ',
        ingredients: [
          { name: '鸡蛋', quantity: '2个' },
          { name: '番茄', quantity: '' },
        ],
        seasonings: ['盐适量'],
      },
      {
        name: '早餐',
        ingredients: [
          { name: '鸡蛋', quantity: '2个' },
          { name: '番茄', quantity: '' },
        ],
        seasonings: ['盐适量'],
      },
      null,
    ],
    shoppingList: JSON.stringify(['鸡蛋 2 个', '番茄', 3]),
  })

  assert.equal(result.entries.length, 3)
  const linked = result.entries.find(entry => entry.recipe.name === '金玉满堂')
  assert.ok(linked)
  assert.equal(linked.recipe.id, 'v1-0031003700330030003000300030003000300030003000300030005f0030')
  assert.equal(linked.favorite, true)
  assert.equal(linked.cooked, true)
  assert.deepEqual(linked.review, { score: 4, note: '酸甜刚好' })
  assert.equal(linked.recipe.time, 90)
  assert.equal(linked.recipe.servings, 0)
  assert.equal(linked.recipe.alias, '')
  assert.equal(linked.recipe.level, '新手友好')
  assert.deepEqual(linked.raw, ['鸡蛋 2个', '盐适量', '番茄 1个', '葱 少许'])
  assert.deepEqual(
    linked.recipe.needs.map(({ name, amount, unit }) => ({ name, amount, unit })),
    [
      { name: '鸡蛋', amount: 2, unit: '个' },
      { name: '盐', amount: null, unit: 'g' },
      { name: '番茄', amount: 1, unit: '个' },
      { name: '葱', amount: null, unit: 'g' },
    ],
  )
  assert.deepEqual(linked.history, {
    id: '1730000000000',
    time: '2026/12/26 10:00:00',
    input: '食材：鸡蛋2个、番茄；调料：盐；筛选：菜系：中餐，口味：清淡，时间：15分钟以内，难度：新手友好',
  })

  assert.equal(result.combinations.length, 1)
  assert.equal(result.combinations[0].name, '早餐')
  assert.deepEqual(
    result.combinations[0].stock.map(({ name, amount, unit }) => ({ name, amount, unit })),
    [
      { name: '鸡蛋', amount: 2, unit: '个' },
      { name: '番茄', amount: null, unit: '个' },
      { name: '盐', amount: null, unit: 'g' },
    ],
  )

  assert.ok(result.pending.some(text => text.includes('盐适量')))
  assert.ok(result.pending.some(text => text.includes('番茄')))
  assert.ok(result.pending.some(text => text.includes('葱 少许')))
  assert.ok(result.pending.some(text => text.includes('stray') && text.includes('找不到原菜谱')))
  assert.ok(result.pending.some(text => text === '旧版购物清单待核对：鸡蛋 2 个'))
  assert.ok(result.pending.some(text => text === '旧版购物清单待核对：番茄'))
  assert.equal(result.skipped, 5)
})

test('uses collision-free path-safe ids and merges every source for one original id', () => {
  const ids = ['7', '../same', 'a/b', 'a_b', '%2F', '__proto__', '番茄']
  const recipes = ids.map(id => ({
    id,
    name: '菜-' + id,
    cuisine: '中餐',
    time: '10分钟',
    difficulty: '新手友好',
    ingredients: { has: ['鸡蛋1个'], lack: [] },
    steps: ['炒熟'],
  }))
  const result = readLegacy(JSON.stringify({
    historyRecipes: [
      {
        id: '7_0',
        createTime: '旧时间',
        ingredients: '鸡蛋',
        seasonings: '',
        filter: { cuisine: '中餐', taste: '不限', cookTime: '不限', difficulty: '不限' },
        recipe: { ...recipes[0], id: 7 },
      },
      ...ids.slice(1).map((id, index) => ({
        id: id + '_0',
        createTime: String(index + 1),
        ingredients: '鸡蛋',
        seasonings: '',
        filter: {},
        recipe: recipes[index + 1],
      })),
    ],
    collectRecipes: [recipes[0]],
    tryRecipes: { 7: { score: 3, comment: '做过' } },
  }))

  assert.equal(result.entries.length, ids.length)
  const recipeIds = result.entries.map(entry => entry.recipe.id)
  assert.ok(recipeIds.every(id => /^v1-[0-9a-f]+$/u.test(id)))
  assert.equal(new Set(recipeIds).size, ids.length)
  assert.ok(recipeIds.every(id => !id.includes('/') && !id.includes('..')))

  const merged = result.entries.find(entry => entry.recipe.name === '菜-7')
  assert.equal(merged?.recipe.id, 'v1-0037')
  assert.equal(merged?.favorite, true)
  assert.equal(merged?.cooked, true)
  assert.deepEqual(merged?.review, { score: 3, note: '做过' })
  assert.equal(merged?.history?.id, '7')
})

test('keeps ambiguous quantities visible and handles missing or malformed fields conservatively', () => {
  const result = readLegacy({
    historyRecipes: [
      {
        id: 'timed_0',
        createTime: 'now',
        ingredients: '鸡肉',
        recipe: {
          id: 'timed_0',
          name: '慢炖鸡肉',
          time: '1小时30分钟',
          ingredients: {
            has: ['鸡肉0.5kg', '鸡蛋3个'],
            lack: ['盐适量', '葱少许', '鸡蛋半个'],
          },
          steps: ['慢炖'],
        },
      },
      {
        id: 'short_0',
        recipe: {
          id: 'short_0',
          name: '快炒',
          time: '25分钟',
          ingredients: { has: ['番茄1个'], lack: [] },
          steps: [],
        },
      },
    ],
    shoppingList: ['   '],
  })

  const slow = result.entries.find(entry => entry.recipe.name === '慢炖鸡肉')
  assert.ok(slow)
  assert.equal(slow.recipe.time, 90)
  assert.deepEqual(
    slow.recipe.needs.map(({ name, amount, unit }) => ({ name, amount, unit })),
    [
      { name: '鸡肉', amount: 0.5, unit: 'kg' },
      { name: '鸡蛋', amount: 3, unit: '个' },
      { name: '盐', amount: null, unit: 'g' },
      { name: '葱', amount: null, unit: 'g' },
      { name: '鸡蛋', amount: null, unit: '个' },
    ],
  )
  assert.equal(result.entries.find(entry => entry.recipe.name === '快炒')?.recipe.time, 25)
  assert.equal(result.entries.find(entry => entry.recipe.name === '快炒')?.recipe.servings, 0)
  assert.ok(result.pending.some(text => text.includes('盐适量')))
  assert.ok(result.pending.some(text => text.includes('葱少许')))
  assert.ok(result.pending.some(text => text.includes('鸡蛋半个')))
  assert.equal(result.skipped, 1)
})

test('returns empty data for missing input and counts unusable store shapes', () => {
  assert.deepEqual(readLegacy(undefined), {
    entries: [],
    combinations: [],
    pending: [],
    skipped: 0,
  })

  const result = readLegacy({
    historyRecipes: '{bad json',
    collectRecipes: {},
    tryRecipes: [],
    commonIngredientGroups: [
      {
        name: '仍然可用',
        ingredients: [{ name: '鸡蛋', quantity: '2个' }],
        seasonings: [],
      },
    ],
    shoppingList: null,
  })
  assert.equal(result.entries.length, 0)
  assert.deepEqual(result.combinations[0].stock, [{ name: '鸡蛋', amount: 2, unit: '个' }])
  assert.equal(result.skipped, 3)
})
