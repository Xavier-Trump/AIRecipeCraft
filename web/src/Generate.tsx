import { useLayoutEffect, useRef, useState } from 'react'
import { batchKey, generate, type Batch, type GenerationSource } from './generation'
import { hasMain } from './inventory'
import { Icon } from './Icon'
import type { Plan } from './plan'
import { Button } from './ui/button'

export type GenerationProps = {
  plan: Plan
  batch?: Batch
  previous: (source: GenerationSource, key: string) => Batch | undefined
  apply: (batch: Batch) => void
  resume: Partial<Record<GenerationSource, () => void>>
}

export function Generate({ plan, batch, previous, apply, resume }: GenerationProps) {
  const [count, setCount] = useState(String(batch?.recipes[0].servings ?? 2))
  const [source, setSource] = useState<GenerationSource>(batch?.source ?? 'fixture')
  const [status, setStatus] = useState<'idle' | 'pending' | 'cancelled' | 'failed'>('idle')
  const [error, setError] = useState('')
  const pending = status === 'pending'
  // A selection or shopping edit made while waiting must survive the response.
  const latestApply = useRef(apply)
  useLayoutEffect(() => { latestApply.current = apply }, [apply])
  const active = useRef<AbortController | null>(null)
  const servings = Number(count)
  const valid = Number.isSafeInteger(servings) && servings > 0
  const key = batchKey(plan, servings, source)
  const same = batch?.key === key
  const partial = !!batch && same && batch.recipes.length < 3

  // Editing inputs, switching groups or leaving the page invalidates the snapshot.
  useLayoutEffect(() => {
    setStatus('idle')
    setError('')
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
    const reusable = previous(source, key)
    if (!force && reusable?.key === key && reusable.recipes.length >= 3) {
      apply({ ...reusable, source, reused: true })
      return
    }
    const controller = new AbortController()
    active.current = controller
    setStatus('pending')
    const result = await generate(plan, servings, controller.signal, source)
    if (active.current !== controller) return
    active.current = null
    if (typeof result === 'string') {
      setStatus('failed')
      setError(result)
      return
    }
    setStatus('idle')
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    latestApply.current({ key, source, recipes: result, time, reused: false })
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
      <label className="generation-source">
        <select aria-label="生成方式" value={source} onChange={event => setSource(event.target.value as GenerationSource)}>
          <option value="deepseek">DeepSeek</option>
          <option value="fixture">本地演示</option>
        </select>
        <Icon name="chevron" size={14} />
      </label>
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
    <p className="generation-note">
      <Icon name="info" size={14} />
      {source === 'deepseek' ? '新生成会发送食材和筛选条件，调用 1 次，复用免费。' : '使用预置菜谱，免费体验。'}
    </p>
    <div role="status" className={pending ? 'generation-status generation-pending' : 'generation-status'}>
      {pending ? (source === 'deepseek' ? 'DeepSeek 正在生成菜谱，本次消耗 1 次请求…' : '正在匹配本地演示菜谱…') : message()}
      {!pending && resume[source] && <button className="link" onClick={resume[source]}>查看上批菜谱</button>}
    </div>
  </div>
}
