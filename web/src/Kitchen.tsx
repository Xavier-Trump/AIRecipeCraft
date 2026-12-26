import { useEffect, useRef, useState } from 'react'
import { Button } from './ui/button'
import { Icon } from './Icon'
import type { Ingredient, Gap } from './meal'
import { menus, quantity, summary, units, type Candidate, type Dish, type Menu, type Plan } from './plan'

const emoji: Record<string, string> = {
  鸡蛋: '🥚', 番茄: '🍅', 青椒: '🫑', 熟米饭: '🍚', 小葱: '🌱',
  青菜: '🥬', 嫩豆腐: '🍲', 鲜香菇: '🍄', 胡萝卜: '🥕', 猪里脊: '🥩', 生抽: '🫙',
}

function StockEditor({ item, close, save }: {
  item: Ingredient; close: () => void; save: (item: Ingredient) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} onClose={close} className="editor" aria-labelledby="edit-title">
    <form onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      const value = fields.get('amount')
      save({ ...item, amount: value === '' ? null : Number(value), unit: String(fields.get('unit')) })
      dialog.current?.close()
    }}>
      <h2 id="edit-title">{item.name} · 库存用量</h2>
      <div className="flex gap-2 my-4">
        <input type="number" name="amount" aria-label="库存数量" min="0" step="any" inputMode="decimal"
          autoFocus defaultValue={item.amount ?? ''} placeholder="数量未知" />
        <select aria-label="库存单位" name="unit" defaultValue={item.unit}>
          {units.map(unit => <option key={unit}>{unit}</option>)}
        </select>
      </div>
      <p className="muted">填 0 表示用完了，留空表示数量待确认。</p>
      <div className="flex justify-end gap-3 mt-6">
        <Button variant="ghost" onClick={() => dialog.current?.close()}>取消</Button>
        <Button type="submit" variant="secondary">保存用量</Button>
      </div>
    </form>
  </dialog>
}

type KitchenProps = {
  menu: Menu; plan: Plan; update: (change: Partial<Plan>) => void
  candidates: Candidate[]
}

export function Pantry({ menu, plan, candidates, update, switchMenu, reset }: KitchenProps & {
  switchMenu: (id: string) => void; reset: () => void
}) {
  const [editing, edit] = useState<Ingredient>()
  const items = plan.stock.filter(item => !item.staple)
  // Check each dish separately so a time filter or a change in ranking cannot hide a unit mismatch.
  const pending = candidates.flatMap(dish => dish.gaps).filter(gap => gap.status === 'confirm')
  const uncertain = items.filter(item => pending.some(gap => gap.name === item.name))
  return <section className="pantry panel">
    <div className="hero"><h1>冰箱里有啥做啥</h1></div>
    <div className="pantry-body">
      <div className="between">
        <h2>我的冰箱 <small>· {items.length} 种食材</small></h2>
        <Button variant="ghost" size="sm" onClick={reset}><Icon name="reset" size={15} />重置示例</Button>
      </div>
      <div className="scenario">
        {menus.map(source => <button key={source.id} aria-pressed={source === menu}
          onClick={() => switchMenu(source.id)}>
          <Icon name={source.id === 'quick' ? 'flash' : 'leaf'} size={16} />{source.label}
        </button>)}
      </div>
      <div className="ingredients-grid">
        {items.map(item => <button key={item.name} className="stock-tile" data-pending={uncertain.includes(item)} onClick={() => edit(item)}>
          <Icon name="edit" size={13} />
          <span aria-hidden="true">{emoji[item.name]}</span>{item.name}
          <small>{quantity(item)}{uncertain.includes(item) && <b>待确认</b>}</small>
        </button>)}
        {items.length === 5 && <div className="stock-tile staple">
          <span aria-hidden="true">🧂</span>油、盐、水<small>家里常备</small>
        </div>}
      </div>
      <div role="status" className="stock-status">
        {uncertain.length ? uncertain.map(item => {
          const amounts = pending.filter(gap => gap.name === item.name).map(gap => gap.needs.map(quantity).join(' + '))
          return <p key={item.name} className="hint pending-hint"><Icon name="info" size={16} />
            {item.name}待确认 · 菜谱需 {[...new Set(amounts)].join(' 或 ')}，库存 {quantity(item)}
          </p>
        }) : <p className="hint"><Icon name="check" size={15} />
          {items.length === 5 ? '点食材改用量，按 2 人份推荐' : '2 人份 · 食用油、盐和清水常备'}
        </p>}
      </div>
      <a className="mobile-cta" href="#ideas"><Icon name="spark" />体验示例 · 看看能做什么</a>
    </div>
    {editing && <StockEditor item={editing} close={() => edit(undefined)}
      save={next => update({ stock: plan.stock.map(item => item === editing ? next : item) })} />}
  </section>
}

export function Photo({ id }: { id: string }) {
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
  dish: Candidate; plan: Plan; favorite: () => void; pick?: () => void
}

export function RecipeCard({ dish, plan, favorite, pick }: CardProps) {
  const selected = plan.selected.includes(dish.id)
  const score = plan.reviews[dish.variant]?.score
  return <article className="recipe panel">
    <a className="open" href={'#' + dish.id}>
      <div className="photo"><Photo id={dish.id} />{dish.swapped && <small>原菜示意图</small>}</div>
      <div className="description">
        <h2 className="dish-title">{dish.name}
          {score ? <span className="rating-stars" role="img" aria-label={'我的评价 ' + score + ' 星'}>
            {'★'.repeat(score)}
          </span> : null}
        </h2>
        <p className="meta"><Icon name="clock" size={15} />{dish.time} 分钟 · {dish.level}</p>
        <Tag gaps={dish.gaps} />
      </div>
    </a>
    <Heart dish={dish} saved={plan.favorites.includes(dish.id)} toggle={favorite} />
    {pick && <Button size="icon" variant={selected ? 'secondary' : 'default'} className="pick"
      aria-pressed={selected} aria-label={dish.name + (selected ? '移出本餐' : '加入本餐')} onClick={pick}>
      <Icon name={selected ? 'check' : 'plus'} size={20} />
    </Button>}
  </article>
}

export function Recommendations({ menu, plan, candidates, update, favorite, pick }: KitchenProps & {
  favorite: (id: string) => void; pick: (id: string) => void
}) {
  const shown = candidates
    .filter(dish => !plan.limit || dish.time <= plan.limit)
    .map(dish => ({ dish, missing: dish.gaps.filter(gap => gap.status === 'buy').length, total: dish.gaps.length }))
  shown.sort((a, b) => {
    if (plan.order === 'time') return a.dish.time - b.dish.time
    if (plan.order === 'lack') return a.missing - b.missing || a.total - b.total
    return a.missing - b.missing || a.total - b.total || a.dish.time - b.dish.time
  })
  return <section className="recommendations">
    <div className="between"><h1>今天吃什么？</h1><a className="md:hidden link" href="#home">换食材</a></div>
    <p className="muted">{menu.label} · 2 人份 · {shown.length} 道推荐</p>
    <div className="filters">
      {[0, 10, 15].map(value => <Button key={value} aria-pressed={plan.limit === value}
        variant={plan.limit === value ? 'secondary' : 'outline'} onClick={() => update({ limit: value })}>
        {value ? value + ' 分钟内' : '全部'}
      </Button>)}
      <select aria-label="菜谱排序" value={plan.order} onChange={event => update({ order: event.target.value })}>
        <option value="default">默认排序</option><option value="time">最快做好</option><option value="lack">最少补买</option>
      </select>
    </div>
    {shown.length ? <div className="recipes">
      {shown.map(({ dish }) => <RecipeCard key={dish.id} dish={dish} plan={plan}
        favorite={() => favorite(dish.id)} pick={() => pick(dish.id)} />)}
    </div> : <div className="empty panel">
      <h2>暂时没有 {plan.limit} 分钟内的菜谱</h2>
      <Button variant="ghost" onClick={() => update({ limit: 0 })}><Icon name="reset" />重置筛选</Button>
    </div>}
  </section>
}
