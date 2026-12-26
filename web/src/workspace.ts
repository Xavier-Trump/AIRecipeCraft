import { freshPlan, menus, quantity, restorePlan, restorePreview, storageKey, type Menu, type Plan, type Recipe } from './plan.ts'
import { readCombinations, type Combination } from './inventory.ts'
import { sessionId, validRecipe, type Batch, type GenerationSource, type Session } from './generation.ts'
import type { LegacyEntry, readLegacy } from './legacy.ts'

export type HistoryRow = { key?: string; id: string; time: string; input: string; group: string; ids: string[] }
export type Personal = {
  entries: Pick<LegacyEntry, 'recipe' | 'raw'>[]
  pending: string[]
  combinations: Combination[]
  plan: Plan
}
export type Workspace = {
  preview: ReturnType<typeof restorePreview>
  sessions: Record<string, Session>
  personal: Personal
  history: HistoryRow[]
  aiCombinations: Combination[]
}

export const localKey = 'aiRecipeCraft.v2.workspace.1'
export const format = 'AIRecipeCraft-v2-local-1'

export function personalMenu(personal: Personal): Menu {
  return { id: 'personal', source: 'legacy', label: '旧版食谱', version: 1,
    stock: personal.plan.stock, recipes: personal.entries.map(entry => entry.recipe) }
}

export function emptyWorkspace(preview = restorePreview()): Workspace {
  const plan = freshPlan(menus[0])
  plan.stock = preview.plans[preview.active].stock
  return { preview, sessions: {}, history: [], aiCombinations: [], personal: { entries: [], pending: [], combinations: [], plan } }
}

export function historyRow(session: Session): HistoryRow {
  const { menu, plan, batch } = session
  const stock = plan.stock.map(item => item.name + (item.staple ? '常备' : ' ' + quantity(item)))
  const conditions = [batch.recipes[0].servings + ' 人份', plan.cuisine, plan.flavor, plan.level,
    plan.limit && plan.limit + ' 分钟内'].filter(Boolean)
  return { id: crypto.randomUUID(), key: batch.key, time: new Date().toLocaleString('zh-CN'), group: menu.id,
    ids: menu.recipes.slice(0, batch.recipes.length).map(item => item.id),
    input: conditions.join(' · ') + ' ｜ ' + stock.join('、') }
}

export function historyLabel(group: string) {
  if (group === 'personal') return '旧版记录'
  return group.startsWith('ai-') ? 'DeepSeek' : '本地演示'
}

export function previousBatch(work: Workspace, sample: Menu, source: GenerationSource, key: string): Batch | undefined {
  const group = sessionId(sample, source)
  const session = work.sessions[group]
  if (!session) return
  const { batch, menu } = session
  if (batch.key === key && batch.recipes.length >= 3) return batch
  const row = work.history.find(item => item.group === group && item.key === key)
  if (!row || row.ids.length < 3 || row.ids.length > 5) return
  const recipes = row.ids.map(id => {
    const dish = menu.recipes.find(item => item.id === id)!
    const rawId = id.slice((group + ':' + dish.servings + ':').length)
    const alternative = dish.alternative && { ...dish.alternative, id: rawId + '-alt' }
    return { ...dish, id: rawId, alternative }
  })
  return { key, source, time: row.time, reused: true, recipes }
}

export function mergeLegacy(work: Workspace, source: ReturnType<typeof readLegacy>) {
  const { personal } = work
  const entries = [...personal.entries]
  const known = new Set(entries.map(entry => entry.recipe.id))
  const plan = structuredClone(personal.plan)
  if (!entries.length && !personal.combinations.length) {
    const active = work.preview.active
    const current = work.sessions[active]?.plan ?? work.preview.plans[active]
    if (current) plan.stock = structuredClone(current.stock)
  }
  const history = structuredClone(work.history)
  const groups = new Map(history.map(row => [row.id, row]))
  for (const entry of source.entries) {
    const { recipe, raw, review } = entry
    if (known.has(recipe.id)) continue
    known.add(recipe.id)
    entries.push({ recipe, raw })
    if (entry.favorite) plan.favorites.push(recipe.id)
    if (entry.cooked) plan.cooked.push(recipe.id)
    if (review) plan.reviews[recipe.id] = review
    if (entry.history) {
      const id = 'legacy-' + entry.history.id
      const existing = groups.get(id)
      if (existing) existing.ids.push(recipe.id)
      else {
        const row = { ...entry.history, id, group: 'personal', ids: [recipe.id] }
        history.unshift(row)
        groups.set(id, row)
      }
    }
  }
  const combinations = readCombinations([...personal.combinations, ...source.combinations])
  const unconverted = source.combinations.filter(row => !combinations.some(item => item.name === row.name))
    .map(row => '旧版组合待核对 · ' + row.name + ' · ' + row.stock.map(item => item.name + quantity(item)).join('、'))
  const pending = [...new Set([...personal.pending, ...source.pending, ...unconverted])]
  return { ...work, history, personal: { entries, plan, combinations, pending } }
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

function validLegacy(dish: Recipe) {
  return dish && typeof dish.id === 'string' && /^v1-[a-f0-9]+$/.test(dish.id) &&
    strings([dish.name, dish.alias, dish.cuisine, dish.flavor, dish.level]) && dish.name.trim() &&
    Number.isSafeInteger(dish.servings) && dish.servings >= 0 && Number.isSafeInteger(dish.time) && dish.time >= 0 &&
    strings(dish.steps) && !dish.alternative && Array.isArray(dish.needs) && dish.needs.every(item =>
      item && strings([item.name, item.unit, item.state ?? '']) && (item.amount === null || Number.isFinite(item.amount)))
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('备份文件不完整或版本不兼容')
}

function readPlan(menu: Menu, plan: Plan) {
  check(plan && Array.isArray(plan.stock) && strings(plan.selected) && strings(plan.swapped) &&
    strings(plan.favorites) && strings(plan.cooked) && plan.reviews && plan.shopping?.edits)
  const meal = plan.meal
  if (meal) {
    check(Array.isArray(meal.recipes))
    const variants = new Set<string>()
    for (const item of meal.recipes) {
      const base = menu.recipes.find(row => row.id === item?.id)
      check(base && validRecipe(item, base.servings) && item.alternative)
      const alt = item.alternative
      check(/^meal-[a-f0-9-]+$/.test(alt.id) && !variants.has(alt.id) && item.needs.some(row => row.name === alt.from))
      variants.add(alt.id)
    }
    for (const active of [meal.active, meal.undo?.active ?? []]) {
      check(strings(active) && active.every(id => variants.has(id)))
      const selected = meal.recipes.filter(row => active.includes(row.alternative!.id))
      check(new Set(selected.map(row => row.id)).size === active.length)
    }
    if (meal.undo) check(strings(meal.undo.active) && meal.undo.shopping?.edits)
  }
  const restored = restorePlan(menu, plan, true, meal)
  for (const key of ['stock', 'selected', 'favorites', 'swapped', 'cooked'] as const) {
    check(restored[key].length === plan[key].length)
  }
  check(plan.swapped.every(id => menu.recipes.some(item => item.id === id && item.alternative)))
  check(Object.keys(restored.reviews).length === Object.keys(plan.reviews).length)
  check(Object.keys(restored.shopping.edits).length === Object.keys(plan.shopping.edits).length)
  return restored
}

// Reconstruct menus from known groups, validate references before replacing any state.
export function readBackup(data: unknown): Workspace {
  check(data && typeof data === 'object' && 'format' in data && data.format === format && 'work' in data)
  const { preview, personal, sessions, history, aiCombinations = [] } = data.work as Workspace
  check(preview?.version === 2 && Array.isArray(history) && Array.isArray(personal?.entries) && strings(personal.pending))
  const result = emptyWorkspace(restorePreview(preview))
  result.aiCombinations = readCombinations(aiCombinations)
  check(result.aiCombinations.length === aiCombinations.length)
  check(result.preview.combinations.length === preview.combinations.length)
  for (const menu of menus) result.preview.plans[menu.id] = readPlan(menu, preview.plans[menu.id])
  check(personal.entries.every(entry => entry && validLegacy(entry.recipe) && strings(entry.raw)))
  const library = personalMenu(personal)
  const combinations = readCombinations(personal.combinations)
  check(combinations.length === personal.combinations.length)
  result.personal = { entries: personal.entries, pending: personal.pending, combinations, plan: readPlan(library, personal.plan) }
  const groups: Menu[] = [library]
  for (const [key, session] of Object.entries(sessions)) {
    const { menu, batch } = session
    const source = batch.source ?? 'fixture'
    check(source === 'fixture' || source === 'deepseek')
    const sample = menus.find(item => sessionId(item, source) === key)
    check(sample && menu.id === key && Array.isArray(menu.recipes) && menu.recipes.every(item =>
      item && validRecipe(item, item.servings) && Number.isSafeInteger(item.servings) && item.servings > 0 &&
      item.id.startsWith(key + ':' + item.servings + ':') && /^[a-z0-9:-]+$/.test(item.id) &&
      (!item.alternative || item.alternative.id === item.id + '-alt')))
    check(batch && typeof batch.key === 'string' && typeof batch.time === 'string' && Array.isArray(batch.recipes)
      && batch.recipes.length >= 1 && batch.recipes.length <= 5 && batch.recipes.every((item, i) =>
        item && validRecipe(item, item.servings) && menu.recipes[i]?.id === key + ':' + item.servings + ':' + item.id))
    const restored = { ...sample, id: key, source, recipes: menu.recipes }
    result.sessions[key] = { menu: restored, batch, plan: readPlan(restored, session.plan) }
    groups.push(restored)
  }
  for (const group of groups) check(new Set(group.recipes.map(item => item.id)).size === group.recipes.length)
  result.history = readableHistory(result, history)
  check(result.history.length === history.length)
  check([...menus, ...groups].some(group => group.id === preview.active))
  result.preview.active = preview.active
  return result
}

function readableHistory(work: Workspace, rows: HistoryRow[]) {
  const seen = new Set<string>()
  const groups = [personalMenu(work.personal), ...Object.values(work.sessions).map(item => item.menu)]
  return rows.filter(row => {
    const menu = groups.find(group => group.id === row?.group)
    if (!menu || seen.has(row.id) || !strings([row.id, row.time, row.input]) || !strings(row.ids) || !row.ids.length) return false
    if (!row.ids.every(id => menu.recipes.some(item => item.id === id))) return false
    seen.add(row.id)
    return true
  })
}

export function backup(work: Workspace) {
  return JSON.stringify({ format, work })
}

export function loadWorkspace(local: boolean) {
  try {
    const record = local && localStorage.getItem(localKey)
    if (record) {
      const data = JSON.parse(record)
      try {
        return { work: readBackup(data), damaged: false }
      } catch {
        // Keep readable sections accessible without overwriting damaged browser data.
        const saved = data?.work as Workspace
        const work = emptyWorkspace(restorePreview(saved?.preview))
        for (const [id, session] of Object.entries(saved?.sessions ?? {})) {
          try {
            const section = { ...work, sessions: { [id]: session } }
            work.sessions[id] = readBackup({ format, work: section }).sessions[id]
          } catch {
            // One malformed group must not hide the other kitchen.
          }
        }
        const recovered = saved?.personal
        if (Array.isArray(recovered?.entries)) {
          const entries = recovered.entries.filter(entry => entry && validLegacy(entry.recipe) && strings(entry.raw))
          const menu = personalMenu({ ...work.personal, entries })
          work.personal = { entries, plan: restorePlan(menu, recovered.plan, true),
            combinations: readCombinations(recovered.combinations), pending: strings(recovered.pending) ? recovered.pending : [] }
        }
        work.aiCombinations = readCombinations(saved?.aiCombinations)
        if (Array.isArray(saved?.history)) work.history = readableHistory(work, saved.history)
        if (work.sessions[saved?.preview?.active] || saved?.preview?.active === 'personal') work.preview.active = saved.preview.active
        return { work, damaged: true }
      }
    }
    const sample = localStorage.getItem(storageKey)
    return { work: emptyWorkspace(restorePreview(sample ? JSON.parse(sample) : undefined)), damaged: false }
  } catch {
    return { work: emptyWorkspace(), damaged: true }
  }
}
