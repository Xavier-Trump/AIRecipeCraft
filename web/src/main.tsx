import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { Icon } from './Icon'
import { Pantry, RecipeCard, Recommendations, Tag } from './Kitchen'
import { Detail } from './Detail'
import { MealPage, MealSummary } from './MealPage'
import { reconcile, type Impact } from './shopping'
import { assess, freshPlan, loadPreview, mealDetails, menus, quantity, storageKey, toggle, type Plan } from './plan'
import { Button } from './ui/button'
import { nextSession, type Batch, type Session } from './generation'
import { defaultFilters } from './filters'

const original = 'https://github.com/Xavier-Trump/AIRecipeCraft/tree/16615cd2c90ad542d3a78a336fe20fcf448e2b22'
const tabs = [
  ['home', '冰箱', '我的厨房'], ['ideas', '推荐', ''], ['meal', '本餐', '本餐清单'], ['heart', '收藏', '我的收藏'],
] as const

function Header({ page, count }: { page: string; count: number }) {
  const about = useRef<HTMLDialogElement>(null)
  return <header className="site-header">
    <a href="#home" className="brand"><i />AIRecipeCraft</a>
    <nav aria-label="主要导航">
      {tabs.map(([id, label, desktop]) => <a key={id} href={'#' + id}
        aria-current={page === id ? 'page' : undefined}>
        <Icon name={id} size={20} /><span>{label}</span><b>{desktop}</b>
        {id === 'meal' && count > 0 && <em>{count}</em>}
      </a>)}
    </nav>
    <div className="badges">
      <button type="button" aria-haspopup="dialog" onClick={() => about.current?.showModal()}>
        {import.meta.env.DEV ? '本地体验 · 固定菜谱' : '静态预览 · 预置菜谱'} <Icon name="info" size={14} />
      </button>
      <a href={original} target="_blank" rel="noreferrer" aria-label="查看 2026 年 3 月原版">原版 <Icon name="link" size={13} /></a>
    </div>
    <dialog className="editor" ref={about} aria-labelledby="about-title">
      <h2 id="about-title">AIRecipeCraft V2 {import.meta.env.DEV ? '本地体验' : '静态预览'}</h2>
      <p className="mt-3">两组菜单共 6 道预置菜谱。你可以调整冰箱库存、试用食材替代，再导出整餐购物清单。</p>
      {import.meta.env.DEV && <p className="mt-3">本地生成从 9 道演示菜中匹配，换一批可能得到相同结果。生成菜单、选菜和评价仅在本页有效，刷新后回到示例。</p>}
      <p className="muted my-4">营养数据仅供演示。预览记录保存在当前浏览器，所有计算在本机完成。</p>
      <div className="between flex-wrap">
        <a className="link" href={original} target="_blank" rel="noreferrer">查看 2026 年 3 月原版 ↗</a>
        <Button variant="secondary" onClick={() => about.current?.close()}>知道了</Button>
      </div>
    </dialog>
  </header>
}

function usePage() {
  const [page, setPage] = useState(location.hash.slice(1) || 'home')
  useEffect(() => {
    history.scrollRestoration = 'manual'
    const sync = () => setPage(location.hash.slice(1) || 'home')
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])
  useLayoutEffect(() => {
    window.scrollTo(0, history.state?.scroll ?? 0)
  }, [page])
  function navigate(next: string) {
    if (page === next) return window.scrollTo(0, 0)
    history.replaceState({ ...history.state, scroll: window.scrollY }, '')
    history.pushState({ from: page }, '', '#' + next)
    setPage(next)
  }
  function follow(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]')
    if (!link) return
    event.preventDefault()
    navigate(link.hash.slice(1))
  }
  function back() {
    if (history.state?.from) return history.back()
    history.replaceState(null, '', '#ideas')
    setPage('ideas')
  }
  return { page, follow, back }
}

type Confirmation = {
  title: string
  message: ReactNode
  action: string
  accept: () => void
}

function ConfirmationDialog({ prompt, dismiss }: { prompt: Confirmation; dismiss: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    ref.current?.showModal()
    cancel.current?.focus()
  }, [])
  const close = () => ref.current?.close()
  return <dialog ref={ref} className="editor" aria-labelledby="confirm-title" aria-describedby="confirm-description" onClose={dismiss}>
    <div className="flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fff0e7] text-chili">
        <Icon name="reset" size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h2 id="confirm-title" className="leading-snug">{prompt.title}</h2>
          <Button variant="ghost" size="icon" className="-mr-2 -mt-2 size-9" aria-label="关闭确认窗口" onClick={close}>
            <Icon name="close" />
          </Button>
        </div>
        <div id="confirm-description" className="mt-2 text-sm leading-6 text-[#4d5c51]">{prompt.message}</div>
      </div>
    </div>
    <div className="flex justify-end gap-3 mt-6">
      <Button ref={cancel} variant="ghost" onClick={close}>取消</Button>
      <Button onClick={() => { close(); prompt.accept() }}>{prompt.action}</Button>
    </div>
  </dialog>
}

function Changes({ impacts }: { impacts: Impact[] }) {
  return <>
    <ul className="mb-3 text-[#994125]">
      {impacts.map(({ before, after }) => <li key={before.name}>
        {before.name}{!after ? '将移出清单' : after.status === 'confirm' ? '需重新确认用量' : '的缺口将变为 ' + quantity(after)}
      </li>)}
    </ul>
    这些食材的采购调整、备注和勾选将被清除。取消可保留当前菜单和清单。
  </>
}

function App() {
  const { page, follow, back } = usePage()
  const [preview, setPreview] = useState(loadPreview)
  const [saveFailed, setSaveFailed] = useState(false)
  const [prompt, setPrompt] = useState<Confirmation>()
  useEffect(() => setPrompt(undefined), [page])
  const [sessions, setSessions] = useState<Record<string, Session>>({})
  const [resetVersion, setResetVersion] = useState(0)
  const groups = [...menus, ...Object.values(sessions).map(session => session.menu)]
  const menu = groups.find(group => group.recipes.some(recipe => recipe.id === page))
    ?? groups.find(group => group.id === preview.active)!
  const session = sessions[menu.id]
  const planFor = (group: string) => sessions[group]?.plan ?? preview.plans[group]
  const plan = planFor(menu.id)
  const recipe = menu.recipes.find(recipe => recipe.id === page)
  const { candidates, dishes, gaps } = mealDetails(menu, plan)
  useEffect(() => {
    if (preview.active !== menu.id) setPreview(current => ({ ...current, active: menu.id }))
  }, [menu.id, preview.active])
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...preview, active: preview.active.replace(/^local-/, '') }))
      setSaveFailed(false)
    } catch {
      setSaveFailed(true)
    }
  }, [preview])
  function update(change: Partial<Plan>, group = menu.id) {
    const next = { ...planFor(group), ...change }
    const apply = () => {
      if (sessions[group]) {
        setSessions(current => ({ ...current, [group]: { ...current[group], plan: next } }))
      } else {
        setPreview(current => ({ ...current, plans: { ...current.plans, [group]: next } }))
      }
    }
    if (change.stock || change.selected || change.swapped) {
      const result = reconcile(plan.shopping, gaps, mealDetails(menu, next).gaps)
      next.shopping = result.shopping
      if (!next.selected.length) next.shopping.cleared = false
      if (result.impacts.length) {
        setPrompt({ title: '重新计算购物清单？', action: '确认更新',
          message: <Changes impacts={result.impacts} />, accept: apply })
        return
      }
    }
    apply()
  }
  const sample = menus.find(item => item.id === menu.id.replace(/^local-/, ''))!
  const localId = 'local-' + sample.id
  function switchMenu(active: string) {
    setPreview(current => ({ ...current, active }))
  }
  function showBatch(batch: Batch) {
    const previous = sessions[localId]
    const next = nextSession(sample, previous, plan, batch)
    const apply = () => {
      setSessions(current => ({ ...current, [localId]: next }))
      switchMenu(localId)
    }
    if (previous) {
      const before = mealDetails(previous.menu, previous.plan)
      const after = mealDetails(next.menu, next.plan)
      const result = reconcile(previous.plan.shopping, before.gaps, after.gaps)
      next.plan.shopping = result.shopping
      if (result.impacts.length) {
        setPrompt({ title: '重新计算购物清单？', action: '确认更新',
          message: <Changes impacts={result.impacts} />, accept: apply })
        return
      }
    }
    apply()
  }
  function openResetDialog() {
    setPrompt({
      title: '重置两组示例？', action: '确认重置',
      message: '两组示例将恢复初始库存和筛选条件，并清除本机预览中的选菜、替代、购物清单、常用组合、收藏和评价。重置后无法撤销。',
      accept: () => {
        setSessions({})
        setResetVersion(value => value + 1)
        setPreview({
          version: 2, combinations: [], active: menus[0].id, plans: Object.fromEntries(menus.map(item => [item.id, freshPlan(item)])),
        })
      },
    })
  }
  function clearShopping() {
    setPrompt({
      title: '清空购物清单？', action: '确认清空',
      message: '本餐的购买量、备注和勾选会被清除。已选菜品会保留，之后可按库存重新生成清单。',
      accept: () => update({ shopping: { cleared: true, edits: {} } }),
    })
  }
  function favorite(id: string, group = menu.id) {
    update({ favorites: toggle(planFor(group).favorites, id) }, group)
  }
  const pick = (id: string) => update({ selected: toggle(plan.selected, id) })
  const favorites = groups.flatMap(group => group.recipes
    .filter(item => planFor(group.id).favorites.includes(item.id))
    .map(item => ({ group, item })))

  return <div className="shell" onClick={follow}>
    <Header page={page} count={dishes.length} />
    {saveFailed && <p role="alert">浏览器无法保存，本次操作仅在当前页面有效。</p>}
    {recipe ? <Detail recipe={recipe} selected={dishes} plan={plan} update={update} back={back} />
      : page === 'meal' ? <MealPage dishes={dishes} gaps={gaps} remove={pick}
        shopping={plan.shopping} save={shopping => update({ shopping })} clear={clearShopping} />
      : page === 'heart' ? <main className="saved">
        <h1>我的收藏</h1>
        {favorites.length ? <div className="recipes">{favorites.map(({ group, item }) => {
          const stored = planFor(group.id)
          return <RecipeCard key={item.id} plan={stored} dish={assess(item, stored)}
            favorite={() => favorite(item.id, group.id)} />
        })}</div> : <div className="empty panel"><h2>还没有收藏的菜谱</h2><a className="link" href="#ideas">去看看推荐 →</a></div>}
      </main> : <main className={page === 'ideas' ? 'kitchen show-ideas' : 'kitchen'}>
        <Pantry menu={menu} plan={plan} candidates={candidates} update={update}
          combinations={preview.combinations}
          saveCombinations={combinations => setPreview(current => ({ ...current, combinations }))}
          switchMenu={switchMenu} reset={openResetDialog} />
        <div className="results">
          <Recommendations key={menu.id + page + resetVersion} menu={menu} plan={plan}
            candidates={session ? candidates.slice(0, session.batch.recipes.length) : candidates}
            generation={import.meta.env.DEV ? {
              plan, batch: session?.batch, previous: sessions[localId]?.batch, apply: showBatch,
              resume: !session && sessions[localId] ? () => switchMenu(localId) : undefined,
            } : undefined}
            update={update} favorite={favorite} pick={pick} />
          <MealSummary dishes={dishes} gaps={gaps} remove={pick} menu={menu}
            onExample={selected => update({ selected, ...defaultFilters })} />
          {dishes.length > 0 && <div className="mobile-summary">
            <div aria-live="polite"><strong>本餐已选 {dishes.length} 道</strong><br /><Tag gaps={gaps} /></div>
            <a href="#meal" className="cta"><Icon name="meal" />查看本餐</a>
          </div>}
        </div>
      </main>}
    {prompt && <ConfirmationDialog prompt={prompt} dismiss={() => setPrompt(undefined)} />}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
