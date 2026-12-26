import { useEffect, useRef, useState } from 'react'
import { Button } from './ui/button'
import { Icon } from './Icon'
import { InventoryManager, type LibraryProps } from './Combinations'
import { StockEditor } from './StockEditor'
import { Generate, type GenerationProps } from './Generate'
import { RecipeSort } from './RecipeSort'
import { defaultFilters, matchesFilters, cuisines, flavors, levels, restoreFilters, type Filters } from './filters'
import { hasMain } from './inventory'
import type { Ingredient, Gap } from './meal'
import { menus, rank, quantity, summary, type Candidate, type Dish, type Menu, type Plan } from './plan'

const emoji: Record<string, string> = {
  鸡蛋: '🥚', 番茄: '🍅', 青椒: '🫑', 熟米饭: '🍚', 小葱: '🌱',
  青菜: '🥬', 嫩豆腐: '🍲', 鲜香菇: '🍄', 胡萝卜: '🥕', 猪里脊: '🥩', 生抽: '🫙', 白菜: '🥬', 蒜: '🧄',
}

function sampleIngredients(menu: Menu) {
  const ingredients = new Map<string, string>()
  for (const recipe of menu.recipes) {
    if (recipe.alternative) ingredients.set(recipe.alternative.to.name, recipe.alternative.to.unit)
    for (const item of recipe.needs) {
      ingredients.set(item.name, item.unit)
    }
  }
  return ingredients
}

type KitchenProps = {
  menu: Menu; plan: Plan; update: (change: Partial<Plan>) => void
  candidates: Candidate[]
}

export function Pantry({ menu, plan, candidates, update, switchMenu, reset, personal, ...library }: KitchenProps & LibraryProps & {
  switchMenu: (id: string) => void; reset: () => void; personal?: boolean
}) {
  const [manager, manage] = useState<'inventory' | 'list'>()
  const [editing, edit] = useState<Ingredient | null>()
  const addButton = useRef<HTMLButtonElement>(null)
  function saveStock(stock: Ingredient[]) {
    if (stock.length < plan.stock.length) addButton.current?.focus()
    update({ stock })
  }
  const options = sampleIngredients(menu)
  const generated = menu.source !== 'sample'
  const items = plan.stock.filter(item => !item.staple)
  const staples = plan.stock.filter(item => item.staple).map(item => item.name)
  const stapleLabel = staples.filter(name => name !== '清水').map(name => name === '食用油' ? '油' : name)
  stapleLabel.push('水')
  const unmatched = generated ? [] : items.filter(item => !options.has(item.name))
  // Check each dish separately so a time filter or a change in ranking cannot hide a unit mismatch.
  const pending = candidates.flatMap(dish => dish.gaps).filter(gap => gap.status === 'confirm')
  const uncertain = new Map(pending.map(gap => [gap.name, gap]))
  return <section className="pantry panel">
    <div className="hero"><h1>冰箱里有啥做啥</h1></div>
    <div className="pantry-body">
      <div className="between">
        <h2>我的冰箱</h2>
        <Button ref={addButton} variant="ghost" size="sm" className="ml-auto" onClick={() => edit(null)}><Icon name="plus" size={16} />添加食材</Button>
        <Button variant="ghost" size="sm" onClick={reset}><Icon name="reset" size={15} />重置示例</Button>
      </div>
      <div className="scenario">
        {menus.map(source => <button key={source.id} aria-pressed={source.id === menu.id.replace(/^(local|ai)-/, '')}
          onClick={() => switchMenu(source.id)}>
          <Icon name={source.id === 'quick' ? 'flash' : 'leaf'} size={16} />{source.label}
        </button>)}
      </div>
      {personal && <button className="link mb-3 mr-4" aria-pressed={menu.id === 'personal'} onClick={() => switchMenu('personal')}>旧版食谱</button>}
      {(menu.source === 'fixture' || menu.source === 'deepseek') && <button className="link mb-3" onClick={() => switchMenu(menu.id.replace(/^(local|ai)-/, ''))}>← 返回示例菜单</button>}
      <div className="ingredients-grid">
        {items.map((item, index) => <button key={item.name + ':' + index} className="stock-tile" data-pending={uncertain.has(item.name)} onClick={() => edit(item)}>
          <Icon name="edit" size={13} />
          <span aria-hidden="true">{Object.hasOwn(emoji, item.name) ? emoji[item.name] : '🥣'}</span>{item.name}
          <small>{quantity(item)}{uncertain.has(item.name) && <b>待确认</b>}</small>
        </button>)}
        {items.length % 3 === 2 && <button className="stock-tile staple" onClick={() => manage('inventory')}>
          <span aria-hidden="true">🧂</span>{staples.length > 3 ? staples.length + ' 种' : stapleLabel.join('、')}<small>家里常备</small>
        </button>}
      </div>
      <div className="inventory-tools">
        <button onClick={() => manage('inventory')}><Icon name="filter" size={16} />食材与调料</button>
        <button onClick={() => manage('list')}><Icon name="bookmark" size={16} />常用组合{library.combinations.length > 0 && ' · ' + library.combinations.length}</button>
      </div>
      <div role="status" className="stock-status">
        {!hasMain(plan.stock) && <p className="hint pending-hint">请至少添加一种主料。</p>}
        {unmatched.length > 0 && <p className="hint unmatched">
          {[...new Set(unmatched.map(item => item.name))].join('、')}暂未匹配本组预置菜谱。
          <button className="link" onClick={() => saveStock(plan.stock.filter(item => !unmatched.includes(item)))}>移除未匹配项</button>
        </p>}
        {[...uncertain.values()].map(gap => {
          const amounts = pending.filter(item => item.name === gap.name).map(item => item.needs.map(quantity).join(' + '))
          if (!gap.stock.length) return null
          return <p key={gap.name} className="hint pending-hint"><Icon name="info" size={16} />
            {gap.name}待确认 · 菜谱需 {[...new Set(amounts)].join(' 或 ')}，库存 {gap.stock.map(quantity).join('、')}
            <button className="link shrink-0" aria-label={'核对' + gap.name + '库存'} onClick={() => {
              if (gap.stock.length === 1) edit(gap.stock[0])
              else manage('inventory')
            }}>核对库存</button>
          </p>
        })}
      </div>
      <a className="mobile-cta" href="#ideas"><Icon name="spark" />体验示例 · 看看能做什么</a>
    </div>
    {manager && <InventoryManager {...library} library={manager === 'list'} stock={plan.stock} options={options}
      close={() => manage(undefined)} apply={stock => update({ stock })} />}
    {editing !== undefined && <StockEditor item={editing} stock={plan.stock} options={options}
      close={() => edit(undefined)} save={saveStock} />}
  </section>
}

export function Photo({ id }: { id: string }) {
  id = id.split(':').at(-1)!
  if (import.meta.env.DEV && ['light-soup', 'light-steam', 'light-pepper'].includes(id)) {
    return <img loading="lazy" src={'/src/images/' + id + '.webp'} alt="" />
  }
  if (!menus.some(menu => menu.recipes.some(recipe => recipe.id === id))) return null
  return <img loading="lazy" width={1280} height={720}
    src={new URL(`./images/dish-${id}.webp`, import.meta.url).href} alt="" />
}

export function Tag({ gaps }: { gaps: Gap[] }) {
  return <span className={gaps.length ? 'tag missing' : 'tag'}>
    {!gaps.length && <Icon name="check" size={14} />}{summary(gaps)}
  </span>
}

export function Heart({ dish, saved, toggle }: { dish: Dish; saved: boolean; toggle: () => void }) {
  return <Button variant="outline" size="icon" className="heart" aria-pressed={saved}
    aria-label={(saved ? '取消收藏' : '收藏') + dish.name} onClick={toggle}><Icon name="heart" size={20} /></Button>
}

type CardProps = {
  dish: Candidate; plan: Plan; href?: string; favorite: () => void; pick?: () => void
}

export function RecipeCard({ dish, plan, favorite, pick, href }: CardProps) {
  const selected = plan.selected.includes(dish.id)
  const score = plan.reviews[dish.variant]?.score
  return <article className="recipe panel">
    <a className="open" href={href ?? '#' + dish.id}>
      <div className="photo"><Photo id={dish.id} />{dish.swapped && <small>原菜示意图</small>}</div>
      <div className="description">
        <h2 className="dish-title">{dish.name}
          {score ? <span className="rating-stars" role="img" aria-label={'我的评价 ' + score + ' 星'}>
            {'★'.repeat(score)}
          </span> : null}
        </h2>
        <p className="meta"><Icon name="clock" size={15} />{dish.time ? dish.time + ' 分钟' : '用时未知'}{dish.level && ' · ' + dish.level}{dish.id.includes(':') && ' · ' + dish.servings + ' 人份'}</p>
        {dish.needs.length ? <Tag gaps={dish.gaps} /> : <span className="tag missing">食材待核对</span>}
      </div>
    </a>
    <Heart dish={dish} saved={plan.favorites.includes(dish.variant)} toggle={favorite} />
    {pick && dish.needs.length > 0 && <Button size="icon" variant={selected ? 'secondary' : 'default'} className="pick"
      aria-pressed={selected} aria-label={dish.name + (selected ? '移出本餐' : '加入本餐')} onClick={pick}>
      <Icon name={selected ? 'check' : 'plus'} size={20} />
    </Button>}
  </article>
}

const filterGroups = [
  ['cuisine', '菜系', cuisines], ['flavor', '口味', flavors], ['level', '难度', levels],
] as const

function FilterEditor({ plan, apply, close }: {
  plan: Plan; apply: (filters: Filters) => void; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(() => restoreFilters(plan))
  const [minutes, setMinutes] = useState(plan.limit ? String(plan.limit) : '')
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="editor filter-editor" aria-labelledby="filters-title" onClose={close}>
    <form onSubmit={event => {
      event.preventDefault()
      apply({ ...draft, limit: Number(minutes) })
      dialog.current?.close()
    }}>
      <div className="between">
        <h2 id="filters-title">筛选本组菜谱</h2>
        <Button variant="ghost" size="sm" onClick={() => { setDraft(defaultFilters); setMinutes('') }}>重置条件</Button>
      </div>
      {filterGroups.map(([key, title, values]) => <fieldset key={key}>
        <legend>{title}</legend>
        {['', ...values].map(value => <Button key={value} size="sm" aria-pressed={draft[key] === value}
          variant={draft[key] === value ? 'secondary' : 'outline'} onClick={() => setDraft({ ...draft, [key]: value })}>
          {value || '不限'}
        </Button>)}
      </fieldset>)}
      <fieldset>
        <legend>单道用时</legend>
        {['', '15', '30', '60'].map(value => <Button key={value} size="sm" aria-pressed={minutes === value}
          variant={minutes === value ? 'secondary' : 'outline'} onClick={() => setMinutes(value)}>
          {value ? value + ' 分钟' : '不限'}
        </Button>)}
        <label className="flex items-center gap-3 text-sm mt-2">自定义上限
          <input aria-label="自定义分钟" type="number" className="flex-1" placeholder="不限" min="1" step="1" max={Number.MAX_SAFE_INTEGER}
            value={minutes} onChange={event => setMinutes(event.target.value)} />分钟
        </label>
      </fieldset>
      <div className="editor-actions">
        <Button variant="ghost" onClick={() => dialog.current?.close()}>取消</Button>
        <Button variant="secondary" type="submit">应用筛选</Button>
      </div>
    </form>
  </dialog>
}

export function Recommendations({ menu, plan, candidates, update, favorite, pick, generation }: KitchenProps & {
  generation?: GenerationProps
  favorite: (id: string) => void; pick: (id: string) => void
}) {
  const [filtering, setFiltering] = useState(false)
  const conditions = [plan.cuisine, plan.flavor, plan.level, plan.limit ? plan.limit + ' 分钟内' : ''].filter(Boolean)
  const activeLimit = (value: number) => value ? plan.limit === value : conditions.length === 0
  const batch = generation?.batch
  const source = batch?.source === 'deepseek' ? 'DeepSeek' : '本地生成'
  const [expanded, setExpanded] = useState('')
  const filterKey = JSON.stringify([batch?.key, ...conditions])
  const showAll = !!batch && expanded === filterKey
  const filtered = candidates.filter(dish => matchesFilters(dish, plan))
  const shown = rank(showAll ? candidates : filtered, plan.order)
  return <section className="recommendations">
    <div className="between flex-wrap">
      <div>
        <div className="between"><h1>今天吃什么？</h1><a className="md:hidden link" href="#home">换食材</a></div>
        <p className="muted">{batch ? [source, batch.reused && '复用本批', batch.time].filter(Boolean).join(' · ') : menu.label}
          {menu.id !== 'personal' && ' · ' + (batch?.recipes[0].servings ?? 2) + ' 人份'} · {shown.length} 道推荐</p>
      </div>
      {import.meta.env.DEV && generation && <Generate {...generation} />}
    </div>
    <div className="filters">
      {[0, 10, 15].map(value => <Button key={value} aria-pressed={activeLimit(value)}
        variant={activeLimit(value) ? 'secondary' : 'outline'} onClick={() => update(value ? { limit: value } : defaultFilters)}>
        {value ? value + ' 分钟内' : '全部'}
      </Button>)}
      <Button variant="outline" className="more-filters" aria-label="更多筛选" onClick={() => setFiltering(true)}>
        <Icon name="filter" size={17} /><span>更多筛选</span>
      </Button>
      <RecipeSort value={plan.order} onChange={order => update({ order })} />
    </div>
    {filtering && <FilterEditor plan={plan} apply={update} close={() => setFiltering(false)} />}
    {conditions.length > 0 && <div className="active-filters">
      {conditions.join(' · ')}
      {batch && filtered.length < candidates.length && <button className="link" onClick={() => setExpanded(showAll ? '' : filterKey)}>
        {showAll ? '恢复筛选' : '查看上批全部'}
      </button>}
      <button className="link" onClick={() => update(defaultFilters)}>清除条件</button>
    </div>}
    {shown.length ? <div className="recipes">
      {shown.map(dish => <RecipeCard key={dish.id} dish={dish} plan={plan}
        favorite={() => favorite(dish.variant)} pick={() => pick(dish.id)} />)}
    </div> : <div className="empty panel">
      <h2>本组没有符合条件的菜谱</h2>
      <Button variant="ghost" onClick={() => update(defaultFilters)}><Icon name="reset" />重置筛选</Button>
    </div>}
  </section>
}
