import menus from './menus.json' with { type: 'json' }
import { calculate, type Ingredient, type Gap } from './meal.ts'
import { restoreShopping, type ShoppingState } from './shopping.ts'
import type { Review } from './Notes'
import { defaultFilters, restoreFilters, type Filters } from './filters.ts'
import { readCombinations, readInventory } from './inventory.ts'

export { menus }
type Sample = typeof menus[number]
type SampleRecipe = Sample['recipes'][number]
export type Recipe = Omit<SampleRecipe, 'needs' | 'alternative'> & {
  needs: Ingredient[]
  alternative?: Omit<SampleRecipe['alternative'], 'to'> & { to: Ingredient }
}
export type Menu = Omit<Sample, 'recipes' | 'stock'> & { recipes: Recipe[]; stock: Ingredient[] }
export type Plan = Filters & {
  stock: Ingredient[]
  selected: string[]
  swapped: string[]
  favorites: string[]
  reviews: Record<string, Review>
  shopping: ShoppingState
  order: string
}

export function freshPlan(menu: Menu): Plan {
  return {
    stock: menu.stock, selected: [], swapped: [], favorites: [], reviews: {},
    shopping: { cleared: false, edits: {} }, ...defaultFilters, order: 'default',
  }
}

export function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]
}

export function prepare(recipe: Recipe, swapped: boolean) {
  const { alternative, needs, id } = recipe
  if (!swapped || !alternative) return { ...recipe, variant: id, swapped: false }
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

export function rank(dishes: Candidate[], order = 'default') {
  const missing = (dish: Candidate) => dish.gaps.filter(gap => gap.status === 'buy').length
  return dishes.toSorted((a, b) => {
    if (order === 'time') return a.time - b.time
    return missing(a) - missing(b) || a.gaps.length - b.gaps.length || (order === 'lack' ? 0 : a.time - b.time)
  })
}

export function mealDetails(menu: Menu, plan: Plan) {
  const candidates = menu.recipes.map(recipe => assess(recipe, plan))
  const dishes = candidates.filter(dish => plan.selected.includes(dish.id))
  const gaps = calculate(dishes.flatMap(dish => dish.needs), plan.stock)
  return { candidates, dishes, gaps }
}

export function quantity({ amount, unit, state }: Pick<Ingredient, 'amount' | 'unit' | 'state'>) {
  const label = amount === null ? '数量未知' : String(amount) + unit
  return state ? state + ' ' + label : label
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

export const storageKey = 'aiRecipeCraft.v2.sample.1'

export function restoreStock(menu: Menu, saved: Ingredient[]) {
  return readInventory(saved, menu.stock)
}

function restorePlan(menu: Menu, saved: Partial<Plan> | undefined, complete: boolean): Plan {
  const plan = freshPlan(menu)
  if (!saved) return plan
  const ids = menu.recipes.map(recipe => recipe.id)
  for (const key of ['selected', 'swapped', 'favorites'] as const) {
    const stored = saved[key]
    if (Array.isArray(stored)) plan[key] = ids.filter(id => stored.includes(id))
  }
  for (const recipe of menu.recipes) {
    for (const id of [recipe.id, recipe.alternative?.id]) {
      if (!id) continue
      const review = saved.reviews?.[id]
      if (review && typeof review.note === 'string' && Number.isInteger(review.score)
        && review.score >= 0 && review.score <= 5) {
        plan.reviews[id] = { score: review.score, note: review.note.slice(0, 300) }
      }
    }
  }
  Object.assign(plan, restoreFilters(saved))
  if (saved.order === 'time' || saved.order === 'lack') plan.order = saved.order
  if (Array.isArray(saved.stock)) {
    plan.stock = complete ? readInventory(saved.stock) : restoreStock(menu, saved.stock)
  }
  if (plan.selected.length && saved.shopping) {
    plan.shopping = restoreShopping(saved.shopping, mealDetails(menu, plan).gaps)
  }
  return plan
}

export function loadPreview() {
  let saved: { version?: number; combinations?: unknown; active?: string; plans?: Record<string, Partial<Plan>> } | null = null
  try {
    saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
  } catch {
    // A disabled storage area should still allow an in-memory preview.
  }
  const active = menus.find(menu => menu.id === saved?.active)?.id ?? menus[0].id
  const plans: Record<string, Plan> = {}
  for (const menu of menus) plans[menu.id] = restorePlan(menu, saved?.plans?.[menu.id], saved?.version === 2)
  return { version: 2, active, plans, combinations: readCombinations(saved?.combinations) }
}
