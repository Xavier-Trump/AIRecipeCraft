import test from 'node:test'
import assert from 'node:assert/strict'
import type { Gap, Ingredient } from './meal.ts'
import type { ShoppingRow } from './shopping.ts'
import { breakdown, sections, shoppingText } from './shoppingText.ts'

const item = (name: string, amount: number | null, unit: string): Ingredient => ({
  name,
  amount,
  unit,
})

const gap = (
  name: string,
  status: Gap['status'],
  amount: number | null,
  unit: string,
  needs: Ingredient[] = [item(name, amount, unit)],
  stock: Ingredient[] = [],
): Gap => ({ name, status, amount, unit, needs, stock })

const row = (value: Gap, extra: Partial<ShoppingRow> = {}): ShoppingRow => ({
  gap: value,
  amount: value.amount,
  checked: false,
  note: '',
  ...extra,
})

test('groups resolved rows in fixed categories and sends all unresolved rows to 待核对', () => {
  const rows = [
    row(gap('番茄', 'buy', 2, '个')),
    row(gap('猪里脊', 'buy', 150, 'g')),
    row(gap('基围虾', 'buy', 300, 'g')),
    row(gap('生抽', 'buy', 15, 'mL')),
    row(gap('熟米饭', 'buy', 100, 'g')),
    row(gap('鸡蛋', 'buy', 1, '个')),
    row(gap('白菜', 'confirm', null, 'g', [item('白菜', 200, 'g')], [item('白菜', 150, 'g')]), {
      amount: null,
    }),
    row(gap('番茄', 'confirm', null, '个', [item('番茄', 2, '个')], [item('番茄', 300, 'g')]), {
      amount: null,
    }),
  ]

  const grouped = sections(rows)
  assert.deepEqual(grouped.map(section => section.label), [
    '蔬菜', '肉类', '海鲜', '调味品', '主食', '其他', '待核对',
  ])
  assert.equal(grouped[0].rows[0], rows[0])
  assert.equal(grouped[1].rows[0], rows[1])
  assert.equal(grouped[2].rows[0], rows[2])
  assert.equal(grouped[3].rows[0], rows[3])
  assert.equal(grouped[4].rows[0], rows[4])
  assert.equal(grouped[5].rows[0], rows[5])
  assert.deepEqual(grouped[6].rows, [rows[6], rows[7]])
})

test('maps all known sample ingredients and falls back to 其他', () => {
  const expected: Record<string, string> = {
    蔬菜: '番茄 青椒 小葱 青菜 鲜香菇 胡萝卜 白菜 蒜',
    肉类: '猪里脊',
    调味品: '食用油 盐 生抽',
    主食: '熟米饭',
    其他: '鸡蛋 嫩豆腐 自制酱料',
  }

  for (const [label, names] of Object.entries(expected)) {
    const rows = names.split(' ').map(name => row(gap(name, 'buy', 1, '份')))
    const grouped = sections(rows)
    assert.deepEqual(grouped.map(section => section.label), [label])
    assert.deepEqual(grouped[0].rows.map(value => value.gap.name), names.split(' '))
  }
})

test('keeps original need and stock units in breakdown', () => {
  assert.equal(
    breakdown(gap(
      '鸡肉',
      'buy',
      300,
      'g',
      [item('鸡肉', 0.5, 'kg'), item('鸡肉', 300, 'g')],
      [item('鸡肉', 200, 'g')],
    )),
    '需 0.5kg + 300g · 已有 200g',
  )
  assert.equal(
    breakdown(gap('青椒', 'confirm', null, '个', [item('青椒', null, '个')], [])),
    '需 数量未知 · 已有 0',
  )
})

test('exports grouped final quantities with checkbox state and notes', () => {
  const tomato = row(gap('番茄', 'buy', 2, '个'), {
    amount: 3,
    checked: true,
    note: '  切块  ',
  })
  const cabbage = row(
    gap('白菜', 'confirm', null, 'g', [item('白菜', 200, 'g')], [item('白菜', 150, 'g')]),
    { amount: null, note: '确认剩余量' },
  )
  const egg = row(gap('鸡蛋', 'confirm', null, '个', [item('鸡蛋', 2, '个')]), {
    amount: 2,
  })

  const text = shoppingText([{ name: '番茄滑蛋' }, { name: '青椒炒蛋' }], [tomato, egg, cabbage])
  assert.equal(text, [
    '本餐菜单',
    '番茄滑蛋',
    '青椒炒蛋',
    '',
    '蔬菜',
    '[x] 番茄 3个 · 备注：切块',
    '',
    '其他',
    '[ ] 鸡蛋 2个',
    '',
    '待核对',
    '[ ] 白菜 需 200g · 已有 150g · 备注：确认剩余量',
  ].join('\n'))
  assert.equal(Buffer.from(text, 'utf8').toString('utf8'), text)
})

test('exports 食材齐全 when there are no shopping rows', () => {
  assert.equal(
    shoppingText([{ name: '番茄滑蛋' }], []),
    '本餐菜单\n番茄滑蛋\n\n食材齐全',
  )
})

test('excludes an item explicitly confirmed as sufficient from the purchase list', () => {
  const confirmed = row(gap('鸡蛋', 'confirm', null, '个', [item('鸡蛋', 2, '个')]), {
    amount: 0,
  })

  assert.deepEqual(sections([confirmed]), [])
  assert.equal(shoppingText([{ name: '番茄滑蛋' }], [confirmed]), '本餐菜单\n番茄滑蛋\n\n食材齐全')
})
