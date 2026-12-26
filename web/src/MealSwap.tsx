import { useLayoutEffect, useRef, useState } from 'react'
import { suggestMeal } from './generation'
import { Icon } from './Icon'
import { calculate, type Gap } from './meal'
import { prepare, quantity, type Dish, type Plan, type Recipe } from './plan'
import { hasMain } from './inventory'
import { Button } from './ui/button'

function gapLabel(gap: Gap) {
  if (gap.status === 'buy') return `还缺 ${gap.name} ${quantity(gap)}`
  const stock = gap.stock.length ? `，库存 ${gap.stock.map(quantity).join('、')}` : ''
  return `${gap.name} 用量待确认，需 ${gap.needs.map(quantity).join(' + ')}${stock}`
}

function GapList({ gaps }: { gaps: Gap[] }) {
  if (!gaps.length) return <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-pine">
    <Icon name="check" size={16} />食材齐全
  </p>
  return <ul className="mt-2 space-y-1.5 text-sm">
    {gaps.map((gap, index) => <li key={gap.name + ':' + index}
      className={'flex items-start gap-2 ' + (gap.status === 'buy' ? 'text-[#a04021]' : 'text-[#8c4c0d]')}>
      <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-current" />
      <span className="min-w-0 break-words">{gapLabel(gap)}</span>
    </li>)}
  </ul>
}

export function MealSwap({ dishes, gaps, plan, apply, undo }: {
  dishes: Dish[]
  gaps: Gap[]
  plan: Plan
  apply: (changes: Recipe[]) => void
  undo?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const active = useRef<AbortController | null>(null)
  const [restrictions, setRestrictions] = useState('')
  const [pending, setPending] = useState(false)
  const [suggestions, setSuggestions] = useState<Recipe[]>()
  const [error, setError] = useState('')
  const context = JSON.stringify([plan.stock, dishes, plan.cuisine, plan.level, plan.flavor, plan.limit])

  useLayoutEffect(() => {
    if (dialog.current?.open) {
      setPending(false)
      setSuggestions(undefined)
      setError('本餐或库存已变化，请重新评估。')
    }
    return () => { active.current?.abort() }
  }, [context])

  function close() {
    active.current?.abort()
    active.current = null
    dialog.current?.close()
    setPending(false)
    setSuggestions(undefined)
    setError('')
  }

  async function submit() {
    if (active.current && !active.current.signal.aborted) return
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    setError('')
    const result = await suggestMeal(dishes, plan, restrictions, controller.signal)
    if (controller.signal.aborted) return
    active.current = null
    setPending(false)
    if (typeof result === 'string') setError(result)
    else setSuggestions(result)
  }

  const changed = dishes.map(dish => {
    const suggestion = suggestions?.find(item => item.id === dish.id)
    return suggestion ? prepare(suggestion, true) : dish
  })
  const after = suggestions ? calculate(changed.flatMap(dish => dish.needs), plan.stock) : []
  if (dishes.length < 2 && !undo) return null
  return <div className="mt-4 flex flex-wrap items-center gap-2">
    {dishes.length >= 2 && <Button variant="secondary" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <Icon name="spark" size={17} />整餐智能替换
    </Button>}
    {undo && <Button variant="ghost" size="sm" onClick={undo}><Icon name="reset" size={15} />撤销整餐替换</Button>}
    <dialog ref={dialog} aria-labelledby="meal-swap-title" onCancel={close}
      className="w-[min(94vw,37rem)] overflow-hidden rounded-[1.375rem] border border-line bg-[#fffefa] text-inherit shadow-xl">
      <div className="flex max-h-[90svh] flex-col">
        <div className="between border-b border-line px-5 py-3">
          <h2 id="meal-swap-title">{suggestions ? '整餐替换预览' : '整餐智能替换'}</h2>
          <Button variant="ghost" size="icon" aria-label="关闭整餐智能替换" onClick={close}><Icon name="close" /></Button>
        </div>
        <div key={suggestions ? 'preview' : 'setup'} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-5 text-sm [overflow-wrap:anywhere]">
          {suggestions ? <>
            <section className="grid gap-2 sm:grid-cols-2" aria-label="整餐采购缺口">
              <div className="rounded-2xl border border-line bg-white p-3"><strong>替换前</strong><GapList gaps={gaps} /></div>
              <div className="rounded-2xl border border-[#cfe0cb] bg-[#f5f9f1] p-3"><strong>替换后</strong><GapList gaps={after} /></div>
            </section>
            {suggestions.map(change => {
              const alt = change.alternative!
              const from = change.needs.find(item => item.name === alt.from)!
              return <article key={change.id} className="space-y-3 rounded-2xl border border-line bg-white p-4">
                <h3>{change.name} → {alt.name}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tag missing">{from.name} {quantity(from)}</span><Icon name="arrow" size={16} />
                  <span className="tag">{alt.to.name} {quantity(alt.to)}</span>
                  <span className="muted">{change.servings} 人份 · {alt.time} 分钟</span>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 leading-6">
                  <dt className="text-pine">替换理由</dt><dd>{alt.reason}</dd>
                  <dt className="text-pine">风味变化</dt><dd>{alt.flavor}</dd>
                  <dt className="text-pine">步骤调整</dt><dd>{alt.adjust}</dd>
                </dl>
                <details><summary className="cursor-pointer font-semibold text-pine">查看完整步骤</summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-5">{alt.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
                </details>
              </article>
            })}
          </> : pending ? <p role="status" className="py-6 text-center text-pine">正在为 {dishes.length} 道菜分配食材…</p> : <>
            <ul className="space-y-2">{dishes.map(dish => <li key={dish.id} className="between rounded-xl border border-line bg-white px-3 py-2">
              <strong>{dish.name}</strong><span className="muted shrink-0">{dish.servings} 人份</span>
            </li>)}</ul>
            <label className="block">饮食限制（选填）
              <textarea maxLength={120} rows={2} value={restrictions} onChange={event => setRestrictions(event.target.value)}
                placeholder="例如少油、不吃辣" className="mt-2 w-full rounded-xl border border-line bg-white p-3" />
            </label>
            <p className="rounded-xl bg-[#fff3df] p-3 leading-6 text-[#8c4c0d]">确认后将发送本餐配方、库存和饮食要求，付费调用 DeepSeek 1 次。可预览采购变化后再决定是否采纳。</p>
            {!hasMain(plan.stock) && <p>请先在冰箱添加主料。</p>}
            {error && <p role="alert" className="text-chili">{error}</p>}
          </>}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
          <Button variant="ghost" onClick={close}>{pending ? '取消请求' : '取消'}</Button>
          {suggestions ? <Button onClick={() => { close(); apply(suggestions) }}>采纳整餐替换</Button>
            : !pending && <Button disabled={!hasMain(plan.stock)} onClick={submit}><Icon name="spark" size={16} />确认并调用 1 次</Button>}
        </div>
      </div>
    </dialog>
  </div>
}
