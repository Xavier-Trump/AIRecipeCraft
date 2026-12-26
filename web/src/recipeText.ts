import { calculate, groupByName, totalQuantity, type Gap, type Ingredient } from './meal.ts'
import { prepare, quantity, type Plan, type Recipe } from './plan.ts'

function total(items: readonly Ingredient[], preferred?: string) {
  if (!items.length) return '0'
  const sum = totalQuantity(items, preferred)
  return sum ? quantity(sum) : items.map(quantity).join(' + ')
}

function ingredientGroups(needs: readonly Ingredient[], stock: readonly Ingredient[]) {
  const gaps = calculate(needs, stock)
  const gapsByName = new Map(gaps.map(gap => [gap.name, gap]))
  const needsByName = groupByName(needs)
  const available: string[] = []
  const shortage: string[] = []
  const uncertain: string[] = []

  for (const [name, rows] of needsByName) {
    const gap = gapsByName.get(name)
    if (!gap) {
      available.push(`${name}：需 ${total(rows)}`)
      continue
    }

    const line = gapLine(gap, rows)
    if (gap.status === 'buy') shortage.push(line)
    else uncertain.push(line)
  }

  return { available, shortage, uncertain }
}

function gapLine(gap: Gap, needs: readonly Ingredient[]): string {
  if (gap.status === 'buy') {
    return `${gap.name}：需 ${total(needs, gap.unit)} · 已有 ${total(gap.stock, gap.unit)} · 缺 ${quantity(gap)}`
  }
  return `${gap.name}：需 ${total(needs)} · 已有 ${total(gap.stock)}`
}

function reviewLines(review: Plan['reviews'][string] | undefined): string[] {
  if (!review) return []
  const score = Number.isFinite(review.score)
    ? Math.max(0, Math.min(5, Math.floor(review.score)))
    : 0
  const note = review.note.trim()
  const lines: string[] = []
  if (score > 0) lines.push('★'.repeat(score) + '☆'.repeat(5 - score))
  if (note) lines.push(`心得：${note}`)
  return lines.length ? ['', '评价', ...lines] : []
}

export function recipeText(recipe: Recipe, plan: Plan): string {
  const dish = prepare(recipe, plan.swapped.includes(recipe.id))
  const groups = ingredientGroups(dish.needs, plan.stock)
  const serving = dish.servings > 0 ? `${dish.servings} 人份` : '旧版人份待核对'
  const time = dish.time > 0 ? `${dish.time} 分钟` : '用时未知'
  const level = dish.level.trim() || '难度未知'
  const lines = [
    dish.name.trim(),
    `${serving} · ${time} · ${level}`,
    '',
    '食材',
  ]

  for (const [label, rows] of [
    ['已有', groups.available],
    ['缺少', groups.shortage],
    ['待确认', groups.uncertain],
  ] as const) {
    if (!rows.length) continue
    lines.push('', label, ...rows.map(row => `- ${row}`))
  }

  if (!groups.available.length && !groups.shortage.length && !groups.uncertain.length) {
    lines.push('旧版食材用量待核对')
  }

  if (dish.swapped && recipe.alternative) {
    const alternative = recipe.alternative
    lines.push(
      '',
      '替代说明',
      `${alternative.from.trim()} → ${alternative.to.name.trim()} ${quantity(alternative.to)}`,
      `推荐理由：${alternative.reason.trim()}`,
      `步骤调整：${alternative.adjust.trim()}`,
    )
  }

  const steps = dish.steps.map((step, index) => `${index + 1}. ${step.trim()}`)
  if (steps.length) lines.push('', '烹饪步骤', ...steps)

  lines.push(...reviewLines(plan.reviews[dish.variant]))
  return lines.join('\n')
}
