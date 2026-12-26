import menus from './menus.json' with { type: 'json' }
import { calculate, type Ingredient, type Gap } from './meal.ts'
import { restoreShopping, type ShoppingState } from './shopping.ts'
import type { Review } from './Notes'

export { menus }
export type Menu = typeof menus[number]
export type Recipe = Menu['recipes'][number]
export type Plan = {
  stock: Ingredient[]
  selected: string[]
  swapped: string[]
  favorites: string[]
  reviews: Record<string, Review>
  shopping: ShoppingState
  limit: number
  order: string
}

export function freshPlan(menu: Menu): Plan {
  return {
    stock: menu.stock, selected: [], swapped: [], favorites: [], reviews: {},
    shopping: { cleared: false, edits: {} }, limit: 0, order: 'default',
  }
}

export function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]
}

export function prepare(recipe: Recipe, swapped: boolean) {
  const { alternative, needs, id } = recipe
  if (!swapped) return { ...recipe, variant: id, swapped }
  return {
    ...recipe, swapped, variant: alternative.id,
    name: alternative.name, alias: alternative.alias, steps: alternative.steps, time: alternative.time,
    needs: needs.map(item => item.name === alternative.from ? alternative.to : item),
  }
}

export type Dish = ReturnType<typeof prepare>

export function assess(recipe: Recipe, plan: Plan) {
  const dish = prepare(recipe, plan.swapped.includes(recipe.id))
  return { ...dish, gaps: calculate(dish.needs, plan.stock) }
}

export type Candidate = ReturnType<typeof assess>

export function mealDetails(menu: Menu, plan: Plan) {
  const candidates = menu.recipes.map(recipe => assess(recipe, plan))
  const dishes = candidates.filter(dish => plan.selected.includes(dish.id))
  const gaps = calculate(dishes.flatMap(dish => dish.needs), plan.stock)
  return { candidates, dishes, gaps }
}

export function quantity({ amount, unit }: Pick<Ingredient, 'amount' | 'unit'>) {
  return amount === null ? '数量未知' : String(amount) + unit
}

export function summary(gaps: Gap[]) {
  if (!gaps.length) return '食材齐全'
  const missing = gaps.filter(item => item.status === 'buy')
  const pending = gaps.filter(item => item.status === 'confirm')
  const parts = []
  if (missing.length === 1) parts.push('还缺' + missing[0].name + ' ' + quantity(missing[0]))
  if (missing.length > 1) parts.push('还缺 ' + missing.length + ' 种食材')
  if (pending.length === 1) parts.push(pending[0].name + '待确认')
  if (pending.length > 1) parts.push(pending.length + ' 项待确认')
  return parts.join(' · ')
}

export const units = ['个', '根', '瓣', 'g', 'kg', 'mL', 'L']
export const storageKey = 'aiRecipeCraft.v2.sample.1'

export function ingredientName(value: string) {
  const name = value.trim()
  return name === '西红柿' ? '番茄' : name
}

export function restoreStock(menu: Menu, saved: Ingredient[]): Ingredient[] {
  // Start from the sample so old or incomplete records still include its staples.
  const items = new Map<string, Ingredient>(menu.stock.map(item => [item.name, item]))
  for (const row of saved) {
    if (typeof row?.name !== 'string' || !units.includes(row.unit)) continue
    const name = ingredientName(row.name)
    if (!name || name.length > 30 || items.get(name)?.staple) continue
    const { amount, unit } = row
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) continue
    items.set(name, { name, amount, unit })
  }
  return [...items.values()]
}

function restorePlan(menu: Menu, saved?: Partial<Plan>): Plan {
  const plan = freshPlan(menu)
  if (!saved) return plan
  const ids = menu.recipes.map(recipe => recipe.id)
  for (const key of ['selected', 'swapped', 'favorites'] as const) {
    const stored = saved[key]
    if (Array.isArray(stored)) plan[key] = ids.filter(id => stored.includes(id))
  }
  for (const recipe of menu.recipes) {
    for (const id of [recipe.id, recipe.alternative.id]) {
      const review = saved.reviews?.[id]
      if (review && typeof review.note === 'string' && Number.isInteger(review.score)
        && review.score >= 0 && review.score <= 5) {
        plan.reviews[id] = { score: review.score, note: review.note.slice(0, 300) }
      }
    }
  }
  if (saved.limit === 10 || saved.limit === 15) plan.limit = saved.limit
  if (saved.order === 'time' || saved.order === 'lack') plan.order = saved.order
  if (Array.isArray(saved.stock)) plan.stock = restoreStock(menu, saved.stock)
  if (plan.selected.length && saved.shopping) {
    plan.shopping = restoreShopping(saved.shopping, mealDetails(menu, plan).gaps)
  }
  return plan
}

export function loadPreview() {
  let saved: { active?: string; plans?: Record<string, Partial<Plan>> } | null = null
  try {
    saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
  } catch {
    // A disabled storage area should still allow an in-memory preview.
  }
  const active = menus.find(menu => menu.id === saved?.active)?.id ?? menus[0].id
  const plans: Record<string, Plan> = {}
  for (const menu of menus) plans[menu.id] = restorePlan(menu, saved?.plans?.[menu.id])
  return { active, plans }
}
