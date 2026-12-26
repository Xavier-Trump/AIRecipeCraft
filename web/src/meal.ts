export type Ingredient = {
  name: string;
  amount: number | null;
  unit: string;
  state?: string;
  staple?: boolean;
};

export type Gap = {
  name: string;
  status: 'buy' | 'confirm';
  amount: number | null;
  unit: string;
  needs: Ingredient[];
  stock: Ingredient[];
};

type UnitInfo = {
  dimension: string;
  factor: number;
  normalized: string;
};

const MASS_UNITS: Record<string, number> = {
  mg: 0.001,
  毫克: 0.001,
  g: 1,
  克: 1,
  kg: 1000,
  千克: 1000,
  公斤: 1000,
  斤: 500,
  两: 50,
};

const VOLUME_UNITS: Record<string, number> = {
  ml: 1,
  毫升: 1,
  l: 1000,
  升: 1000,
};

const WHOLE_UNITS = new Set(['个', '根', '瓣']);

function unitInfo(unit: string): UnitInfo {
  const normalized = unit.trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(MASS_UNITS, normalized)) {
    return { dimension: 'mass', factor: MASS_UNITS[normalized], normalized };
  }
  if (Object.prototype.hasOwnProperty.call(VOLUME_UNITS, normalized)) {
    return { dimension: 'volume', factor: VOLUME_UNITS[normalized], normalized };
  }
  return { dimension: `unit:${normalized}`, factor: 1, normalized };
}

function clean(value: number): number {
  const rounded = Number(value.toFixed(12));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function normalizedState(ingredient: Ingredient): string | undefined {
  return ingredient.state?.trim() || undefined;
}

function hasCompatibleStates(ingredients: readonly Ingredient[]): boolean {
  const states = new Set(ingredients.map(normalizedState));
  return states.size <= 1;
}

function compatibleUnits(ingredients: readonly Ingredient[]): boolean {
  if (ingredients.some((ingredient) => ingredient.unit.trim() === '')) return false;
  const dimensions = new Set(ingredients.map((ingredient) => unitInfo(ingredient.unit).dimension));
  return dimensions.size <= 1;
}

function outputUnit(needs: readonly Ingredient[], stock: readonly Ingredient[]): {
  unit: string;
  factor: number;
} {
  const all = [...needs, ...stock];
  const infos = all.map((ingredient) => unitInfo(ingredient.unit));
  const sameUnit = infos.every((info) => info.normalized === infos[0].normalized);
  if (sameUnit) {
    return { unit: needs[0].unit, factor: infos[0].factor };
  }
  if (infos[0].dimension === 'mass') {
    return { unit: 'g', factor: 1 };
  }
  return { unit: 'mL', factor: 1 };
}

function convert(ingredient: Ingredient, targetFactor: number): number {
  return clean((ingredient.amount as number) * unitInfo(ingredient.unit).factor / targetFactor);
}

export function combinedAmount(stock: Ingredient, added: Ingredient): number | null {
  if (stock.name !== added.name || stock.amount === null || added.amount === null) return null;
  const rows = [stock, added];
  if (!hasCompatibleStates(rows) || !compatibleUnits(rows)) return null;
  const total = clean(stock.amount + convert(added, unitInfo(stock.unit).factor));
  return Number.isFinite(total) ? total : null;
}

export function groupByName(items: readonly Ingredient[]) {
  const groups = new Map<string, Ingredient[]>();
  for (const item of items) {
    const rows = groups.get(item.name);
    if (rows) rows.push(item);
    else groups.set(item.name, [item]);
  }
  return groups;
}

export function totalQuantity(rows: readonly Ingredient[], preferred?: string): Ingredient | undefined {
  if (!rows.length || rows.some(item => item.amount === null) || !compatibleUnits(rows) || !hasCompatibleStates(rows)) return;
  const unit = preferred ?? outputUnit(rows, []).unit;
  const factor = unitInfo(unit).factor;
  const amount = clean(rows.reduce((sum, row) => sum + convert(row, factor), 0));
  return { ...rows[0], unit, amount };
}

function stockMatches(needs: Ingredient[], stock: Ingredient[]) {
  // An ordinary recipe can use fresh stock. A specific preparation still needs an explicit match.
  if (needs.every(item => !normalizedState(item))) {
    return stock.every(item => !normalizedState(item) || normalizedState(item) === '新鲜');
  }
  return hasCompatibleStates([...needs, ...stock]);
}

export function calculate(
  needs: readonly Ingredient[],
  stock: readonly Ingredient[],
): Gap[] {
  const needsByName = groupByName(needs);
  const stockByName = groupByName(stock);

  const gaps: Gap[] = [];
  for (const [name, neededRows] of needsByName) {
    const stockRows = stockByName.get(name) ?? [];
    const allRows = [...neededRows, ...stockRows];
    if (allRows.some((ingredient) => ingredient.staple)) continue;
    if (
      allRows.some((ingredient) => ingredient.amount === null) ||
      !stockMatches(neededRows, stockRows) ||
      !compatibleUnits(allRows)
    ) {
      gaps.push({ name, status: 'confirm', amount: null, unit: neededRows[0].unit,
        needs: neededRows, stock: stockRows });
      continue;
    }

    const target = outputUnit(neededRows, stockRows);
    const needed = clean(
      neededRows.reduce((sum, ingredient) => sum + convert(ingredient, target.factor), 0),
    );
    const available = clean(
      stockRows.reduce((sum, ingredient) => sum + convert(ingredient, target.factor), 0),
    );
    const shortage = clean(needed - available);
    if (shortage <= 0) continue;

    const unit = target.unit;
    const amount = WHOLE_UNITS.has(unit.trim().toLowerCase())
      ? Math.ceil(shortage)
      : shortage;
    gaps.push({
      name,
      status: 'buy',
      amount,
      unit,
      needs: neededRows,
      stock: stockRows,
    });
  }

  return gaps;
}
