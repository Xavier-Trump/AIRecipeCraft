import { states, units } from './inventory.ts'

type BatchItem = {
  name: string
  amount: string
  unit: string
  state: string
  error?: string
}

const aliases = new Map([
  ...units.map(unit => [unit.toLowerCase(), unit] as const),
  ['克', 'g'], ['千克', 'kg'], ['公斤', 'kg'], ['毫升', 'mL'], ['升', 'L'],
])
const prefix = new RegExp('^(' + states.join('|') + ')\\s+')
const suffix = new RegExp('[（(](' + states.join('|') + ')[）)]$')

function parseEntry(input: string): BatchItem {
  const before = input.match(prefix)?.[1]
  const after = input.match(suffix)?.[1]
  const state = before || after || ''
  const body = input.replace(prefix, '').replace(suffix, '').trim()
  // Accept both 鸡肉 200 g and 鸡肉200g. Keep incomplete quantities visible for correction.
  const split = body.search(/[+\-]?[.\d]/)
  const [first, ...rest] = body.split(/\s+/)
  const name = split < 0 ? first : body.slice(0, split).trim()
  const tail = split < 0 ? rest.join(' ') : body.slice(split)
  const parts = tail.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*([^\d.\s]+)$/)
  const unitOnly = aliases.has(tail.toLowerCase())
  const amount = parts?.[1] ?? (unitOnly ? '' : tail)
  const rawUnit = parts?.[2] ?? (unitOnly ? tail : '')
  const normalized = aliases.get(rawUnit.toLowerCase())
  const row = { name, amount, unit: normalized ?? rawUnit, state }
  if (!name) return { ...row, error: '请输入食材名称' }
  if (before && after && before !== after) return { ...row, error: '食材状态冲突' }
  if (!tail) return row
  if (!parts || !Number.isFinite(Number(amount))) return { ...row, error: '数量格式不正确' }
  if (Number(amount) <= 0) return { ...row, error: '数量必须大于 0' }
  if (!normalized) return { ...row, error: '不支持的计量单位：' + rawUnit }
  return row
}

export function parseBatch(value: string): BatchItem[] {
  return value.split(/[,，、;；\r\n]+/).map(entry => entry.trim()).filter(Boolean).map(parseEntry)
}
