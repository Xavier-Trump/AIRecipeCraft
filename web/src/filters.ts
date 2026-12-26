import type { Candidate } from './plan.ts'

export const cuisines = ['中餐', '西餐', '日韩', '东南亚'] as const
export const flavors = ['辣', '甜', '咸', '酸', '清淡'] as const
export const levels = ['新手友好', '家常菜', '大厨级'] as const

export type Filters = {
  cuisine: string
  flavor: string
  level: string
  limit: number
}

export const defaultFilters: Filters = {
  cuisine: '',
  flavor: '',
  level: '',
  limit: 0,
}

const demoFlavorTags: Readonly<Record<string, readonly string[]>> = {
  tomato: ['甜', '酸'],
  'tomato-alt': ['甜', '酸'],
  pepper: ['咸'],
  'pepper-alt': ['咸', '甜'],
  rice: ['咸'],
  'rice-alt': ['清淡'],
  tofu: ['清淡', '甜'],
  'tofu-alt': ['清淡', '甜'],
  greens: ['清淡'],
  'greens-alt': ['清淡'],
  pork: ['咸'],
  'pork-alt': ['咸', '甜'],
}

function validOption(value: unknown, options: readonly string[]): string {
  return typeof value === 'string' && options.includes(value) ? value : ''
}

function validLimit(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0
}

export function restoreFilters(saved?: Partial<Filters>): Filters {
  return {
    cuisine: validOption(saved?.cuisine, cuisines),
    flavor: validOption(saved?.flavor, flavors),
    level: validOption(saved?.level, levels),
    limit: validLimit(saved?.limit),
  }
}

export function matchesFilters(dish: Candidate, filters: Filters): boolean {
  const selected = restoreFilters(filters)
  if (selected.cuisine && dish.cuisine !== selected.cuisine) return false
  if (selected.flavor) {
    const variant = dish.variant.split(':').at(-1)!
    const tags = Object.hasOwn(demoFlavorTags, variant) ? demoFlavorTags[variant] : undefined
    if (tags ? !tags.includes(selected.flavor) : !dish.flavor.includes(selected.flavor)) return false
  }
  if (selected.level && dish.level !== selected.level) return false
  return !selected.limit || dish.time <= selected.limit
}
