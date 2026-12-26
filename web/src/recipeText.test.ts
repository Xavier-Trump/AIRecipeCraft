import test from 'node:test'
import assert from 'node:assert/strict'
import menus from './menus.json' with { type: 'json' }
import type { Ingredient } from './meal.ts'
import { freshPlan, type Plan, type Recipe } from './plan.ts'
import { recipeText } from './recipeText.ts'

const menu = menus[0]
const recipe = menu.recipes[0] as Recipe

function planWith(stock: Ingredient[], changes: Partial<Plan> = {}): Plan {
  const plan = freshPlan(menu)
  plan.stock = stock
  return { ...plan, ...changes }
}

test('exports the active recipe metadata, ingredient groups, and numbered steps', () => {
  const plan = planWith([
    { name: '鸡蛋', amount: 1, unit: '个' },
    { name: '番茄', amount: 300, unit: 'g' },
    { name: '食用油', amount: null, unit: 'mL', staple: true },
    { name: '盐', amount: null, unit: 'g', staple: true },
  ])

  assert.equal(recipeText(recipe, plan), [
    '番茄滑蛋',
    '2 人份 · 12 分钟 · 新手友好',
    '',
    '食材',
    '',
    '已有',
    '- 食用油：需 15mL',
    '- 盐：需 2g',
    '',
    '缺少',
    '- 鸡蛋：需 2个 · 已有 1个 · 缺 1个',
    '',
    '待确认',
    '- 番茄：需 2个 · 已有 300g',
    '',
    '烹饪步骤',
    '1. 番茄切小块，鸡蛋加 1g 盐打散。',
    '2. 中火热油 10mL，倒入蛋液，轻推约 40 秒，凝成嫩块后盛出。',
    '3. 用余下的油炒番茄，加剩余盐，中火煮 3 分钟至出汁。',
    '4. 倒回鸡蛋，轻翻约 1 分钟，至蛋液完全凝固。',
  ].join('\n'))
})

test('uses the selected alternative, its review key, and its reason and adjustment', () => {
  const fridge = menus[1]
  const soup = fridge.recipes[0] as Recipe
  const alternative = soup.alternative!
  const plan = freshPlan(fridge)
  plan.swapped = [soup.id]
  plan.reviews = {
    [soup.id]: { score: 2, note: '原配方心得' },
    [alternative.id]: { score: 4, note: '  豆腐更入味  ' },
  }

  const text = recipeText(soup, plan)
  assert.match(text, /^青菜豆腐汤\n2 人份 · 12 分钟 · 新手友好\n/)
  assert.ok(text.includes('青菜：需 120g'))
  assert.ok(text.includes(`白菜 → 青菜 ${alternative.to.amount}${alternative.to.unit}\n推荐理由：${alternative.reason}`))
  assert.ok(text.includes(`步骤调整：${alternative.adjust}`))
  assert.ok(text.includes(alternative.steps[0]))
  assert.ok(!text.includes('原配方心得'))
  assert.ok(!text.includes('水烧开，放入白菜梗'))
  assert.ok(text.endsWith('评价\n★★★★☆\n心得：豆腐更入味'))
})

test('omits alternative details when the original version is selected', () => {
  const plan = planWith(menu.stock, {
    reviews: { [recipe.id]: { score: 3, note: '' } },
  })
  const text = recipeText(recipe, plan)

  assert.ok(!text.includes('替代说明'))
  assert.ok(!text.includes(recipe.alternative!.reason))
  assert.ok(text.includes(recipe.steps[0]))
  assert.ok(text.endsWith('评价\n★★★☆☆'))
})

test('handles legacy servings, unknown time, note-only reviews, and UTF-8 round trips', () => {
  const legacy: Recipe = {
    ...recipe,
    id: 'legacy',
    name: '旧版番茄滑蛋',
    servings: 0,
    time: 0,
    level: '家常菜',
    alternative: undefined,
  }
  const plan = planWith(menu.stock, {
    reviews: { legacy: { score: 0, note: '  少放一点盐  ' } },
  })
  const text = recipeText(legacy, plan)

  assert.ok(recipeText({ ...legacy, needs: [] }, plan).includes('旧版食材用量待核对'))
  assert.match(text, /^旧版番茄滑蛋\n旧版人份待核对 · 用时未知 · 家常菜\n/)
  assert.ok(text.endsWith('评价\n心得：少放一点盐'))
  assert.equal(Buffer.from(text, 'utf8').toString('utf8'), text)
})

test('exports actual compatible totals and rounded whole-item deficits', () => {
  const custom: Recipe = {
    ...recipe,
    id: 'custom',
    name: '合计用量测试',
    needs: [
      { name: '鸡肉', amount: 0.5, unit: 'kg' },
      { name: '鸡肉', amount: 300, unit: 'g' },
      { name: '鸡蛋', amount: 1.5, unit: '个' },
    ],
  }
  const plan = planWith(
    [
      { name: '鸡肉', amount: 200, unit: 'g' },
      { name: '鸡蛋', amount: 0.5, unit: '个' },
    ],
  )
  const text = recipeText(custom, plan)

  assert.ok(text.includes('- 鸡肉：需 800g · 已有 200g · 缺 600g'))
  assert.ok(text.includes('- 鸡蛋：需 1.5个 · 已有 0.5个 · 缺 1个'))
})
