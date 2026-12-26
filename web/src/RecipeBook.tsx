import { useEffect, useRef, useState } from 'react'
import { RecipeCard } from './Kitchen'
import { Button } from './ui/button'
import { Icon } from './Icon'
import { download } from './download'
import { assess, forVariant, type Menu, type Plan } from './plan'
import { legacyKeys, readLegacy } from './legacy'
import { backup, historyLabel, mergeLegacy, readBackup, type Workspace } from './workspace'

export const bookPages = ['heart', 'cooked', 'history', 'data']
const labels = ['我的收藏', '做过的菜', '生成历史', '数据管理']

type Props = {
  page: string
  work: Workspace
  groups: Menu[]
  planFor: (group: string) => Plan
  favorite: (variant: string, group: string) => void
  clear: (source: string) => void
  restore: (next: Workspace, description: string) => void
}

function DataManager({ work, restore }: Pick<Props, 'work' | 'restore'>) {
  const file = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const reading = useRef(0)
  useEffect(() => () => { reading.current++ }, [])
  const { personal } = work
  function inspect(value: unknown) {
    setError('')
    if (value && typeof value === 'object' && 'format' in value) {
      const next = readBackup(value)
      const { preview, sessions, personal } = next
      const plans = [...Object.values(preview.plans), ...Object.values(sessions).map(row => row.plan), personal.plan]
      const count = (key: 'favorites' | 'selected' | 'cooked') => plans.reduce((n, plan) => n + plan[key].length, 0)
      restore(next, 'V2 备份包含 ' + next.history.length + ' 批历史、' + count('favorites') + ' 份收藏、'
        + count('cooked') + ' 份做过的菜、' + count('selected') + ' 道已选菜和 '
        + (preview.combinations.length + personal.combinations.length + next.aiCombinations.length) + ' 个组合。恢复会替换当前 V2 数据，建议先下载本地备份。')
      return
    }
    const parsed = readLegacy(value)
    if (!parsed.entries.length && !parsed.combinations.length && !parsed.pending.length) {
      setError(parsed.skipped ? '旧版数据损坏，无法导入。' : '未找到旧版数据，请检查原浏览器和页面地址。')
      return
    }
    const next = mergeLegacy(work, parsed)
    const entries = next.personal.entries.length - personal.entries.length
    const combinations = next.personal.combinations.length - personal.combinations.length
    const pending = next.personal.pending.length - personal.pending.length
    if (!entries && !combinations && !pending) {
      setError('没有可新增的记录，已跳过重复项。')
      return
    }
    restore(next, '将新增 ' + entries + ' 道旧版菜谱、' + combinations + ' 个组合和 ' + pending
      + ' 条待核对记录。跳过 ' + parsed.skipped + ' 条损坏记录。原始数据保留在旧版，已有同名组合和菜谱优先保留。')
  }
  async function readFile(item?: File) {
    if (!item) return
    const request = ++reading.current
    try {
      const content = await item.text()
      if (request === reading.current) inspect(JSON.parse(content))
    } catch {
      if (request === reading.current) setError('文件损坏或版本不兼容，请选择完整的 AIRecipeCraft JSON 备份。')
    }
  }
  function readBrowser() {
    reading.current++
    try {
      inspect(Object.fromEntries(legacyKeys.map(key => [key, localStorage.getItem(key)])))
    } catch {
      setError('无法读取浏览器中的旧版数据，请尝试导入文件。')
    }
  }
  return <section className="panel library-data">
    <h2>本地备份与恢复</h2>
    <p className="muted">食谱、评价、常用组合和本餐草稿保存在当前浏览器。清除网站数据前请先下载备份。</p>
    <div className="flex flex-wrap gap-3 my-4">
      <Button variant="secondary" onClick={() => download('AIRecipeCraft-V2.json', backup(work), 'application/json')}>
        <Icon name="download" />下载备份</Button>
      <Button variant="outline" onClick={() => file.current?.click()}>导入备份文件</Button>
      <input hidden ref={file} type="file" accept=".json,application/json" onChange={event => {
        readFile(event.target.files?.[0])
        event.target.value = ''
      }} />
    </div>
    <h2>从旧版迁入</h2>
    <p className="muted">同一浏览器和站点可直接读取。若原来双击 HTML 使用，请在原浏览器、原文件位置打开带导出按钮的旧版页面，导出后在上方导入文件。</p>
    <Button variant="outline" onClick={readBrowser}>读取本机旧版数据</Button>
    {error && <p role="alert" className="text-chili text-sm">{error}</p>}
    <p role="status" className="muted">已导入 {personal.entries.length} 道旧版菜谱和 {personal.combinations.length} 个组合。
      {(personal.entries.length > 0 || personal.combinations.length > 0) && '可从「我的厨房」进入旧版食谱。'}</p>
    {personal.pending.length > 0 && <details open>
      <summary>待核对 · {personal.pending.length} 条</summary>
      <ul className="mt-2 text-sm">{personal.pending.map(text => <li key={text}>{text}</li>)}</ul>
    </details>}
  </section>
}

export function RecipeBook({ page, groups, work, planFor, favorite, clear, restore }: Props) {
  function cards(group: Menu, ids: string[]) {
    const plan = planFor(group.id)
    return ids.map(variant => {
      const base = plan.meal?.recipes.find(row => row.alternative?.id === variant)
      const item = group.recipes.find(dish => dish.id === variant || dish.id === base?.id || dish.alternative?.id === variant)
      if (!item) return null
      const saved = forVariant(plan, item, variant)
      return <RecipeCard key={variant} plan={saved} dish={assess(item, saved)} href={'#book:' + variant}
        favorite={() => favorite(variant, group.id)} />
    })
  }
  const cooked = page === 'cooked'
  const list = groups.flatMap(group => cards(group, planFor(group.id)[cooked ? 'cooked' : 'favorites']))
  const [source, setSource] = useState('DeepSeek')
  const sources = ['DeepSeek', '本地演示', '旧版记录'].filter(label => work.history.some(row => historyLabel(row.group) === label))
  const active = sources.includes(source) ? source : sources[0]
  const history = work.history.filter(row => historyLabel(row.group) === active)
  return <main className="saved">
    <h1>我的食谱</h1>
    <div className="book-tabs">
      {bookPages.slice(0, import.meta.env.DEV ? 4 : 2).map((value, i) => <a key={value} href={'#' + value}
        aria-current={page === value ? 'page' : undefined}>{labels[i]}</a>)}
    </div>
    {import.meta.env.DEV && page === 'data' ? <DataManager work={work} restore={restore} />
      : import.meta.env.DEV && page === 'history' ? <>
        {sources.length > 1 && <div className="flex flex-wrap gap-2 mb-3">
          {sources.map(label => <Button key={label} size="sm" variant={active === label ? 'secondary' : 'outline'}
            aria-pressed={active === label} onClick={() => setSource(label)}>{label}</Button>)}
        </div>}
        {history.length ? <div className="between mb-3">
          <span className="muted">共 {history.length} 批 · 按生成时间查看原配方</span>
          <Button variant="ghost" size="sm" onClick={() => clear(active)}>清空历史</Button>
        </div> : <div className="empty panel"><h2>还没有生成历史</h2><a href="#ideas" className="link">去生成菜谱 →</a></div>}
        {history.map(row => <section key={row.id} className="history-group">
          <h2>{active} · {row.time || '时间未知'}</h2>
          <p className="muted mb-3 mt-1">{row.input}</p>
          <div className="recipes">{cards(groups.find(group => group.id === row.group)!, row.ids)}</div>
        </section>)}
      </> : list.length ? <div className="recipes">{list}</div> : <div className="empty panel">
        <h2>{cooked ? '还没有标记做过的菜' : '还没有收藏的菜谱'}</h2>
        <a className="link" href="#ideas">去看看推荐 →</a>
      </div>}
  </main>
}
