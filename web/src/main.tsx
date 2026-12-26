import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { Icon } from './Icon'
import { Pantry, Recommendations, Tag } from './Kitchen'
import { Detail } from './Detail'
import { MealPage, MealSummary } from './MealPage'
import { reconcile, restoreShopping, type Impact } from './shopping'
import { currentDish, forVariant, mealDetails, withMealChanges, menus, quantity, storageKey, toggle, type Menu, type Plan, type Recipe } from './plan'
import { Button } from './ui/button'
import { nextSession, sessionId, type Batch } from './generation'
import { RecipeBook, bookPages } from './RecipeBook'
import { backup, emptyWorkspace, historyLabel, historyRow, loadWorkspace, localKey, personalMenu, previousBatch, type Workspace } from './workspace'
import { download } from './download'
import type { Gap } from './meal'
import type { Combination } from './inventory'
import { defaultFilters } from './filters'

const original = 'https://github.com/Xavier-Trump/AIRecipeCraft/tree/16615cd2c90ad542d3a78a336fe20fcf448e2b22'
const tabs = [
  ['home', '冰箱', '我的厨房'], ['ideas', '推荐', ''], ['meal', '本餐', '本餐清单'], ['heart', '食谱', '我的食谱'],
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
        <span>{import.meta.env.DEV ? '本地体验' : '静态预览'}<span className="mode-description">{import.meta.env.DEV ? ' · AI 可选' : ' · 预置菜谱'}</span></span>
        <Icon name="info" size={14} />
      </button>
      <a href={original} target="_blank" rel="noreferrer" aria-label="查看 2026 年 3 月原版">原版 <Icon name="link" size={13} /></a>
    </div>
    <dialog className="editor" ref={about} aria-labelledby="about-title">
      <h2 id="about-title">AIRecipeCraft V2 {import.meta.env.DEV ? '本地体验' : '静态预览'}</h2>
      <p className="mt-3">两组菜单共 6 道预置菜谱。你可以调整冰箱库存、试用食材替代，再导出整餐购物清单。</p>
      {import.meta.env.DEV && <p className="mt-3">本地演示免费匹配 9 道菜。选择 DeepSeek 后，生成时将食材、人数和筛选条件发送给模型，另找替代还会发送当前配方。完整批次可在「我的食谱」中查看或备份。</p>}
      <p className="muted my-4">营养数据仅供演示。记录保存在当前浏览器。</p>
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
      <Button onClick={() => { dismiss(); prompt.accept() }}>{prompt.action}</Button>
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
  const [initial] = useState(() => loadWorkspace(import.meta.env.DEV))
  const [work, setWork] = useState(initial.work)
  const { preview, sessions, personal } = work
  const [damaged, setDamaged] = useState(initial.damaged)
  const [saveFailed, setSaveFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [notice, setNotice] = useState('')
  const [prompt, setPrompt] = useState<Confirmation>()
  useEffect(() => { setPrompt(undefined); setNotice('') }, [page])
  const [resetVersion, setResetVersion] = useState(0)
  const groups: Menu[] = [...menus, ...Object.values(sessions).map(session => session.menu), personalMenu(personal)]
  const locked = page.startsWith('book:')
  const target = locked ? page.slice(5) : page
  const planFor = (group: string) => group === 'personal' ? personal.plan : sessions[group]?.plan ?? preview.plans[group]
  function findRecipe(group: Menu) {
    const version = locked && planFor(group.id).meal?.recipes.find(row => row.alternative?.id === target)
    return group.recipes.find(item => item.id === target || (locked && item.alternative?.id === target)
      || (version && item.id === version.id))
  }
  const menu = groups.find(findRecipe) ?? groups.find(group => group.id === preview.active)!
  const session = sessions[menu.id]
  const ai = menu.source === 'deepseek'
  const isPersonal = menu.id === 'personal'
  const plan = planFor(menu.id)
  const recipe = findRecipe(menu)
  const { candidates, dishes, gaps } = mealDetails(menu, plan)
  const current = session ? candidates.slice(0, session.batch.recipes.length) : candidates
  const relevant = candidates.filter(dish => current.includes(dish) || plan.selected.includes(dish.id))
  const inBook = bookPages.includes(page)
  const hasPersonal = personal.entries.length > 0 || personal.combinations.length > 0
  function switchMenu(active: string) {
    setWork(current => ({ ...current, preview: { ...current.preview, active } }))
  }
  useEffect(() => {
    if (preview.active !== menu.id) switchMenu(menu.id)
  }, [menu.id, preview.active])
  useEffect(() => {
    if (damaged) return
    try {
      if (import.meta.env.DEV) localStorage.setItem(localKey, backup(work))
      else localStorage.setItem(storageKey, JSON.stringify(work.preview))
      setSaveFailed(false)
    } catch {
      setSaveFailed(true)
    }
  }, [work, retry, damaged])

  function checkShopping(before: Plan, previousGaps: Gap[], next: Plan, nextMenu: Menu, apply: () => void, undo?: Plan['shopping']) {
    const nextGaps = mealDetails(nextMenu, next).gaps
    const result = reconcile(before.shopping, previousGaps, nextGaps)
    next.shopping = result.shopping
    if (undo) {
      const original = restoreShopping(undo, nextGaps)
      next.shopping = { cleared: original.cleared && !Object.keys(result.shopping.edits).length,
        edits: { ...original.edits, ...result.shopping.edits } }
    }
    if (!next.selected.length) next.shopping.cleared = false
    if (!result.impacts.length) return apply()
    setPrompt({ title: '重新计算购物清单？', action: '确认更新',
      message: <Changes impacts={result.impacts} />, accept: apply })
  }
  function update(change: Partial<Plan>, group = menu.id, undo?: Plan['shopping']) {
    const next = { ...planFor(group), ...change }
    const apply = () => {
      if (group === 'personal') setWork({ ...work, personal: { ...personal, plan: next } })
      else if (sessions[group]) {
        setWork({ ...work, sessions: { ...sessions, [group]: { ...sessions[group], plan: next } } })
      } else {
        setWork({ ...work, preview: { ...preview, plans: { ...preview.plans, [group]: next } } })
      }
    }
    if (change.stock || change.selected || change.swapped || change.meal) checkShopping(plan, gaps, next, menu, apply, undo)
    else apply()
  }
  function undoMeal() {
    const meal = plan.meal
    if (!meal?.undo) return
    update({ meal: { recipes: meal.recipes, active: meal.undo.active } }, menu.id, meal.undo.shopping)
  }
  const sample = menus.find(item => item.id === menu.id.replace(/^(local|ai)-/, ''))
  function resumeGroup(id: string) {
    if (sessions[id] && id !== menu.id) return () => switchMenu(id)
  }
  function showBatch(batch: Batch) {
    if (!sample) return
    const localId = sessionId(sample, batch.source)
    const previous = sessions[localId]
    const next = nextSession(sample, previous, plan, batch)
    const apply = () => {
      const history = !batch.reused && batch.recipes.length >= 3 ? [historyRow(next), ...work.history] : work.history
      setWork({ ...work, sessions: { ...sessions, [localId]: next }, history, preview: { ...preview, active: localId } })
    }
    if (previous) checkShopping(previous.plan, mealDetails(previous.menu, previous.plan).gaps, next.plan, next.menu, apply)
    else apply()
  }
  function saveAlternative(alternative: NonNullable<Recipe['alternative']>) {
    if (!recipe) return
    setWork(current => {
      const saved = current.sessions[menu.id]
      const index = saved?.menu.recipes.findIndex(item => item.id === recipe.id)
      if (!saved || index < 0 || saved.menu.recipes[index].alternative) return current
      const recipes = saved.menu.recipes.with(index, { ...saved.menu.recipes[index], alternative })
      const batch = { ...saved.batch }
      const raw = batch.recipes[index]
      if (raw) batch.recipes = batch.recipes.with(index, { ...raw, alternative: { ...alternative, id: raw.id + '-alt' } })
      const updated = { ...saved, menu: { ...saved.menu, recipes }, batch }
      return { ...current, sessions: { ...current.sessions, [menu.id]: updated } }
    })
  }
  function openResetDialog() {
    setPrompt({
      title: '重置两组示例？', action: '确认重置',
      message: '两组示例将恢复初始库存和筛选条件，并清除示例的选菜、替代、购物清单、常用组合、收藏、做过的菜、评价和演示历史。'
        + (import.meta.env.DEV ? 'DeepSeek 记录和旧版数据会保留。' : ''),
      accept: () => {
        setResetVersion(value => value + 1)
        setWork({ ...emptyWorkspace(), personal, aiCombinations: work.aiCombinations,
          sessions: Object.fromEntries(Object.entries(sessions).filter(([, item]) => item.batch.source === 'deepseek')),
          history: work.history.filter(row => !row.group.startsWith('local-')) })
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
  function favorite(variant: string, group = menu.id) {
    update({ favorites: toggle(planFor(group).favorites, variant) }, group)
  }
  const pick = (id: string) => update({ selected: toggle(plan.selected, id) })
  const detailPlan = locked && recipe ? forVariant(plan, recipe, target) : plan
  function pickDetail(item: Recipe) {
    const selected = plan.selected.includes(item.id)
    const changing = selected && currentDish(item, detailPlan).variant !== currentDish(item, plan).variant
    if (selected && !changing) return pick(item.id)
    if (!locked && !isPersonal) return pick(item.id)
    const add = () => update({ selected: selected ? plan.selected : [...plan.selected, item.id], swapped: detailPlan.swapped, meal: detailPlan.meal })
    const servings = session?.batch.recipes[0].servings || dishes[0]?.servings || 2
    if (item.servings === servings && item.servings) return add()
    setPrompt({ title: '确认本餐分量？', action: '按原配方加入', accept: add,
      message: item.servings ? '这道菜为 ' + item.servings + ' 人份，当前为 ' + servings + ' 人份。将沿用原配方用量。'
        : '旧版菜谱没有标注人份，请核对食材用量后再加入本餐。' })
  }
  function saveCombinations(combinations: Combination[]) {
    if (ai) setWork({ ...work, aiCombinations: combinations })
    else if (isPersonal) setWork({ ...work, personal: { ...personal, combinations } })
    else setWork({ ...work, preview: { ...preview, combinations } })
  }
  function restore(next: Workspace, description: string) {
    setPrompt({ title: '确认导入数据？', action: '确认导入', message: description, accept: () => {
      setWork(next)
      setDamaged(false)
      setNotice('导入完成，可在食谱库中查看。')
    } })
  }
  function clearHistory(label: string) {
    setPrompt({ title: '清空生成历史？', action: '确认清空',
      message: '将移除「' + label + '」的生成批次和当时的输入。收藏、做过的菜、评价及本餐草稿会保留。',
      accept: () => setWork({ ...work, history: work.history.filter(row => historyLabel(row.group) !== label) }) })
  }

  return <div className="shell" onClick={follow}>
    <Header page={inBook ? 'heart' : page} count={dishes.length} />
    {(damaged || saveFailed) && <div className="save-warning" role="alert">
      {damaged ? '原记录无法读取，已暂停自动保存。本次未保存。' : '本次未保存，请检查浏览器空间或权限。'}
      {import.meta.env.DEV && <Button size="sm" variant="outline" onClick={() => download('AIRecipeCraft-V2.json', backup(work), 'application/json')}>导出当前数据</Button>}
      {damaged ? <Button size="sm" variant="outline" onClick={() => setPrompt({ title: '使用当前数据恢复保存？', action: '恢复保存',
        message: '当前页面数据将覆盖无法读取的本地记录。也可以取消并从备份文件恢复。', accept: () => setDamaged(false) })}>恢复保存</Button>
        : <Button size="sm" variant="outline" onClick={() => setRetry(value => value + 1)}>重试保存</Button>}
    </div>}
    {notice && <p role="status" className="text-pine mb-3 text-center">{notice}</p>}
    {recipe ? <Detail key={recipe.id} recipe={recipe} demo={!ai && !isPersonal}
        saveAlternative={import.meta.env.DEV && ai && !locked ? saveAlternative : undefined} selected={dishes} plan={detailPlan} update={update} back={back}
        raw={personal.entries.find(entry => entry.recipe.id === recipe.id)?.raw} locked={locked}
        pick={() => pickDetail(recipe)} />
      : page === 'meal' ? <MealPage dishes={dishes} gaps={gaps} remove={pick}
        swap={import.meta.env.DEV && !isPersonal ? {
          plan, apply: changes => update({ meal: withMealChanges(plan, changes) }), undo: plan.meal?.undo ? undoMeal : undefined,
        } : undefined}
        shopping={plan.shopping} save={shopping => update({ shopping })} clear={clearShopping} />
      : inBook ? <RecipeBook page={page} work={work} groups={groups} planFor={planFor} favorite={favorite}
        clear={clearHistory} restore={restore} /> : <main className={page === 'ideas' ? 'kitchen show-ideas' : 'kitchen'}>
        <Pantry menu={menu} plan={plan} candidates={relevant} update={update} personal={hasPersonal}
          combinations={ai ? work.aiCombinations : isPersonal ? personal.combinations : preview.combinations} saveCombinations={saveCombinations}
          switchMenu={switchMenu} reset={openResetDialog} />
        <div className="results">
          <Recommendations key={menu.id + page + resetVersion} menu={menu} plan={plan}
            candidates={current}
            generation={import.meta.env.DEV && sample ? {
              plan, batch: session?.batch, apply: showBatch,
              previous: (source, key) => previousBatch(work, sample, source, key),
              resume: { fixture: resumeGroup(sessionId(sample)), deepseek: resumeGroup(sessionId(sample, 'deepseek')) },
            } : undefined}
            update={update} favorite={favorite} pick={id => pickDetail(menu.recipes.find(item => item.id === id)!)} />
          <MealSummary dishes={dishes} gaps={gaps} remove={pick} menu={menu}
            onExample={selected => update({ selected, ...defaultFilters })} />
          {dishes.length > 0 && <div className="mobile-summary">
            <div aria-live="polite"><strong>本餐已选 {dishes.length} 道</strong><br /><Tag gaps={gaps} /></div>
            <a href="#meal" className="cta"><Icon name="meal" />查看本餐</a>
          </div>}
        </div>
      </main>}
    {prompt && <ConfirmationDialog key={prompt.title} prompt={prompt} dismiss={() => setPrompt(undefined)} />}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
