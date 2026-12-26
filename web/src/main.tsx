import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { Icon } from './Icon'
import { Pantry, RecipeCard, Recommendations, Tag } from './Kitchen'
import { Detail } from './Detail'
import { MealPage, MealSummary } from './MealPage'
import { calculate } from './meal'
import { assess, freshPlan, loadPreview, menus, storageKey, toggle, type Plan } from './plan'
import { Button } from './ui/button'

const original = 'https://github.com/Xavier-Trump/AIRecipeCraft/tree/16615cd2c90ad542d3a78a336fe20fcf448e2b22'
const tabs = [
  ['home', '冰箱', '我的厨房'], ['ideas', '推荐', ''], ['meal', '本餐', '本餐清单'], ['heart', '收藏', '我的收藏'],
] as const

function Header({ page, count }: { page: string; count: number }) {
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
      <span>静态预览 · 预置菜谱</span>
      <a href={original} target="_blank" rel="noreferrer" aria-label="查看 2026 年 3 月原版">原版 <Icon name="link" size={13} /></a>
    </div>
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
  return { page, follow, back: () => history.state?.from ? history.back() : navigate('ideas') }
}

function App() {
  const { page, follow, back } = usePage()
  const [preview, setPreview] = useState(loadPreview)
  const [saveFailed, setSaveFailed] = useState(false)
  const resetDialog = useRef<HTMLDialogElement>(null)
  const resetCancel = useRef<HTMLButtonElement>(null)
  const resetTrigger = useRef<HTMLButtonElement>(null)
  const menu = menus.find(group => group.recipes.some(recipe => recipe.id === page))
    ?? menus.find(group => group.id === preview.active)!
  const plan = preview.plans[menu.id]
  const recipe = menu.recipes.find(recipe => recipe.id === page)
  const candidates = menu.recipes.map(item => assess(item, plan))
  const dishes = candidates.filter(item => plan.selected.includes(item.id))
  const gaps = calculate(dishes.flatMap(dish => dish.needs), plan.stock)
  useEffect(() => {
    if (preview.active !== menu.id) setPreview(current => ({ ...current, active: menu.id }))
  }, [menu.id, preview.active])
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(preview))
      setSaveFailed(false)
    } catch {
      setSaveFailed(true)
    }
  }, [preview])
  function update(change: Partial<Plan>, group = menu.id) {
    setPreview(current => ({ ...current, plans: {
      ...current.plans, [group]: { ...current.plans[group], ...change },
    } }))
  }
  function openResetDialog(event?: MouseEvent<HTMLButtonElement>) {
    const trigger = event?.currentTarget
      ?? (document.activeElement instanceof HTMLButtonElement ? document.activeElement : null)
    if (trigger) resetTrigger.current = trigger
    const dialog = resetDialog.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    resetCancel.current?.focus()
  }
  function closeResetDialog() {
    resetDialog.current?.close()
  }
  function resetPreview() {
    setPreview({ active: menus[0].id, plans: Object.fromEntries(menus.map(item => [item.id, freshPlan(item)])) })
    closeResetDialog()
  }
  function favorite(id: string, group = menu.id) {
    update({ favorites: toggle(preview.plans[group].favorites, id) }, group)
  }
  const pick = (id: string) => update({ selected: toggle(plan.selected, id) })
  const favorites = menus.flatMap(group => group.recipes
    .filter(item => preview.plans[group.id].favorites.includes(item.id))
    .map(item => ({ group, item })))

  return <div className="shell" onClick={follow}>
    <Header page={page} count={dishes.length} />
    {saveFailed && <p role="alert">浏览器无法保存，本次操作仅在当前页面有效。</p>}
    {recipe ? <Detail recipe={recipe} selected={dishes} plan={plan} update={update} back={back} />
      : page === 'meal' ? <MealPage dishes={dishes} gaps={gaps} remove={pick} />
      : page === 'heart' ? <main className="saved">
        <h1>我的收藏</h1>
        {favorites.length ? <div className="recipes">{favorites.map(({ group, item }) => {
          const stored = preview.plans[group.id]
          return <RecipeCard key={item.id} plan={stored} dish={assess(item, stored)}
            favorite={() => favorite(item.id, group.id)} />
        })}</div> : <div className="empty panel"><h2>还没有收藏的菜谱</h2><a className="link" href="#ideas">去看看推荐 →</a></div>}
      </main> : <main className={page === 'ideas' ? 'kitchen show-ideas' : 'kitchen'}>
        <Pantry menu={menu} plan={plan} candidates={candidates} update={update}
          switchMenu={active => setPreview({ ...preview, active })} reset={openResetDialog} />
        <div className="results">
          <Recommendations menu={menu} plan={plan} candidates={candidates} update={update} favorite={favorite} pick={pick} />
          <MealSummary dishes={dishes} gaps={gaps} remove={pick} menu={menu}
            onExample={selected => update({ selected, limit: 0 })} />
          {dishes.length > 0 && <div className="mobile-summary">
            <div aria-live="polite"><strong>本餐已选 {dishes.length} 道</strong><br /><Tag gaps={gaps} /></div>
            <a href="#meal" className="cta"><Icon name="meal" />查看本餐</a>
          </div>}
        </div>
      </main>}
    <dialog
      ref={resetDialog}
      className="editor"
      aria-labelledby="reset-title"
      aria-describedby="reset-description"
      onCancel={event => {
        event.preventDefault()
        closeResetDialog()
      }}
      onClose={() => {
        const trigger = resetTrigger.current
        if (trigger?.isConnected) requestAnimationFrame(() => trigger.focus())
      }}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fff0e7] text-chili">
          <Icon name="reset" size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 id="reset-title" className="my-0 leading-snug">重置两组示例？</h2>
            <Button variant="ghost" size="icon" className="-mr-2 -mt-2 size-9" aria-label="关闭重置确认"
              onClick={closeResetDialog}>
              <Icon name="close" size={18} />
            </Button>
          </div>
          <p id="reset-description" className="mt-2 mb-0 text-sm leading-6 text-[#4d5c51]">
            两组示例将恢复初始库存和筛选条件，并清除本机预览中的选菜、替代、收藏和评价。重置后无法撤销。
          </p>
        </div>
      </div>
      <div className="flex justify-end gap-3 mt-6">
        <Button ref={resetCancel} variant="ghost" onClick={closeResetDialog}>取消</Button>
        <Button variant="default" onClick={resetPreview}>
          <Icon name="reset" size={15} />确认重置
        </Button>
      </div>
    </dialog>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
