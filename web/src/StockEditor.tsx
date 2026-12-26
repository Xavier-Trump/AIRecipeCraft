import { useEffect, useRef, useState } from 'react'
import { parseBatch } from './batch'
import { categories, defaultUnit, ingredientName, states, units } from './inventory'
import { combinedAmount, type Ingredient } from './meal'
import { quantity } from './plan'
import { Button } from './ui/button'
import { Icon } from './Icon'

const catalog = categories.flatMap(group => group.names)

type StockProps = {
  stock: Ingredient[]
  options: Map<string, string>
  save: (stock: Ingredient[]) => void
  close: () => void
}

function findMatch(stock: Ingredient[], name: string, state: string) {
  return stock.find(row => row.name === name && (row.staple || (row.state ?? '') === state))
}

function put(stock: Ingredient[], match: Ingredient | undefined, next: Ingredient) {
  return match ? stock.map(row => row === match ? next : row) : [...stock, next]
}

function BatchEntry({ stock, options, save, close }: StockProps) {
  const [text, setText] = useState('')
  const [choices, setChoices] = useState<Record<number, string>>({})
  let next = stock
  let ready = true
  const rows = parseBatch(text).map(({ name: input, unit, amount, state, error }, index) => {
    const name = ingredientName(input)
    const match = findMatch(next, name, state)
    const item: Ingredient = {
      name, unit: unit || match?.unit || options.get(name) || defaultUnit(name),
      amount: amount ? Number(amount) : null, state: state || undefined,
    }
    if (match?.staple) error = name + '已设为常备，请先取消常备或删去此项。'
    if (name.length > 30) error = '名称限 30 个字符。'
    const total = match && !error ? combinedAmount(match, item) : null
    const action = choices[index]
    if (error || (match && !action)) ready = false
    else if (match && action === 'add' && total !== null) next = put(next, match, { ...match, amount: total })
    else if (action !== 'skip') next = put(next, match, item)
    return <li key={index} className="inventory-row">
      <div><strong>{input}{input !== name && ' → ' + name}</strong>
        <p className={error ? 'text-chili' : 'muted'}>{error || quantity(item) + (!options.has(name) ? ' · 本组未用到' : '')}</p>
      </div>
      {match && !error && <select aria-label={name + '重复处理'} value={action || ''} onChange={event => {
        // Later duplicate totals depend on all preceding decisions.
        const previous = Object.entries(choices).filter(([key]) => Number(key) < index)
        setChoices({ ...Object.fromEntries(previous), [index]: event.target.value })
      }}>
        <option value="">已有 {quantity(match)}</option>
        {total !== null && <option value="add">累加至 {total}{match.unit}</option>}
        <option value="replace">替换用量</option><option value="skip">跳过</option>
      </select>}
    </li>
  })
  return <>
    <label className="block mt-4 mb-2" htmlFor="batch-input">每行一种食材，也可用顿号分隔</label>
    <textarea id="batch-input" rows={3} value={text} onChange={event => { setText(event.target.value); setChoices({}) }}
      placeholder="冷冻 鸡肉 200g、番茄 2 个、鸡蛋 3 个" />
    {rows.length > 0 && <ul aria-label="核对食材" className="inventory-list">{rows}</ul>}
    <div className="editor-actions">
      <Button variant="ghost" onClick={close}>取消</Button>
      <Button variant="secondary" disabled={!ready || next === stock} onClick={() => save(next)}>确认加入冰箱</Button>
    </div>
  </>
}

export function StockEditor({ item, stock, options, close, save }: StockProps & { item: Ingredient | null }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [batch, setBatch] = useState(false)
  const [category, setCategory] = useState('本组')
  const [input, setInput] = useState(item?.name ?? '')
  const [value, setValue] = useState(String(item?.amount ?? ''))
  const [customUnit, setUnit] = useState(item?.unit)
  const [state, setState] = useState(item?.state ?? '')
  const name = ingredientName(input)
  const match = findMatch(stock, name, state)
  const existing = item ?? match
  const unit = customUnit ?? existing?.unit ?? options.get(name) ?? defaultUnit(name)
  const amount = value === '' ? null : Number(value)
  const next: Ingredient = { name, unit, amount, state: state || undefined }
  const total = existing && !item ? combinedAmount(existing, next) : null
  const conflict = !!item && !!match && match !== item
  const wrongAmount = amount !== null && (!Number.isFinite(amount) || amount < 0 || (!item && amount === 0))
  const invalid = !name || existing?.staple || wrongAmount || conflict
  const group = categories.find(group => group.label === category)
  const suggestions = name ? catalog.filter(label => label.includes(input.trim()) && label !== input.trim())
    : group?.names ?? [...options.keys()].filter(label => !stock.some(row => row.name === label))
  const nameField = useRef<HTMLInputElement>(null)
  const amountField = useRef<HTMLInputElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    nameField.current?.focus()
  }, [])

  function finish(items: Ingredient[]) {
    dialog.current?.close()
    save(items)
  }
  function search(text: string) {
    setInput(text)
    setUnit(undefined)
  }
  const dismiss = () => dialog.current?.close()
  return <dialog ref={dialog} onClose={close} className="editor stock-editor" aria-labelledby="edit-title">
    <div className="between">
      <h2 id="edit-title">{item ? item.name + ' · 库存用量' : batch ? '批量录入' : '添加食材'}</h2>
      {!item && <button type="button" className="link" onClick={() => setBatch(!batch)}>
        {batch ? '单项录入' : '批量录入'}
      </button>}
    </div>
    {batch ? <BatchEntry stock={stock} options={options} close={dismiss} save={finish} /> :
      <form onSubmit={event => {
        event.preventDefault()
        if (!invalid) finish(put(stock, existing, next))
      }}>
        {!item && <>
          <label htmlFor="ingredient-name" className="block mt-4 mb-2">食材名称</label>
          <input id="ingredient-name" ref={nameField}
            required maxLength={30} placeholder="搜索或输入食材" value={input} onChange={event => search(event.target.value)} />
          <div className="category-tabs" aria-label="食材分类">
            {['本组', ...categories.map(group => group.label)].map(label =>
              <button type="button" key={label} aria-pressed={!name && label === category}
                onClick={() => { setCategory(label); search('') }}>{label}</button>)}
          </div>
          <div className="food-choices">
            {suggestions.map(label => <Button key={label} variant="outline" size="sm" onClick={() => { search(label); amountField.current?.focus() }}>{label}</Button>)}
          </div>
          <div role="status" className="muted mt-2">
            {input.trim() !== name && <strong className="text-pine">{input.trim()}已识别为{name}。 </strong>}
            {existing?.staple ? name + '已设为常备，可在“食材与调料”中调整。'
              : existing ? '已有' + name + ' ' + quantity(existing) + '。不同状态分开保存。'
              : name && !options.has(name) && !suggestions.length ? <>
                本组预置菜谱暂未用到这种食材，可以先存入冰箱。
                <button type="button" className="link" onClick={dismiss}>返回示例</button>
              </> : '可以只填名称，数量留空时需核对用量。'}
          </div>
        </>}
        <div className="stock-fields">
          <label>数量<input ref={amountField} type="number" name="amount" aria-label="库存数量" min="0" step="any" inputMode="decimal"
            value={value} onChange={event => setValue(event.target.value)} placeholder="数量未知" /></label>
          <label>单位<select aria-label="库存单位" name="unit" value={unit} onChange={event => setUnit(event.target.value)}>
            {units.map(unit => <option key={unit}>{unit}</option>)}
          </select></label>
          <label>状态<select aria-label="食材状态" value={state} onChange={event => setState(event.target.value)}>
            <option value="">未指定</option>{states.map(label => <option key={label}>{label}</option>)}
          </select></label>
        </div>
        {wrongAmount && <p role="alert" className="text-chili">请填写正数，或留空表示数量未知。</p>}
        {conflict && <p role="alert" className="text-chili">已有相同状态的{name}，请直接修改那一项。</p>}
        {item && <p className="muted">填 0 表示用完了，留空表示数量待确认。</p>}
        <div className="editor-actions">
          {item && <Button variant="ghost" className="mr-auto text-chili" onClick={() => finish(stock.filter(row => row !== item))}><Icon name="minus" size={14} />移除</Button>}
          <Button variant="ghost" onClick={dismiss}>取消</Button>
          {existing && total !== null && !invalid && <Button variant="outline"
            onClick={() => finish(put(stock, existing, { ...existing, amount: total }))}>
            累加至 {total}{existing.unit}
          </Button>}
          <Button type="submit" disabled={invalid} variant="secondary">{item ? '保存用量' : existing ? '替换用量' : '加入冰箱'}</Button>
        </div>
      </form>}
  </dialog>
}
