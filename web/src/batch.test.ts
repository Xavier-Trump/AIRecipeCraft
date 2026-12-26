import assert from 'node:assert/strict'
import test from 'node:test'
import { parseBatch } from './batch.ts'

test('splits all supported delimiters and skips empty entries', () => {
  assert.deepEqual(parseBatch('鸡肉, 番茄，鸡蛋、牛奶; 豆腐；\n葱\r\n,,大米'), [
    { name: '鸡肉', amount: '', unit: '', state: '' },
    { name: '番茄', amount: '', unit: '', state: '' },
    { name: '鸡蛋', amount: '', unit: '', state: '' },
    { name: '牛奶', amount: '', unit: '', state: '' },
    { name: '豆腐', amount: '', unit: '', state: '' },
    { name: '葱', amount: '', unit: '', state: '' },
    { name: '大米', amount: '', unit: '', state: '' },
  ])
})

test('parses the example quantities and preserves the typed ingredient name', () => {
  assert.deepEqual(parseBatch('鸡肉 200g、西红柿 2 个、鸡蛋 3 个'), [
    { name: '鸡肉', amount: '200', unit: 'g', state: '' },
    { name: '西红柿', amount: '2', unit: '个', state: '' },
    { name: '鸡蛋', amount: '3', unit: '个', state: '' },
  ])
})

test('normalizes supported units and keeps decimal amounts', () => {
  const rows = parseBatch('鸡肉 0.5克、牛肉 1.25千克、羊肉 2公斤、牛奶 250毫升、水 1.5升、葱 2根、蒜 3瓣')
  assert.deepEqual(rows.map(({ amount, unit, error }) => ({ amount, unit, error })), [
    { amount: '0.5', unit: 'g', error: undefined },
    { amount: '1.25', unit: 'kg', error: undefined },
    { amount: '2', unit: 'kg', error: undefined },
    { amount: '250', unit: 'mL', error: undefined },
    { amount: '1.5', unit: 'L', error: undefined },
    { amount: '2', unit: '根', error: undefined },
    { amount: '3', unit: '瓣', error: undefined },
  ])
  assert.equal(parseBatch('油 10ML')[0].unit, 'mL')
})

test('reads optional states as whitespace prefixes or parenthesized suffixes', () => {
  assert.deepEqual(parseBatch('新鲜 鸡肉 200g；冷冻 虾；熟食 牛肉（熟食）；番茄 2 个(冷冻)'), [
    { name: '鸡肉', amount: '200', unit: 'g', state: '新鲜' },
    { name: '虾', amount: '', unit: '', state: '冷冻' },
    { name: '牛肉', amount: '', unit: '', state: '熟食' },
    { name: '番茄', amount: '2', unit: '个', state: '冷冻' },
  ])
})

test('flags zero, negative, unsupported, malformed, and unnamed amounts in Chinese', () => {
  assert.deepEqual(parseBatch('鸡肉 0g；牛肉 -2g；羊肉 2 斤；番茄 2x；豆腐 2；葱 g；鸡蛋 1.2.3g；鸡肉 abc；200g'), [
    { name: '鸡肉', amount: '0', unit: 'g', state: '', error: '数量必须大于 0' },
    { name: '牛肉', amount: '-2', unit: 'g', state: '', error: '数量必须大于 0' },
    { name: '羊肉', amount: '2', unit: '斤', state: '', error: '不支持的计量单位：斤' },
    { name: '番茄', amount: '2', unit: 'x', state: '', error: '不支持的计量单位：x' },
    { name: '豆腐', amount: '2', unit: '', state: '', error: '数量格式不正确' },
    { name: '葱', amount: '', unit: 'g', state: '', error: '数量格式不正确' },
    { name: '鸡蛋', amount: '1.2.3g', unit: '', state: '', error: '数量格式不正确' },
    { name: '鸡肉', amount: 'abc', unit: '', state: '', error: '数量格式不正确' },
    { name: '', amount: '200', unit: 'g', state: '', error: '请输入食材名称' },
  ])
})

test('compact entries cannot turn an invalid amount into an ingredient name', () => {
  const rows = parseBatch('鸡肉200g、鸡蛋-1个、冷冻 牛肉（熟食）、菜 2constructor')
  assert.deepEqual(rows[0], { name: '鸡肉', amount: '200', unit: 'g', state: '' })
  assert.ok(rows.slice(1).every(row => row.error))
})
