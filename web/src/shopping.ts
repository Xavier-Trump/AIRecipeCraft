import type { Gap, Ingredient } from './meal.ts'

export type ShoppingRow = {
  gap: Gap
  amount: number | null
  note: string
  checked: boolean
}

type Purchase = Omit<ShoppingRow, 'gap'>
export type ShoppingState = { cleared: boolean; edits: Record<string, Purchase> }
export type Impact = { before: Gap; after?: Gap }

// Bind an edit to the calculated shortage. Uncertain rows have no comparable
// total, so a change to the source quantities also needs confirmation.
function key(gap: Gap) {
  const identity = [gap.name, gap.unit, gap.needs[0]?.state, gap.amount]
  if (gap.status === 'buy') return JSON.stringify(identity)
  const values = (items: Ingredient[]) => items.map(item => [item.amount, item.unit, item.state])
  return JSON.stringify([...identity, values(gap.needs), values(gap.stock)])
}

export function shoppingRows(gaps: Gap[], state: ShoppingState): ShoppingRow[] {
  if (state.cleared) return []
  return gaps.map(gap => {
    const edit = state.edits[key(gap)]
    return { gap, amount: edit?.amount ?? gap.amount, checked: edit?.checked ?? false, note: edit?.note ?? '' }
  })
}

export function editPurchase(state: ShoppingState, row: ShoppingRow): ShoppingState {
  const { gap, amount, checked, note } = row
  const edits = { ...state.edits }
  if (amount === gap.amount && !note && !checked) delete edits[key(gap)]
  else edits[key(gap)] = { amount, checked, note }
  return { ...state, edits }
}

export function restoreShopping(saved: ShoppingState | undefined, gaps: Gap[]): ShoppingState {
  const state: ShoppingState = { cleared: saved?.cleared === true, edits: {} }
  if (state.cleared || !saved?.edits) return state
  for (const gap of gaps) {
    const id = key(gap)
    const edit = saved.edits[id]
    if (!edit || typeof edit.note !== 'string' || typeof edit.checked !== 'boolean') continue
    const amount = edit.amount
    // A zero is an explicit “够用” for a previously uncertain purchase only.
    if (amount === null || amount === 0) {
      if (gap.status !== 'confirm' || edit.checked) continue
    } else if (!Number.isFinite(amount) || amount < 0) continue
    state.edits[id] = { amount, checked: edit.checked, note: edit.note }
  }
  return state
}

export function reconcile(state: ShoppingState, before: Gap[], after: Gap[]) {
  const impacts: Impact[] = []
  const edits = { ...state.edits }
  for (const gap of before) {
    const id = key(gap)
    if (!edits[id]) continue
    const next = after.find(item => item.name === gap.name)
    if (next && key(next) === id) continue
    impacts.push({ before: gap, after: next })
    delete edits[id]
  }
  return { impacts, shopping: { cleared: state.cleared, edits } }
}
