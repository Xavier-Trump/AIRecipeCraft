import { parseBatch } from './batch.ts'
import {
  defaultUnit,
  ingredientName,
  states,
  units,
  type Combination,
} from './inventory.ts'
import type { Ingredient } from './meal.ts'
import type { Review } from './Notes.tsx'
import type { Recipe } from './plan.ts'

export type LegacyEntry = {
  recipe: Recipe
  favorite: boolean
  cooked: boolean
  review?: Review
  history?: { id: string; time: string; input: string }
  raw: string[]
}

type Result = {
  entries: LegacyEntry[]
  combinations: Combination[]
  pending: string[]
  skipped: number
}

type ParseState = {
  pending: Set<string>
  skipped: number
}

type RecipeCandidate = {
  recipe: Recipe
  raw: string[]
}

export const legacyKeys = ['historyRecipes', 'collectRecipes', 'tryRecipes', 'commonIngredientGroups', 'shoppingList'] as const

const ambiguousEnding = /(?:适量|少许|若干|少量|一些|半(?:个|根|瓣)?)$/u

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decode(value: unknown, state: ParseState): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    state.skipped++
    return null
  }
}

function originalId(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return undefined
}

function legacyRecipeId(original: string): string {
  let encoded = ''
  for (let index = 0; index < original.length; index += 1) {
    encoded += original.charCodeAt(index).toString(16).padStart(4, '0')
  }
  return 'v1-' + encoded
}

function cleanedIngredientName(value: string): string {
  let name = value.trim().replace(/[（(【\[：:，,、\s]+$/u, '')
  const withoutAmbiguity = name.replace(ambiguousEnding, '').trim()
  if (withoutAmbiguity) name = withoutAmbiguity
  name = name.replace(/[（(【\[：:，,、\s]+$/u, '')
  return ingredientName(name)
}

function pendingIngredient(state: ParseState, raw: string, scope?: string) {
  state.pending.add(scope
    ? `旧版常用组合「${scope}」食材待核对：${raw}`
    : `旧版菜谱食材待核对：${raw}`,
  )
}

function parseIngredients(
  raw: string,
  state: ParseState,
  scope?: string,
): Ingredient[] {
  const parsed = parseBatch(raw.replace(/[（(]([0-9.]+\s*(?:个|根|瓣|克|千克|毫升|升|g|kg|mL|L))[）)]/gu, ' $1'))
  if (!parsed.length) {
    state.skipped += 1
    pendingIngredient(state, raw, scope)
    return []
  }

  const ingredients: Ingredient[] = []
  for (const row of parsed) {
    const name = cleanedIngredientName(row.name)
    if (!name) {
      state.skipped += 1
      pendingIngredient(state, raw, scope)
      continue
    }

    const amount = Number(row.amount)
    const valid = !row.error && row.amount.trim() !== '' && row.unit !== ''
      && Number.isFinite(amount) && amount > 0
    const item: Ingredient = valid
      ? { name, amount, unit: row.unit }
      : {
          name,
          amount: null,
          unit: units.includes(row.unit) ? row.unit : defaultUnit(name),
        }
    if (row.state && states.includes(row.state)) item.state = row.state
    ingredients.push(item)
    if (!valid) pendingIngredient(state, raw, scope)
  }
  return ingredients
}

function readMinutes(value: unknown): number {
  if (typeof value === 'number') return Number.isSafeInteger(Math.round(value)) && value > 0 ? Math.round(value) : 0
  if (typeof value !== 'string' || !value.trim()) return 0

  const text = value.trim()
  const hours = /(\d+(?:\.\d+)?)\s*个?\s*(?:小时|钟头)/u.exec(text)
  const minutes = /(\d+(?:\.\d+)?)\s*(?:分钟|分|min(?:ute)?s?)/iu.exec(text)
  let total = 0
  if (hours) total += Number(hours[1]) * 60
  if (minutes) total += Number(minutes[1])
  if (!hours && !minutes && /(?:半|半個|半个)\s*(?:小时|钟头)/u.test(text)) total = 30
  if (!hours && !minutes && /(?:一|1)\s*个?\s*(?:小时|钟头)/u.test(text)) total = 60
  if (!hours && !minutes && total === 0) {
    const first = /(\d+(?:\.\d+)?)/u.exec(text)
    if (first) total = Number(first[1])
  }
  return Number.isSafeInteger(Math.round(total)) && total > 0 ? Math.round(total) : 0
}

function readServings(value: unknown): number {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value
  if (typeof value === 'string' && /^\d+$/u.test(value.trim())) {
    const count = Number(value)
    if (Number.isSafeInteger(count) && count > 0) return count
  }
  return 0
}

function readSteps(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((step): step is string => typeof step === 'string' && step.trim() !== '')
  }
  if (typeof value === 'string' && value.trim()) return [value]
  return []
}

function readNeeds(rawRecipe: Record<string, unknown>, state: ParseState) {
  const needs: Ingredient[] = []
  const raw: string[] = []
  const ingredients = rawRecipe.ingredients
  if (ingredients === undefined || ingredients === null) return { needs, raw }
  if (!isRecord(ingredients)) {
    state.skipped += 1
    return { needs, raw }
  }

  for (const key of ['has', 'lack']) {
    const rows = ingredients[key]
    if (rows === undefined || rows === null) continue
    if (!Array.isArray(rows)) {
      state.skipped += 1
      continue
    }
    for (const row of rows) {
      if (typeof row !== 'string' || !row.trim()) {
        state.skipped += 1
        continue
      }
      raw.push(row)
      needs.push(...parseIngredients(row, state))
    }
  }
  return { needs, raw }
}

function convertRecipe(
  rawRecipe: unknown,
  id: string,
  state: ParseState,
): RecipeCandidate | null {
  if (!isRecord(rawRecipe)) return null
  const nameValue = rawRecipe.name
  if (typeof nameValue !== 'string' || !nameValue.trim()) return null

  const { needs, raw } = readNeeds(rawRecipe, state)
  const text = (key: string) => {
    const value = rawRecipe[key]
    return typeof value === 'string' ? value.trim() : ''
  }
  const recipe: Recipe = {
    id: legacyRecipeId(id),
    name: nameValue.trim(),
    alias: text('alias'),
    time: readMinutes(rawRecipe.time),
    level: text('difficulty'),
    cuisine: text('cuisine'),
    flavor: text('flavor'),
    servings: readServings(rawRecipe.servings),
    needs,
    steps: readSteps(rawRecipe.steps),
  }
  return { recipe, raw }
}

function historyGroupId(id: string): string {
  return /^(\d+)_\d+$/u.exec(id)?.[1] ?? id
}

function readableText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function readableHistoryInput(item: Record<string, unknown>): string {
  const sections: string[] = []
  const ingredients = readableText(item.ingredients)
  const seasonings = readableText(item.seasonings)
  if (ingredients) sections.push('食材：' + ingredients)
  if (seasonings) sections.push('调料：' + seasonings)

  const filter = item.filter
  if (isRecord(filter)) {
    const filters: string[] = []
    for (const [label, key] of [
      ['菜系', 'cuisine'],
      ['口味', 'taste'],
      ['时间', 'cookTime'],
      ['难度', 'difficulty'],
    ] as const) {
      const value = readableText(filter[key])
      if (value) filters.push(`${label}：${value}`)
    }
    if (filters.length) sections.push('筛选：' + filters.join('，'))
  }
  return sections.join('；')
}

function unique(values: string[]): string[] {
  return [...new Set(values)]
}

function mergeRecipe(target: Recipe, incoming: Recipe) {
  if (!target.alias && incoming.alias) target.alias = incoming.alias
  if (!target.level && incoming.level) target.level = incoming.level
  if (!target.cuisine && incoming.cuisine) target.cuisine = incoming.cuisine
  if (!target.flavor && incoming.flavor) target.flavor = incoming.flavor
  if (target.time === 0 && incoming.time > 0) target.time = incoming.time
  if (target.servings === 0 && incoming.servings > 0) target.servings = incoming.servings
  if (!target.needs.length && incoming.needs.length) target.needs = [...incoming.needs]
  if (!target.steps.length && incoming.steps.length) target.steps = [...incoming.steps]
}

function mergeEntry(
  entries: Map<string, LegacyEntry>,
  id: string,
  candidate: RecipeCandidate,
  favorite: boolean,
  history?: LegacyEntry['history'],
) {
  const existing = entries.get(id)
  if (!existing) {
    const entry: LegacyEntry = {
      recipe: candidate.recipe,
      favorite,
      cooked: false,
      raw: unique(candidate.raw),
    }
    if (history) entry.history = history
    entries.set(id, entry)
    return
  }

  existing.favorite ||= favorite
  existing.raw = unique([...existing.raw, ...candidate.raw])
  mergeRecipe(existing.recipe, candidate.recipe)
  if (history) {
    if (!existing.history) existing.history = history
    else {
      if (!existing.history.time && history.time) existing.history.time = history.time
      if (!existing.history.input && history.input) existing.history.input = history.input
    }
  }
}

function groupIngredientText(value: unknown): string | null {
  if (!isRecord(value)) return null
  const name = value.name
  if (typeof name !== 'string' || !name.trim()) return null
  const quantity = value.quantity
  if (quantity === undefined || quantity === null || quantity === '') return name.trim()
  if (typeof quantity === 'string') return name.trim() + quantity.trim()
  if (typeof quantity === 'number' && Number.isFinite(quantity)) {
    return name.trim() + String(quantity)
  }
  return null
}

function readCombinations(
  rows: unknown[],
  state: ParseState,
): Combination[] {
  const combinations: Combination[] = []
  const seen = new Set<string>()

  for (const row of rows) {
    if (!isRecord(row)) {
      state.skipped += 1
      continue
    }
    const nameValue = row.name
    const name = typeof nameValue === 'string' ? nameValue.trim() : ''
    if (!name) {
      state.skipped += 1
      continue
    }

    const ingredients = row.ingredients
    const seasonings = row.seasonings
    if ((ingredients !== undefined && ingredients !== null && !Array.isArray(ingredients))
      || (seasonings !== undefined && seasonings !== null && !Array.isArray(seasonings))) {
      state.skipped += 1
      continue
    }

    const ingredientRows = Array.isArray(ingredients) ? ingredients : []
    const seasoningRows = Array.isArray(seasonings) ? seasonings : []
    if (!ingredientRows.length && !seasoningRows.length) {
      state.skipped += 1
      continue
    }

    const stock: Ingredient[] = []
    for (const ingredient of ingredientRows) {
      const raw = groupIngredientText(ingredient)
      if (!raw) {
        state.skipped += 1
        continue
      }
      stock.push(...parseIngredients(raw, state, name))
    }
    for (const seasoning of seasoningRows) {
      if (typeof seasoning !== 'string' || !seasoning.trim()) {
        state.skipped += 1
        continue
      }
      stock.push(...parseIngredients(seasoning, state, name))
    }
    if (!stock.length) continue

    const signature = JSON.stringify([name, stock])
    if (seen.has(signature)) continue
    seen.add(signature)
    combinations.push({ name, stock })
  }
  return combinations
}

function readReview(value: unknown): Review | null {
  if (!isRecord(value)) return null
  const scoreValue = value.score
  const commentValue = value.comment
  if (scoreValue !== undefined && scoreValue !== null
    && (typeof scoreValue !== 'number' || !Number.isInteger(scoreValue)
      || scoreValue < 0 || scoreValue > 5)) return null
  if (commentValue !== undefined && typeof commentValue !== 'string') return null
  const score = typeof scoreValue === 'number' ? scoreValue : 0
  const note = typeof commentValue === 'string' ? commentValue : ''
  if (scoreValue === undefined && commentValue === undefined) return null
  return { score, note }
}

function readShopping(
  rows: unknown[],
  state: ParseState,
) {
  for (const row of rows) {
    if (typeof row !== 'string' || !row.trim()) {
      state.skipped += 1
      continue
    }
    state.pending.add(`旧版购物清单待核对：${row}`)
  }
}

export function readLegacy(input: unknown): Result {
  const state: ParseState = { pending: new Set(), skipped: 0 }
  const root = decode(input, state)
  if (!isRecord(root)) return { entries: [], combinations: [], pending: [], skipped: root == null ? state.skipped : 1 }
  const stores = root
  function rows(key: typeof legacyKeys[number]): unknown[] {
    const data = decode(stores[key], state)
    if (Array.isArray(data)) return data
    if (data != null) state.skipped++
    return []
  }
  const entries = new Map<string, LegacyEntry>()
  for (const key of ['historyRecipes', 'collectRecipes'] as const) {
    const favorite = key === 'collectRecipes'
    for (const row of rows(key)) {
      const source = isRecord(row) && !favorite ? row.recipe : row
      if (!isRecord(row) || !isRecord(source)) {
        state.skipped++
        continue
      }
      const id = originalId(source.id) ?? originalId(row.id)
      const candidate = id && convertRecipe(source, id, state)
      if (!id || !candidate) {
        state.skipped++
        continue
      }
      const history = favorite ? undefined : {
        id: historyGroupId(originalId(row.id) ?? id),
        time: readableText(row.createTime),
        input: readableHistoryInput(row),
      }
      mergeEntry(entries, id, candidate, favorite, history)
    }
  }
  const reviewData = decode(root.tryRecipes, state)
  if (reviewData != null && !isRecord(reviewData)) state.skipped++
  const reviews = isRecord(reviewData) ? reviewData : {}
  for (const [id, value] of Object.entries(reviews)) {
    if (!originalId(id)) {
      state.skipped += 1
      continue
    }
    const review = readReview(value)
    if (!review) {
      state.skipped += 1
      continue
    }
    const entry = entries.get(id)
    if (!entry) {
      const note = review.note ? `，${review.note}` : ''
      state.pending.add(`未关联的旧版评价（${id}）：${review.score} 星${note}`)
      continue
    }
    entry.cooked = true
    entry.review = review
  }

  const combinations = readCombinations(rows('commonIngredientGroups'), state)
  readShopping(rows('shoppingList'), state)

  return {
    entries: [...entries.values()],
    combinations,
    pending: [...state.pending],
    skipped: state.skipped,
  }
}
