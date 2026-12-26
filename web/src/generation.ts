import { restoreFilters } from './filters.ts'
import { ingredientName } from './inventory.ts'
import type { Ingredient } from './meal.ts'
import { assess, freshPlan, rank, type Dish, type Menu, type Plan, type Recipe } from './plan.ts'

export type GenerationSource = 'fixture' | 'deepseek'
export type Batch = {
  source?: GenerationSource
  key: string
  recipes: Recipe[]
  time: string
  reused: boolean
}

export type Session = { menu: Menu; plan: Plan; batch: Batch }

export function batchKey(plan: Plan, servings: number, source: GenerationSource = 'fixture') {
  const stock = plan.stock.map(item => JSON.stringify([
    ingredientName(item.name), item.state ?? '', item.amount, item.unit, !!item.staple,
  ])).sort()
  return JSON.stringify([source === 'deepseek' ? 'deepseek-flash-v1' : 'fixture-v1', stock, servings, restoreFilters(plan)])
}

const messages: Record<string, string> = {
  invalid_request: '请检查人数、食材用量和筛选条件。',
  not_configured: '本地生成服务尚未配置，可以继续体验示例。',
  rate_limited: '请求过于频繁，请稍后再试。',
  daily_budget_exhausted: '今日生成额度已用完，请明天再试。',
  timeout: '生成超时，请稍后重试。',
  no_valid_recipes: '没有匹配的菜谱，试试放宽筛选条件或更换主料。',
  provider_auth: 'DeepSeek 凭据无效，请检查本地配置。',
  provider_balance: 'DeepSeek 余额不足，可以切换到本地演示。',
  invalid_response: '模型返回的内容不完整，请手动重试。',
  no_meal_changes: '没有找到合适的整餐替换方案，可以调整食材或饮食要求后再试。',
  no_alternative: '没有找到合适的替代，请尝试另一种食材。',
  upstream_error: '生成服务暂时不可用，请稍后重试。',
  request_conflict: '本次请求有冲突，请重试。',
}

const malformed = '菜谱数据不完整，请重新生成。'
const offline = '无法连接本地生成服务，请稍后重试或继续体验示例。'

function text(...values: unknown[]) {
  return values.every(value => typeof value === 'string' && value.trim())
}

function steps(value: unknown) {
  return Array.isArray(value) && value.length && value.every(step => text(step))
}

function ingredient(item: Ingredient) {
  return item && text(item.name, item.unit) && (!item.state || text(item.state)) &&
    (item.amount === null || (Number.isFinite(item.amount) && item.amount > 0))
}

// Go checks cooking rules. Check the wire shape before using it in the shared UI.
export function validRecipe(dish: Recipe, servings: number) {
  if (!dish || dish.servings !== servings || !text(dish.id, dish.name, dish.alias, dish.cuisine, dish.flavor, dish.level)
    || !Number.isSafeInteger(dish.time) || dish.time < 1 || !steps(dish.steps)
    || !Array.isArray(dish.needs) || !dish.needs.length || !dish.needs.every(ingredient)) return false
  const alt = dish.alternative
  return !alt || (text(alt.id, alt.name, alt.alias, alt.from, alt.reason, alt.adjust, alt.flavor)
    && Number.isSafeInteger(alt.time) && alt.time > 0 && ingredient(alt.to) && steps(alt.steps))
}

export function readBatch(data: unknown, requestId: string, plan: Plan, servings: number, source: GenerationSource = 'fixture', meal?: Dish[]): Recipe[] | string {
  if (!data || typeof data !== 'object' || !('requestId' in data) || data.requestId !== requestId) return malformed
  if ('code' in data) {
    return typeof data.code === 'string' && Object.hasOwn(messages, data.code) ? messages[data.code] : malformed
  }
  if (!('source' in data) || data.source !== source || !('recipes' in data) || !Array.isArray(data.recipes)) return malformed
  const recipes: Recipe[] = data.recipes
  if (!recipes.length || new Set(recipes.map(dish => dish?.id)).size !== recipes.length) return malformed
  if (meal) {
    const changes: Recipe[] = []
    for (const row of recipes) {
      const dish = meal.find(item => item.id === row?.id)
      const alt = row?.alternative
      if (!dish || !validRecipe(row, dish.servings) || !alt || alt.to.amount === null ||
        !dish.needs.some(item => item.name === alt.from) || dish.needs.some(item => item.name === alt.to.name)) return malformed
      changes.push({ ...currentRecipe(dish), alternative: { ...alt, id: 'meal-' + crypto.randomUUID() } })
    }
    return changes
  }
  if (!recipes.every(dish => validRecipe(dish, servings))) return malformed
  const original = { ...plan, swapped: [], meal: undefined }
  const ranked = rank(recipes.map(dish => assess(dish, original)))
  return ranked.slice(0, 5).map(candidate => recipes.find(dish => dish.id === candidate.id)!)
}

export async function generate(plan: Plan, servings: number, signal: AbortSignal, source: GenerationSource = 'fixture',
  replacement?: { recipe: Recipe; from: string } | { dishes: Dish[]; restrictions: string }) {
  const pending = new AbortController()
  const cancel = () => pending.abort()
  if (signal.aborted) return messages.timeout
  signal.addEventListener('abort', cancel, { once: true })
  const timer = window.setTimeout(cancel, source === 'deepseek' ? 68000 : 18000)
  try {
    const requestId = crypto.randomUUID()
    const meal = replacement && 'dishes' in replacement ? replacement.dishes : undefined
    const extra = replacement && 'dishes' in replacement ? {
      meal: replacement.dishes.map(dish => ({ recipe: currentRecipe(dish), swapped: dish.swapped })),
      restrictions: replacement.restrictions,
    } : replacement
    const response = await fetch('/api/v1/recipes/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: pending.signal,
      body: JSON.stringify({ requestId, source, servings, stock: plan.stock, filters: restoreFilters(plan), ...extra }),
    })
    if (!response.headers.get('content-type')?.includes('application/json')) return offline
    const result = readBatch(await response.json(), requestId, plan, servings, source, meal)
    return !response.ok && Array.isArray(result) ? malformed : result
  } catch {
    return pending.signal.aborted ? messages.timeout : offline
  } finally {
    window.clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
  }
}

// Only send the current recipe, without inactive suggestions or UI fields.
function currentRecipe(dish: Dish): Recipe {
  const { id, name, alias, cuisine, level, flavor, time, servings, needs, steps } = dish
  return { id, name, alias, cuisine, level, flavor, time, servings, needs, steps }
}

export function suggestMeal(dishes: Dish[], plan: Plan, restrictions: string, signal: AbortSignal) {
  return generate(plan, 0, signal, 'deepseek', { dishes, restrictions: restrictions.trim() })
}

export async function findAlternative(recipe: Recipe, plan: Plan, from: string, signal: AbortSignal) {
  const result = await generate(plan, recipe.servings, signal, 'deepseek', { recipe, from })
  if (typeof result === 'string') return result
  const alt = result[0]?.alternative
  if (result[0]?.id !== recipe.id || alt?.from !== from || alt.id !== recipe.id + '-alt') return malformed
  return alt
}

export function sessionId(sample: Menu, source: GenerationSource = 'fixture') {
  return (source === 'deepseek' ? 'ai-' : 'local-') + sample.id
}

// Keep earlier dishes reachable from the meal and favorites when recommendations change.
export function nextSession(sample: Menu, previous: Session | undefined, input: Plan, batch: Batch): Session {
  const id = sessionId(sample, batch.source)
  const recipes = batch.recipes.map(dish => {
    const prefix = id + ':' + dish.servings + ':'
    const alternative = dish.alternative && { ...dish.alternative, id: prefix + dish.alternative.id }
    return { ...dish, id: prefix + dish.id, alternative }
  })
  const earlier = previous?.menu.recipes.filter(item => !recipes.some(dish => dish.id === item.id)) ?? []
  const menu = { ...sample, id, source: batch.source ?? 'fixture', recipes: [...recipes, ...earlier] }
  const plan = {
    ...(previous?.plan ?? freshPlan(menu)),
    stock: input.stock, order: input.order, ...restoreFilters(input),
  }
  if (previous && batch.source !== 'deepseek') {
    for (const dish of recipes) {
      if (plan.selected.includes(dish.id)) continue
      const old = earlier.find(item => item.id.split(':').at(-1) === dish.id.split(':').at(-1)
        && plan.selected.includes(item.id))
      if (!old || plan.meal?.recipes.some(row => row.id === old.id && plan.meal?.active.includes(row.alternative!.id))) continue
      plan.selected = plan.selected.map(key => key === old.id ? dish.id : key)
      plan.swapped = plan.swapped.filter(key => key !== dish.id)
      if (plan.swapped.includes(old.id)) plan.swapped.push(dish.id)
    }
  }
  return { menu, plan, batch }
}
