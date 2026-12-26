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
export type MealVersions = {
  recipes: Recipe[]
  active: string[]
  undo?: { active: string[]; shopping: ShoppingState }
}
export type Plan = Filters & {
  meal?: MealVersions
  stock: Ingredient[]
  selected: string[]
  swapped: string[]
  favorites: string[]
  cooked: string[]
  reviews: Record<string, Review>
  shopping: ShoppingState
  order: string
}

export function freshPlan(menu: Menu): Plan {
  return {
    stock: menu.stock, selected: [], swapped: [], favorites: [], cooked: [], reviews: {},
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

// Keep a snapshot per accepted variant so a bookmark survives a later undo.
export function withMealChanges(plan: Plan, changes: Recipe[]): MealVersions {
  const previous = plan.meal ?? { recipes: [], active: [] }
  const active = previous.recipes.filter(row => previous.active.includes(row.alternative!.id)
    && !changes.some(change => change.id === row.id)).map(row => row.alternative!.id)
  const recipes = previous.recipes.filter(row => {
    const id = row.alternative!.id
    return previous.active.includes(id) || plan.favorites.includes(id) || plan.cooked.includes(id) || plan.reviews[id]
  })
  return {
    recipes: [...recipes, ...changes], active: [...active, ...changes.map(row => row.alternative!.id)],
    undo: { active: previous.active, shopping: plan.shopping },
  }
}

export function mealVersion(recipe: Recipe, plan: Plan) {
  const meal = plan.meal
  return meal?.recipes.find(row => row.id === recipe.id && row.alternative && meal.active.includes(row.alternative.id))
}

export function currentDish(recipe: Recipe, plan: Plan) {
  const changed = mealVersion(recipe, plan)
  return changed ? prepare(changed, true) : prepare(recipe, plan.swapped.includes(recipe.id))
}

export function assess(recipe: Recipe, plan: Plan) {
  const dish = currentDish(recipe, plan)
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

export function forVariant(plan: Plan, recipe: Recipe, variant: string) {
  const swapped = plan.swapped.filter(id => id !== recipe.id)
  if (recipe.alternative?.id === variant) swapped.push(recipe.id)
  if (!plan.meal) return { ...plan, swapped }
  const { recipes } = plan.meal
  const active = recipes.filter(row => row.alternative && (row.id === recipe.id
    ? row.alternative.id === variant : plan.meal!.active.includes(row.alternative.id))).map(row => row.alternative!.id)
  return { ...plan, swapped, meal: { ...plan.meal, active } }
}

export const storageKey = 'aiRecipeCraft.v2.sample.1'

export function restoreStock(menu: Menu, saved: Ingredient[]) {
  return readInventory(saved, menu.stock)
}

export function restorePlan(menu: Menu, saved: Partial<Plan> | undefined, complete: boolean, meal?: MealVersions): Plan {
  const plan = freshPlan(menu)
  if (!saved) return plan
  if (meal) plan.meal = meal
  const ids = menu.recipes.map(recipe => recipe.id)
  for (const key of ['selected', 'swapped'] as const) {
    const stored = saved[key]
    if (Array.isArray(stored)) plan[key] = ids.filter(id => stored.includes(id))
  }
  for (const recipe of menu.recipes) {
    const versions = meal?.recipes.filter(row => row.id === recipe.id).map(row => row.alternative?.id) ?? []
    for (const id of [recipe.id, recipe.alternative?.id, ...versions]) {
      if (!id) continue
      for (const key of ['favorites', 'cooked'] as const) {
        if (Array.isArray(saved[key]) && saved[key].includes(id)) plan[key].push(id)
      }
      const review = saved.reviews?.[id]
      if (review && typeof review.note === 'string' && Number.isInteger(review.score)
        && review.score >= 0 && review.score <= 5) {
        plan.reviews[id] = { score: review.score, note: menu.source === 'legacy' ? review.note : review.note.slice(0, 300) }
      }
    }
  }
  // Before variant bookmarks, a favorite followed the active swap.
  if (!saved.cooked) plan.favorites = plan.favorites.map(id => {
    const item = menu.recipes.find(recipe => recipe.id === id)
    return item && plan.swapped.includes(id) ? item.alternative?.id ?? id : id
  })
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

export function restorePreview(saved?: { version?: number; combinations?: unknown; active?: string; plans?: Record<string, Partial<Plan>> }) {
  const active = menus.find(menu => menu.id === saved?.active)?.id ?? menus[0].id
  const plans: Record<string, Plan> = {}
  for (const menu of menus) plans[menu.id] = restorePlan(menu, saved?.plans?.[menu.id], saved?.version === 2)
  return { version: 2, active, plans, combinations: readCombinations(saved?.combinations) }
}
