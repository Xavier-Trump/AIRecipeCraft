import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { Button } from './ui/button'
import { StockEditor } from './StockEditor'
import { condiments, defaultUnit, hasMain, snapshot, water, type Combination } from './inventory'
import type { Ingredient } from './meal'
import { quantity } from './plan'

export type LibraryProps = {
  combinations: Combination[]
  saveCombinations: (items: Combination[]) => void
}

type ManagerProps = LibraryProps & {
  library: boolean
  stock: Ingredient[]
  options: Map<string, string>
  apply: (stock: Ingredient[]) => void
  close: () => void
}

function describe(stock: Ingredient[]) {
  const main = stock.filter(item => !item.staple).map(item => item.name + ' ' + quantity(item))
  const staples = stock.filter(item => item.staple).map(item => item.name)
  return main.join('、') + ' · 常备' + staples.join('、')
}

function InventoryDraft({ stock, change, options }: {
  stock: Ingredient[]; change: (value: Ingredient[]) => void; options: Map<string, string>
}) {
  const [editing, edit] = useState<Ingredient | null>()
  const add = useRef<HTMLButtonElement>(null)
  const items = stock.filter(item => !item.staple)
  const staples = stock.filter(item => item.staple).map(item => item.name)
  function toggle(name: string) {
    if (staples.includes(name)) change(stock.filter(row => !row.staple || row.name !== name))
    else change([...stock, { name, amount: null, unit: defaultUnit(name), staple: true }])
  }
  return <>
    <div className="between mt-4">
      <Button ref={add} variant="outline" size="sm" onClick={() => edit(null)}><Icon name="plus" size={16} />添加食材</Button>
      <Button variant="ghost" size="sm" onClick={() => change([water])}>清空重选</Button>
    </div>
    <ul className="inventory-list">
      {items.map((item, index) => <li className="inventory-row" key={item.name + ':' + index}>
        <button type="button" className="flex-1 between" onClick={() => edit(item)}>
          <strong>{item.name}</strong><span className="ml-auto text-pine">{quantity(item)}</span><Icon name="edit" size={14} />
        </button>
        <Button size="icon" variant="ghost" aria-label={'移除' + (item.state ?? '') + item.name}
          onClick={() => { add.current?.focus(); change(stock.filter(row => row !== item)) }}><Icon name="close" size={16} /></Button>
      </li>)}
    </ul>
    {!hasMain(stock) && <p role="alert" className="text-chili mt-2">请添加至少一种主料，调味品可选。</p>}
    <fieldset className="mt-4">
      <legend className="font-semibold">家里常备 <small>· 清水默认常备</small></legend>
      <div className="condiments">
        {condiments.map(name => <label key={name}>
          <input type="checkbox" checked={staples.includes(name)} onChange={() => toggle(name)} />{name}
        </label>)}
      </div>
      <p className="muted">常备调料按够用计算，取消勾选后按库存扣减。</p>
    </fieldset>
    {editing !== undefined && <StockEditor item={editing} stock={stock} options={options}
      save={next => { if (next.length < stock.length) add.current?.focus(); change(next) }} close={() => edit(undefined)} />}
  </>
}

type Screen = 'inventory' | 'list' | 'new' | 'edit' | 'load' | 'delete'
const titles = { inventory: '食材与调料', list: '常用组合', new: '保存新组合', edit: '编辑组合', load: '替换当前冰箱？', delete: '删除这个组合？' }

export function InventoryManager({ library, stock, options, apply, close, combinations, saveCombinations }: ManagerProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const nameField = useRef<HTMLInputElement>(null)
  const [screen, setScreen] = useState<Screen>(library ? 'list' : 'inventory')
  const [selected, select] = useState<Combination>()
  const [name, setName] = useState('')
  const [draft, setDraft] = useState(stock)
  const taken = combinations.some(row => row !== selected && row.name === name.trim())
  const dismiss = () => dialog.current?.close()
  const inLibrary = screen === 'list'
  const managing = screen === 'inventory'
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => {
    dialog.current?.scrollTo(0, 0)
    const initial = nameField.current ?? heading.current
    initial?.focus()
  }, [screen])

  function open(next: Screen, combination?: Combination) {
    select(combination)
    setDraft(combination?.stock ?? stock)
    setName(combination?.name ?? '')
    setScreen(next)
  }
  function useStock(value: Ingredient[]) {
    dismiss()
    apply(value.map(item => ({ ...item })))
  }
  function save() {
    if (managing) return useStock(draft)
    const copy = snapshot(name, draft)
    saveCombinations(selected ? combinations.map(row => row === selected ? copy : row) : [...combinations, copy])
    open('list')
  }
  return <dialog className="editor inventory-manager" ref={dialog} onClose={event => { if (event.target === event.currentTarget) close() }} aria-labelledby="manager-title">
    <div className="between">
      <h2 ref={heading} tabIndex={-1} id="manager-title">{titles[screen]}</h2>
      <Button size="icon" variant="ghost" aria-label="关闭" onClick={dismiss}><Icon name="close" /></Button>
    </div>
    {inLibrary ? <>
      <div className="save-current">
        <p className="muted">当前冰箱 · {stock.filter(item => !item.staple).length} 项食材</p>
        <Button variant="secondary" size="sm" onClick={() => open('new')}><Icon name="plus" size={16} />保存当前组合</Button>
      </div>
      {!combinations.length && <p className="muted my-5">把常做的食材搭配存下来，下次就能一键载入。用量、状态和常备调料会一起保存。</p>}
      {combinations.map(row => <section className="combo" key={row.name}>
        <h3>{row.name}</h3><p className="muted my-2">{describe(row.stock)}</p>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" className="mr-auto text-chili" onClick={() => open('delete', row)}>删除</Button>
          <Button size="sm" variant="outline" onClick={() => open('edit', row)}>编辑</Button>
          <Button size="sm" variant="secondary" onClick={() => open('load', row)}>载入组合</Button>
        </div>
      </section>)}
    </> : screen === 'load' || screen === 'delete' ? <>
      <h3 className="mt-4">{name}</h3><p className="muted mt-2">{describe(draft)}</p>
      <p className="mt-4">{screen === 'load' ? '此组合会替换当前示例的食材和常备调料，并重新计算本餐缺口。' : '删除后无法恢复。当前冰箱里的食材会保留。'}</p>
      <div className="editor-actions">
        <Button variant="ghost" onClick={() => open('list')}>取消</Button>
        {screen === 'load' ? <Button variant="secondary" onClick={() => useStock(draft)}>确认载入</Button>
          : <Button onClick={() => { saveCombinations(combinations.filter(row => row !== selected)); open('list') }}>确认删除</Button>}
      </div>
    </> : <>
      {!managing && <label className="block mt-3">组合名称
        <input ref={nameField} className="mt-1" value={name} maxLength={30} placeholder="例如，工作日晚餐" onChange={event => setName(event.target.value)} />
      </label>}
      {taken && <p role="alert" className="text-chili">已有同名组合，请换个名称。</p>}
      <InventoryDraft stock={draft} change={setDraft} options={options} />
      <div className="editor-actions">
        <Button variant="ghost" onClick={() => managing ? dismiss() : open('list')}>取消</Button>
        {screen === 'edit' && <Button variant="outline" onClick={() => {
          select(undefined)
          setName(name.trim() === selected?.name ? '' : name)
          setScreen('new')
        }}>另存为</Button>}
        <Button variant="secondary" onClick={save} disabled={!hasMain(draft) || (!managing && (!name.trim() || taken))}>
          {managing ? '应用到冰箱' : selected ? '保存修改' : '保存组合'}
        </Button>
      </div>
    </>}
  </dialog>
}
