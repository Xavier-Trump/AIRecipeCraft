import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, combinedAmount, type Ingredient } from './meal.ts';

const item = (
  name: string,
  amount: number | null,
  unit: string,
  extra: Pick<Ingredient, 'state' | 'staple'> = {},
): Ingredient => ({ name, amount, unit, ...extra });

test('stock additions keep the original unit and only combine compatible quantities', () => {
  const greens = item('青菜', 150, 'g');
  assert.equal(combinedAmount(greens, item('青菜', 0.1, 'kg')), 250);
  assert.equal(combinedAmount(item('生抽', 0.1, 'L'), item('生抽', 200, 'mL')), 0.3);
  assert.equal(combinedAmount(greens, item('青菜', null, 'g')), null);
  assert.equal(combinedAmount(greens, item('青菜', 1, '个')), null);
  assert.equal(combinedAmount(greens, item('青菜', 50, 'g', { state: '熟' })), null);
  assert.equal(combinedAmount(greens, item('白菜', 50, 'g')), null);
});

test('returns a specific shortage and treats absent stock as zero', () => {
  assert.deepEqual(
    calculate([item('鸡蛋', 4, '个'), item('白菜', 100, 'g')], [item('鸡蛋', 3, '个')]),
    [
      {
        name: '鸡蛋',
        status: 'buy',
        amount: 1,
        unit: '个',
        needs: [item('鸡蛋', 4, '个')],
        stock: [item('鸡蛋', 3, '个')],
      },
      {
        name: '白菜',
        status: 'buy',
        amount: 100,
        unit: 'g',
        needs: [item('白菜', 100, 'g')],
        stock: [],
      },
    ],
  );
  assert.deepEqual(calculate([item('番茄', 2, '个')], [item('番茄', 3, '个')]), []);
});

test('converts compatible mass and volume units before subtracting stock once', () => {
  assert.deepEqual(
    calculate([item('鸡肉', 0.5, 'kg')], [item('鸡肉', 200, 'g')]),
    [
      {
        name: '鸡肉',
        status: 'buy',
        amount: 300,
        unit: 'g',
        needs: [item('鸡肉', 0.5, 'kg')],
        stock: [item('鸡肉', 200, 'g')],
      },
    ],
  );
  assert.deepEqual(
    calculate(
      [item('鸡肉', 0.5, 'kg'), item('鸡肉', 300, 'g')],
      [item('鸡肉', 200, 'g')],
    ),
    [
      {
        name: '鸡肉',
        status: 'buy',
        amount: 600,
        unit: 'g',
        needs: [item('鸡肉', 0.5, 'kg'), item('鸡肉', 300, 'g')],
        stock: [item('鸡肉', 200, 'g')],
      },
    ],
  );
  assert.deepEqual(
    calculate([item('清水', 1.5, 'L')], [item('清水', 500, 'mL')]),
    [
      {
        name: '清水',
        status: 'buy',
        amount: 1000,
        unit: 'mL',
        needs: [item('清水', 1.5, 'L')],
        stock: [item('清水', 500, 'mL')],
      },
    ],
  );
});

test('keeps unknown quantities and incompatible units for confirmation', () => {
  const unknownNeed = item('青椒', null, '个');
  const unknownStock = item('番茄', null, 'g');
  const gramStock = item('番茄', 300, 'g');
  assert.deepEqual(
    calculate([item('番茄', 2, '个')], [gramStock]),
    [
      {
        name: '番茄',
        status: 'confirm',
        amount: null,
        unit: '个',
        needs: [item('番茄', 2, '个')],
        stock: [gramStock],
      },
    ],
  );
  assert.deepEqual(
    calculate(
      [unknownNeed, item('番茄', 2, '个')],
      [gramStock, item('青椒', 2, '个'), unknownStock],
    ),
    [
      {
        name: '青椒',
        status: 'confirm',
        amount: null,
        unit: '个',
        needs: [unknownNeed],
        stock: [item('青椒', 2, '个')],
      },
      {
        name: '番茄',
        status: 'confirm',
        amount: null,
        unit: '个',
        needs: [item('番茄', 2, '个')],
        stock: [gramStock, unknownStock],
      },
    ],
  );
});

test('preserves rows and flags conflicting or unspecified states', () => {
  const freshNeed = item('鸡肉', 300, 'g', { state: '新鲜' });
  const freshStock = item('鸡肉', 200, 'g', { state: '新鲜' });
  assert.deepEqual(
    calculate([freshNeed], [freshStock]),
    [
      {
        name: '鸡肉',
        status: 'buy',
        amount: 100,
        unit: 'g',
        needs: [freshNeed],
        stock: [freshStock],
      },
    ],
  );

  const frozenStock = item('鸡肉', 500, 'g', { state: '冷冻' });
  assert.equal(calculate([freshNeed], [frozenStock])[0].status, 'confirm');
  const ordinary = item('鸡肉', 300, 'g');
  assert.equal(calculate([ordinary], [freshStock])[0].amount, 100);
  assert.equal(calculate([ordinary], [frozenStock])[0].status, 'confirm');
  assert.equal(calculate([freshNeed], [item('鸡肉', 500, 'g')])[0].status, 'confirm');
});

test('fresh eggs offset ordinary recipe needs and round only the final shortage', () => {
  const stock = [item('鸡蛋', 2, '个', { state: '新鲜' })];
  const needs = [item('鸡蛋', 3, '个'), item('鸡蛋', 4.5, '个')];
  assert.deepEqual(needs.map(need => calculate([need], stock)[0].amount), [1, 3]);
  assert.equal(calculate(needs, stock)[0].amount, 6);
  assert.deepEqual(calculate([item('鸡蛋', 2, '个')], stock), []);
  assert.equal(calculate(needs, [item('鸡蛋', null, '个', { state: '新鲜' })])[0].status, 'confirm');
});

test('bypasses ingredients marked as staples', () => {
  assert.deepEqual(calculate([item('盐', 2, 'g', { staple: true })], []), []);
  assert.deepEqual(calculate([item('油', 10, 'mL')], [item('油', null, 'mL', { staple: true })]), []);
});

test('adds matching rows, subtracts stock, then rounds whole-item units up', () => {
  assert.deepEqual(
    calculate(
      [item('鸡蛋', 0.5, '个'), item('鸡蛋', 0.5, '个')],
      [],
    ),
    [
      {
        name: '鸡蛋',
        status: 'buy',
        amount: 1,
        unit: '个',
        needs: [item('鸡蛋', 0.5, '个'), item('鸡蛋', 0.5, '个')],
        stock: [],
      },
    ],
  );
  assert.deepEqual(
    calculate(
      [item('胡萝卜', 0.4, '根'), item('胡萝卜', 0.4, '根'), item('蒜', 1.1, '瓣')],
      [],
    ).map(({ name, amount }) => ({ name, amount })),
    [
      { name: '胡萝卜', amount: 1 },
      { name: '蒜', amount: 2 },
    ],
  );
  assert.deepEqual(
    calculate([item('鸡蛋', 1.5, '个')], [item('鸡蛋', 0.5, '个')])[0].amount,
    1,
  );
  assert.deepEqual(
    calculate([item('香料', 1.2, 'g')], [])[0].amount,
    1.2,
  );
});

test('removes floating-point artifacts from sums and differences', () => {
  assert.deepEqual(
    calculate([item('香料', 0.1, 'g'), item('香料', 0.2, 'g')], []),
    [
      {
        name: '香料',
        status: 'buy',
        amount: 0.3,
        unit: 'g',
        needs: [item('香料', 0.1, 'g'), item('香料', 0.2, 'g')],
        stock: [],
      },
    ],
  );
  assert.deepEqual(
    calculate([item('香料', 0.1, 'kg'), item('香料', 0.2, 'kg')], []),
    [
      {
        name: '香料',
        status: 'buy',
        amount: 0.3,
        unit: 'kg',
        needs: [item('香料', 0.1, 'kg'), item('香料', 0.2, 'kg')],
        stock: [],
      },
    ],
  );
});
