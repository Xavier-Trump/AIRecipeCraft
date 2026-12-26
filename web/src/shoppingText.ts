import type { Gap } from './meal.ts'
import { quantity } from './plan.ts'
import type { ShoppingRow } from './shopping.ts'

const CATEGORY_ORDER = ['蔬菜', '肉类', '海鲜', '调味品', '主食', '其他'] as const
const UNRESOLVED_LABEL = '待核对'

const CATEGORIES: readonly { label: (typeof CATEGORY_ORDER)[number]; names: ReadonlySet<string> }[] = [
  {
    label: '蔬菜',
    names: new Set([
      '番茄', '西红柿', '青椒', '小葱', '葱', '青菜', '鲜香菇', '香菇', '胡萝卜', '白菜', '蒜',
      '大蒜', '姜', '土豆', '洋葱', '黄瓜', '茄子', '菠菜', '芹菜', '西兰花', '花菜', '豆芽',
      '玉米', '莲藕', '冬瓜', '南瓜',
    ]),
  },
  {
    label: '肉类',
    names: new Set([
      '猪里脊', '猪肉', '鸡肉', '牛肉', '羊肉', '鸭肉', '火腿', '培根', '五花肉', '肉丝',
      '排骨', '鸡胸肉',
    ]),
  },
  {
    label: '海鲜',
    names: new Set([
      '虾', '鱼', '蟹', '贝', '海鲜', '明虾', '基围虾', '鲈鱼', '三文鱼', '鱿鱼', '蛤蜊',
    ]),
  },
  {
    label: '调味品',
    names: new Set([
      '食用油', '盐', '生抽', '老抽', '酱油', '蚝油', '醋', '料酒', '糖', '白糖', '冰糖',
      '胡椒', '鸡精', '味精', '香料', '辣椒粉', '豆瓣酱', '淀粉',
    ]),
  },
  {
    label: '主食',
    names: new Set([
      '熟米饭', '米饭', '米', '大米', '面条', '面', '粉丝', '馒头', '面包', '年糕', '粥',
    ]),
  },
]

function categoryLabel(name: string): string {
  const normalized = name.trim()
  for (const category of CATEGORIES) {
    if (category.names.has(normalized)) return category.label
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
