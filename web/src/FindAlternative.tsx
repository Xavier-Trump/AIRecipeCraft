import { useLayoutEffect, useRef, useState } from 'react'
import { findAlternative } from './generation'
import { Icon } from './Icon'
import { condiments, hasMain } from './inventory'
import { calculate } from './meal'
import { quantity, type Plan, type Recipe } from './plan'
import { Button } from './ui/button'

export function FindAlternative({ recipe, plan, accept }: {
  recipe: Recipe
  plan: Plan
  accept: (alt: NonNullable<Recipe['alternative']>) => void
}) {
  const gaps = calculate(recipe.needs, plan.stock)
  const choices = recipe.needs.filter(item => !condiments.includes(item.name) && item.name !== '清水')
  const first = choices.find(item => gaps.some(gap => gap.name === item.name)) ?? choices[0]
  const [chosen, setChosen] = useState(first?.name)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const active = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => { active.current?.abort() }, [])
  if (!first) return null

  function close() {
    active.current?.abort()
    active.current = null
    setPending(false)
    setError('')
    dialog.current?.close()
  }

  async function submit() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    setError('')
    const result = await findAlternative(recipe, plan, chosen, controller.signal)
    if (controller.signal.aborted) return
    active.current = null
    setPending(false)
    if (typeof result === 'string') return setError(result)
    dialog.current?.close()
    accept(result)
  }

  return <>
    <Button size="sm" variant="outline" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <Icon name="swap" size={15} />另找替代
    </Button>
    <dialog ref={dialog} className="editor" aria-labelledby="alternative-title" onCancel={close}>
      <h2 id="alternative-title">另找替代</h2>
      <label className="block my-4">想替换「{recipe.name}」中的哪种食材？
        <select className="mt-2 w-full" value={chosen} disabled={pending}
          onChange={event => { setChosen(event.target.value); setError('') }}>
          {choices.map(item => {
            const gap = gaps.find(gap => gap.name === item.name)
            const status = !gap ? '已有' : gap.status === 'buy' ? '还缺' : '待确认'
            return <option key={item.name} value={item.name}>{item.name} {quantity(item)} · {status}</option>
          })}
        </select>
      </label>
      <p className="rounded-xl bg-[#fff3df] p-3 text-sm text-[#8c4c0d]" role="status">
        {pending ? '正在生成替代方案…' : '将发送当前配方和库存，调用 DeepSeek 1 次。你可以先看建议再决定是否采纳。'}
      </p>
      {!hasMain(plan.stock) && <p className="mt-3">请先在冰箱中添加主料。</p>}
      {error && <p className="mt-3 text-chili" role="alert">{error}</p>}
      <div className="editor-actions">
        <Button variant="ghost" onClick={close}>{pending ? '取消请求' : '取消'}</Button>
        <Button disabled={pending || !hasMain(plan.stock)} onClick={submit}>
          <Icon name="spark" size={16} />{pending ? '生成中…' : '确认调用'}
        </Button>
      </div>
    </dialog>
  </>
}
