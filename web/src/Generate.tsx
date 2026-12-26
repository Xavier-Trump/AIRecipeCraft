import { useLayoutEffect, useRef, useState } from 'react'
import { batchKey, generate, type Batch } from './generation'
import { hasMain } from './inventory'
import { Icon } from './Icon'
import type { Plan } from './plan'
import { Button } from './ui/button'

export type GenerationProps = {
  plan: Plan
  batch?: Batch
  previous?: Batch
  apply: (batch: Batch) => void
  resume?: () => void
}

export function Generate({ plan, batch, previous, apply, resume }: GenerationProps) {
  const [count, setCount] = useState(String(batch?.recipes[0].servings ?? 2))
  const [status, setStatus] = useState<'idle' | 'pending' | 'cancelled' | 'failed'>('idle')
  const [error, setError] = useState('')
  const pending = status === 'pending'
  // A selection or shopping edit made while waiting must survive the response.
  const latestApply = useRef(apply)
  useLayoutEffect(() => { latestApply.current = apply }, [apply])
  const active = useRef<AbortController | null>(null)
  const servings = Number(count)
  const valid = Number.isSafeInteger(servings) && servings > 0
  const key = batchKey(plan, servings)
  const same = batch?.key === key
  const partial = batch && batch.recipes.length < 3

  // Editing inputs, switching groups or leaving the page invalidates the snapshot.
  useLayoutEffect(() => {
    setStatus('idle')
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [key])

  function cancel() {
    active.current?.abort()
    active.current = null
    setStatus('cancelled')
  }

  async function submit(force: boolean) {
    if (active.current || !valid || !hasMain(plan.stock)) return
    setStatus('idle')
    const reusable = batch ?? previous
    if (!force && reusable?.key === key && reusable.recipes.length >= 3) {
      apply({ ...reusable, reused: true })
      return
    }
    const controller = new AbortController()
    active.current = controller
    setStatus('pending')
    const timer = window.setTimeout(() => controller.abort(), 18000)
    const result = await generate(plan, servings, controller.signal)
    window.clearTimeout(timer)
    if (active.current !== controller) return
    active.current = null
    if (typeof result === 'string' || controller.signal.aborted) {
      setStatus('failed')
      setError(typeof result === 'string' && !controller.signal.aborted ? result : '生成超时，请稍后重试。')
      return
    }
    setStatus('idle')
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    latestApply.current({ key, recipes: result, time, reused: false })
  }

  function message() {
    if (!valid) return '请输入正整数人数'
    if (!hasMain(plan.stock)) return '请先添加主料'
    if (status === 'failed') return error
    if (status === 'cancelled') return '已取消生成'
    if (batch && !same) return '条件已更改，可重新生成'
    if (partial) return '仅找到 ' + batch.recipes.length + ' 道，试试放宽条件。'
  }

  const retry = status === 'failed' || (same && partial)
  return <div className="generation">
    <div className="generation-actions">
      <label className="servings">
        <input type="number" aria-label="用餐人数" min="1" step="1" inputMode="numeric"
          value={count} onChange={event => setCount(event.target.value)} aria-invalid={!valid} />人
      </label>
      {pending ? <Button variant="outline" onClick={event => { if (event.detail < 2) cancel() }}>取消生成</Button>
        : same && !partial && <Button variant="outline" onClick={event => {
          if (event.detail < 2) submit(true)
        }}><Icon name="reset" size={16} />换一批</Button>}
      <Button disabled={pending || !valid || !hasMain(plan.stock)} onClick={event => {
        if (event.detail < 2) submit(!!retry)
      }}><Icon name="spark" size={17} />{pending ? '生成中…' : retry ? '重新生成' : '生成菜谱'}</Button>
    </div>
    <div role="status" className="generation-status">
      {!pending && message()}
      {!pending && resume && <button className="link" onClick={resume}>查看上批菜谱</button>}
    </div>
  </div>
}
