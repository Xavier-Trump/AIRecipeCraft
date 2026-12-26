import { useEffect, useRef, useState } from 'react'
import { editPurchase, shoppingRows, type ShoppingRow, type ShoppingState } from './shopping'
import { breakdown, sections, shoppingText } from './shoppingText'
import { Button } from './ui/button'
import { Icon } from './Icon'
import { Photo, Tag } from './Kitchen'
import { quantity, type Dish, type Menu } from './plan'
import type { Gap } from './meal'

type MealProps = { dishes: Dish[]; gaps: Gap[]; remove: (id: string) => void }

export function MealSummary({ dishes, gaps, remove, menu, onExample }: MealProps & {
  menu: Menu; onExample: (ids: string[]) => void
}) {
  const example = menu.recipes.slice(0, 2)
  return <aside className="summary panel">
    <div className="between">
      <h2><Icon name="meal" size={22} />本餐菜单{dishes.length > 0 && ' · ' + dishes.length + ' 道'}</h2>
      {dishes.length > 0 && <a className="link" href="#meal">查看购物清单 ↗</a>}
    </div>
    {dishes.length ? <>
      <div className="flex gap-2.5 flex-wrap my-3">
        {dishes.map(dish => <button className="chip" key={dish.id} aria-label={'移除' + dish.name} onClick={() => remove(dish.id)}>
          <Photo id={dish.id} />{dish.name}<Icon name="close" size={16} />
        </button>)}
      </div>
      <div aria-live="polite"><Tag gaps={gaps} /></div>
    </> : menu.source === 'fixture' ? <p className="muted mt-1.5">点「＋」把喜欢的菜加入本餐，自动合并购物清单。</p> : <>
      <p className="muted mt-1.5">点「＋」选菜，或试选两道菜看看库存够不够。</p>
      <Button className="self-start mt-3" variant="secondary" size="sm"
        onClick={() => onExample(example.map(dish => dish.id))}>
        <Icon name="spark" size={16} />体验示例 · 试选两道菜
      </Button>
    </>}
  </aside>
}

function exportList(dishes: Dish[], rows: ShoppingRow[]) {
  const link = document.createElement('a')
  const text = shoppingText(dishes, rows)
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  link.download = '本餐购物清单.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function PurchaseEditor({ row, save, close }: {
  row: ShoppingRow; save: (row: ShoppingRow) => void; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const amountField = useRef<HTMLInputElement>(null)
  const { gap } = row
  const [amount, setAmount] = useState(row.amount === null ? '' : String(row.amount))
  const [note, setNote] = useState(row.note)
  const pending = gap.status === 'confirm'
  const whole = ['个', '根', '瓣'].includes(gap.unit)
  useEffect(() => {
    dialog.current?.showModal()
    amountField.current?.focus()
  }, [])
  function submit(value: number | null) {
    save({ gap, amount: value, checked: !!value && row.checked, note: note.trim() })
    dialog.current?.close()
  }
  return <dialog className="editor" ref={dialog} onClose={close} aria-labelledby="purchase-title">
    <form onSubmit={event => {
      event.preventDefault()
      submit(amount === '' ? null : Number(amount))
    }}>
      <h2 id="purchase-title">{gap.name} · 采购调整</h2>
      <p className="muted mt-2">{breakdown(gap)}</p>
      <div className="between mt-4 mb-1">
        <label htmlFor="purchase-amount">计划购买（{gap.unit}）</label>
        <Button variant="ghost" size="sm" onClick={() => setAmount(String(gap.amount ?? ''))}>
          {pending ? '恢复待核对' : '恢复 ' + quantity(gap)}
        </Button>
      </div>
      <input ref={amountField} id="purchase-amount" type="number" required={!pending} inputMode={whole ? 'numeric' : 'decimal'}
        value={amount} onChange={event => setAmount(event.target.value)} min={whole ? 1 : 0} step={whole ? 1 : 'any'}
        placeholder="留空则保留在待核对区" />
      {pending && <Button variant="ghost" size="sm" onClick={() => submit(0)}>
        <Icon name="check" />确认库存够用
      </Button>}
      <label className="block mt-4 mb-2" htmlFor="purchase-note">备注</label>
      <input id="purchase-note" value={note} onChange={event => setNote(event.target.value)}
        maxLength={120} placeholder="例如，选嫩一点的" />
      <div className="flex justify-end gap-3 mt-6">
        <Button variant="ghost" onClick={() => dialog.current?.close()}>取消</Button>
        <Button type="submit" variant="secondary" disabled={amount !== '' && Number(amount) <= 0}>保存调整</Button>
      </div>
    </form>
  </dialog>
}

type ShoppingProps = {
  shopping: ShoppingState; save: (value: ShoppingState) => void; clear: () => void
}

function Purchases({ dishes, gaps, shopping, save, clear }: Omit<MealProps, 'remove'> & ShoppingProps) {
  const [editing, setEditing] = useState<ShoppingRow>()
  const editTrigger = useRef<HTMLButtonElement>(null)
  const regenerate = useRef<HTMLButtonElement>(null)
  const wasCleared = useRef(shopping.cleared)
  useEffect(() => {
    if (shopping.cleared && !wasCleared.current) regenerate.current?.focus()
    wasCleared.current = shopping.cleared
  }, [shopping.cleared])
  const all = shoppingRows(gaps, shopping)
  const rows = all.filter(row => row.amount !== 0)
  const enough = all.filter(row => row.amount === 0)
  const purchases = rows.filter(row => row.amount !== null)
  const bought = purchases.filter(row => row.checked).length
  const update = (row: ShoppingRow) => save(editPurchase(shopping, row))
  return <section className="purchases panel">
    <div className="between">
      <h2 className="flex items-center gap-2"><Icon name="meal" size={22} />购物清单</h2>
      {all.length > 0 && <Button variant="ghost" size="sm" onClick={clear}>清空清单</Button>}
    </div>
    {shopping.cleared ? <div className="empty">
      <p>购物清单已清空，仍保留 {dishes.length} 道菜。</p>
      <Button ref={regenerate} variant="secondary" onClick={() => save({ cleared: false, edits: {} })}>重新生成清单</Button>
    </div> : <>
      <div role="status" className="shopping-progress">
        {purchases.length > 0 && <span>已买 {bought} / {purchases.length} 项</span>}
        {rows.length > purchases.length && <span>待核对 {rows.length - purchases.length} 项</span>}
        {!rows.length && <span>食材齐全，可以开做啦！</span>}
      </div>
      {sections(rows).map(section => <section key={section.label} className="purchase-group">
        <h3>{section.label}</h3>
        {section.rows.map(row => {
          const { gap, amount, checked, note } = row
          return <div key={gap.name} className="meal-row purchase-row" data-checked={checked}>
            {amount !== null ? <input type="checkbox" aria-label={'已买' + gap.name} checked={checked}
              onChange={event => update({ ...row, checked: event.target.checked })} /> : <Icon name="info" />}
            <div className="flex-1 min-w-0">
              <strong>{gap.name}</strong>
              <p className="muted">{breakdown(gap)}</p>
              {amount !== gap.amount && gap.amount !== null && <p className="muted">计算缺口 {quantity(gap)}</p>}
              {note && <p className="text-sm text-pine mt-1">{note}</p>}
            </div>
            <Button variant="ghost" size="sm" className="purchase-edit" onClick={() => setEditing(row)}
              ref={editing?.gap.name === gap.name ? editTrigger : undefined}
              aria-label={'编辑' + gap.name + '采购量和备注'}>
              {amount === null ? '核对用量' : quantity({ amount, unit: gap.unit })}<Icon name="edit" size={15} />
            </Button>
          </div>
        })}
      </section>)}
      {enough.map(row => <div className="between hint" key={row.gap.name}>
        <span>{row.gap.name}已确认够用</span>
        <Button variant="ghost" size="sm" ref={editing?.gap.name === row.gap.name ? editTrigger : undefined}
          onClick={() => update({ ...row, amount: null })}>撤销确认</Button>
      </div>)}
      <Button size="lg" className="w-full mt-5 mb-1" onClick={() => exportList(dishes, rows)}>
        <Icon name="download" />导出购物清单
      </Button>
    </>}
    {editing && <PurchaseEditor row={editing} save={update} close={() => {
      // A confirmed quantity can move this row out of the pending group.
      editTrigger.current?.focus()
      setEditing(undefined)
    }} />}
  </section>
}

export function MealPage({ dishes, gaps, remove, ...shopping }: MealProps & ShoppingProps) {
  return <main className="meal-page">
    <section className="panel meal-dishes">
      <h1>本餐清单</h1>
      <div className="p-5">
        <div className="between mb-4">
          <h2>已选 {dishes.length} 道菜</h2><a className="link" href="#ideas">＋ 继续选菜</a>
        </div>
        {dishes.map(dish => <div className="meal-row" key={dish.id}>
          <a href={'#' + dish.id} className="flex items-center gap-3 flex-1 min-w-0">
            <Photo id={dish.id} />
            <div><strong>{dish.name}{dish.id.includes(':') && ' · ' + dish.servings + ' 人份'}</strong>
              <p className="muted">{dish.needs.slice(0, 2).map(row => row.name + ' ' + quantity(row)).join('、')}</p>
            </div>
          </a>
          <Button variant="outline" size="icon" onClick={() => remove(dish.id)} aria-label={'移除' + dish.name}><Icon name="close" /></Button>
        </div>)}
        {dishes.length ? <div className="mt-4 flex items-center gap-2 text-sm">按库存计算 <Tag gaps={gaps} /></div>
          : <p className="muted">从推荐菜谱中选一道，看看家里的食材够不够。</p>}
      </div>
    </section>
    {dishes.length > 0 && <Purchases dishes={dishes} gaps={gaps} {...shopping} />}
  </main>
}
