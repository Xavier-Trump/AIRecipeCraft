import type { Ingredient } from './meal.ts'

export const categories = [
  { label: '蛋奶豆', names: ['鸡蛋', '鸭蛋', '鹌鹑蛋', '牛奶', '嫩豆腐', '豆腐', '豆浆', '豆干'] },
  {
    label: '蔬菜',
    names: [
      '番茄', '西红柿', '青椒', '小葱', '葱', '青菜', '鲜香菇', '香菇', '胡萝卜', '白菜', '蒜',
      '大蒜', '姜', '土豆', '洋葱', '黄瓜', '茄子', '菠菜', '芹菜', '西兰花', '花菜', '豆芽',
      '玉米', '莲藕', '冬瓜', '南瓜',
    ],
  },
  {
    label: '肉类',
    names: [
      '猪里脊', '猪肉', '鸡肉', '牛肉', '羊肉', '鸭肉', '火腿', '培根', '五花肉', '肉丝',
      '排骨', '鸡胸肉',
    ],
  },
  {
    label: '海鲜',
    names: [
      '虾', '鱼', '蟹', '贝', '海鲜', '明虾', '基围虾', '鲈鱼', '三文鱼', '鱿鱼', '蛤蜊',
    ],
  },
  {
    label: '调味品',
    names: [
      '食用油', '盐', '生抽', '老抽', '酱油', '蚝油', '醋', '料酒', '糖', '白糖', '冰糖',
      '胡椒', '鸡精', '味精', '香料', '辣椒粉', '豆瓣酱', '淀粉',
    ],
  },
  {
    label: '主食',
    names: [
      '熟米饭', '米饭', '米', '大米', '面条', '面', '粉丝', '馒头', '面包', '年糕', '粥',
    ],
  },
]

export const units = ['个', '根', '瓣', 'g', 'kg', 'mL', 'L']
export const states = ['新鲜', '冷冻', '熟食']
export const condiments = categories.find(group => group.label === '调味品')!.names
export const water: Ingredient = { name: '清水', unit: 'mL', amount: null, staple: true }
export type Combination = { name: string; stock: Ingredient[] }

export function ingredientName(value: string) {
  const name = value.trim()
  if (name === '西红柿') return '番茄'
  return name
}

export function defaultUnit(name: string) {
  if (['鸡蛋', '鸭蛋', '鹌鹑蛋', '番茄', '青椒'].includes(name)) return '个'
  if (['清水', '食用油', '生抽', '酱油', '老抽', '醋', '料酒', '牛奶', '豆浆'].includes(name)) return 'mL'
  if (['胡萝卜', '小葱'].includes(name)) return '根'
  return name === '蒜' ? '瓣' : 'g'
}

export function hasMain(stock: Ingredient[]) {
  return stock.some(item => !item.staple && !condiments.includes(item.name) && item.amount !== 0)
}

function stockKey(item: Ingredient) {
  return JSON.stringify([item.name, item.state ?? '', !!item.staple])
}

export function snapshot(name: string, stock: Ingredient[]): Combination {
  return { name: name.trim(), stock: stock.map(item => ({ ...item })) }
}

// T11 stored edits against the preset. A complete inventory can omit any preset item.
export function readInventory(saved: Ingredient[], baseline: Ingredient[] = [water]): Ingredient[] {
  const items = new Map(baseline.map(item => [stockKey(item), { ...item }]))
  for (const row of saved) {
    if (typeof row?.name !== 'string' || !units.includes(row.unit)) continue
    const name = ingredientName(row.name)
    if (!name || name.length > 30 || baseline.some(item => item.staple && item.name === name)) continue
    const { amount, unit, state } = row
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) continue
    if (state && !states.includes(state)) continue
    const item: Ingredient = { name, amount, unit }
    if (row.staple === true && condiments.includes(name) && amount === null) item.staple = true
    else if (state) item.state = state
    items.set(stockKey(item), item)
  }
  return [...items.values()]
}

export function readCombinations(saved: unknown): Combination[] {
  const combinations: Combination[] = []
  if (!Array.isArray(saved)) return combinations
  for (const record of saved) {
    if (typeof record?.name !== 'string' || !Array.isArray(record.stock)) continue
    const name = record.name.trim()
    if (!name || name.length > 30 || combinations.some(item => item.name === name)) continue
    const stock = readInventory(record.stock)
    if (hasMain(stock)) combinations.push({ name, stock })
  }
  return combinations
}
