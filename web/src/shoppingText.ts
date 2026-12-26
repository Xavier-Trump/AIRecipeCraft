import { categories } from './inventory.ts'
import type { Gap } from './meal.ts'
import { quantity } from './plan.ts'
import type { ShoppingRow } from './shopping.ts'

const CATEGORY_ORDER = ['蔬菜', '肉类', '海鲜', '调味品', '主食', '其他'] as const
const UNRESOLVED_LABEL = '待核对'

function categoryLabel(name: string): string {
  const normalized = name.trim()
  for (const category of categories) {
    if (category.label !== '蛋奶豆' && category.names.includes(normalized)) return category.label
  }
  return '其他'
}

export function breakdown(gap: Gap): string {
  return '需 ' + gap.needs.map(quantity).join(' + ')
    + ' · 已有 ' + (gap.stock.map(quantity).join(' + ') || '0')
}

export function sections(rows: ShoppingRow[]): { label: string; rows: ShoppingRow[] }[] {
  const grouped: { label: string; rows: ShoppingRow[] }[] = [
    ...CATEGORY_ORDER.map(label => ({ label, rows: [] as ShoppingRow[] })),
    { label: UNRESOLVED_LABEL, rows: [] },
  ]

  for (const row of rows) {
    if (row.amount === 0) continue
    const label = row.amount === null ? UNRESOLVED_LABEL : categoryLabel(row.gap.name)
    grouped.find(section => section.label === label)?.rows.push(row)
  }

  return grouped.filter(section => section.rows.length > 0)
}

function shoppingLine(row: ShoppingRow): string {
  const mark = row.checked ? '[x]' : '[ ]'
  const quantity = row.amount === null
    ? breakdown(row.gap)
    : String(row.amount) + row.gap.unit
  const note = row.note.trim()
  return `${mark} ${row.gap.name} ${quantity}${note ? ` · 备注：${note}` : ''}`
}

export function shoppingText(dishes: { name: string }[], rows: ShoppingRow[]): string {
  const lines = ['本餐菜单', ...dishes.map(dish => dish.name)]
  const groups = sections(rows)
  if (!groups.length) lines.push('', '食材齐全')

  for (const section of groups) {
    lines.push('', section.label)
    for (const row of section.rows) lines.push(shoppingLine(row))
  }
  return lines.join('\n')
}
