import { FindAlternative } from './FindAlternative'
import { useRef } from 'react'
import { Button } from './ui/button'
import { Icon } from './Icon'
import { Notes } from './Notes'
import { Photo, Tag, Heart } from './Kitchen'
import { currentDish, mealVersion, prepare, quantity, summary, toggle, type Dish, type Recipe, type Plan } from './plan'
import { download } from './download'
import { recipeText } from './recipeText'
import { calculate } from './meal'

export function Detail({ recipe, selected, plan, update, back, locked, raw, pick, demo, saveAlternative }: {
  demo: boolean; saveAlternative?: (alternative: NonNullable<Recipe['alternative']>) => void
  locked?: boolean; raw?: string[]; pick: () => void
  recipe: Recipe; selected: Dish[]; plan: Plan; update: (changes: Partial<Plan>) => void; back: () => void
}) {
  const swap = useRef<HTMLElement>(null)
  function showSwap() {
    swap.current?.focus({ preventScroll: true })
    swap.current?.scrollIntoView({ block: 'center' })
  }
  const { id } = recipe
  const changed = mealVersion(recipe, plan)
  const dish = currentDish(recipe, plan)
  const picked = selected.some(item => item.variant === dish.variant)
  const gaps = calculate(dish.needs, plan.stock)
  const alternative = dish.alternative
  const original = alternative && (changed ?? recipe).needs.find(item => item.name === alternative.from)
  const forecast = alternative && original
    ? calculate([...selected.filter(item => item.id !== id), prepare(changed ?? recipe, true)].flatMap(item => item.needs), plan.stock)
    : null
  const scope = picked ? '本餐合计' : selected.length ? '加入本餐后' : '单做这道菜'
  const cooked = plan.cooked.includes(dish.variant)
  return <main className="detail-layout">
    <section className="overview panel">
      <div className="photo">
        <Photo id={id} />{dish.swapped && alternative && original ? <small>原菜示意图</small> : null}
        <Button size="icon" variant="outline" className="absolute top-4 left-4" aria-label="返回" onClick={back}>
          <Icon name="back" />
        </Button>
        <Heart dish={dish} saved={plan.favorites.includes(dish.variant)} toggle={() => update({ favorites: toggle(plan.favorites, dish.variant) })} />
      </div>
      <div className="p-5">
        <div className="between flex-wrap"><h1>{dish.name}</h1>{dish.needs.length > 0 && <Tag gaps={gaps} />}</div>
        <p className="meta">{dish.alias && dish.alias + ' · '}<Icon name="clock" size={15} />
          {dish.time ? dish.time + ' 分钟' : '用时未知'} · {dish.servings ? dish.servings + ' 人份' : '旧版人份待核对'}{dish.level && ' · ' + dish.level}</p>
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" variant={cooked ? 'secondary' : 'outline'} aria-pressed={cooked}
            onClick={() => update({ cooked: toggle(plan.cooked, dish.variant) })}>
            <Icon name={cooked ? 'check' : 'ideas'} size={16} />{cooked ? '已做过' : '标记做过'}
          </Button>
          <Button size="sm" variant="outline" onClick={() => download(dish.name + '.txt', recipeText(recipe, plan))}>
            <Icon name="download" size={16} />导出菜谱
          </Button>
        </div>
        {raw && raw.length > 0 && <details className="muted mt-4"><summary>旧版食材原文</summary>{raw.join('、')}</details>}
        <div className="between mt-5 mb-2">
          <h2>所需食材</h2>
          {import.meta.env.DEV && !alternative && saveAlternative && <FindAlternative recipe={recipe} plan={plan}
            accept={alt => { saveAlternative(alt); requestAnimationFrame(showSwap) }} />}
          {alternative && original && <Button variant="ghost" size="sm" onClick={showSwap}><Icon name="swap" size={15} />{dish.swapped ? '已采纳替代' : '查看替代方案'}</Button>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {!dish.needs.length && <p className="muted col-span-2">旧版记录缺少食材，请核对原记录。</p>}
          {dish.needs.map((item, index) => {
            const gap = gaps.find(gap => gap.name === item.name)
            return <div key={index} className={'between ingredient' + (gap ? ' missing' : '')}>
              {item.name}<strong>{quantity(item)}</strong>
            </div>
          })}
        </div>
        {gaps.map(gap => <p key={gap.name} className="text-sm text-[#a04021] mt-2">
          {gap.status === 'buy' ? '还需补买 ' + gap.name + ' ' + quantity(gap)
            : gap.name + '待确认 · ' + (gap.stock.length ? '库存 ' + gap.stock.map(quantity).join('、') : '菜谱用量未知')}
        </p>)}
        {dish.needs.length > 0 && <div className="detail-actions">
          {picked && <Button variant="ghost" size="sm" onClick={pick}><Icon name="minus" />移出本餐</Button>}
          {picked ? <a className="cta flex-1" href="#meal"><Icon name="meal" />查看本餐 · {selected.length} 道</a>
            : <Button className="w-full" size="lg" onClick={pick}><Icon name="plus" />加入本餐</Button>}
        </div>}
      </div>
    </section>
    <div className="panel method">
      <h2><Icon name="steps" size={21} />烹饪步骤</h2>
      {!dish.steps.length && <p className="muted">旧版记录缺少烹饪步骤。</p>}
      <ol>{dish.steps.map((step, index) => <li key={index}><b>{index + 1}</b>{step}</li>)}</ol>
      <Notes key={dish.variant} demo={demo && !changed} name={dish.name} review={plan.reviews[dish.variant]}
        onSave={review => update({ reviews: { ...plan.reviews, [dish.variant]: review } })} />
      {alternative && original && forecast && <section className="swap" ref={swap} tabIndex={-1}>
        <div className="between">
          <h3><Icon name="bulb" size={20} />智能替代方案</h3>
          {changed && !locked && <a className="link" href="#meal">查看整餐替换</a>}
          {!changed && !locked && <Button variant="outline" size="sm" className="text-pine rounded-lg border-green-600/60"
            aria-pressed={dish.swapped} onClick={() => update({ swapped: toggle(plan.swapped, id) })}>
            {dish.swapped ? '撤销替代' : '采纳替代'}
          </Button>}
        </div>
        <div className="bg-white rounded-2xl mt-3 p-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="tag missing">{original.name} {quantity(original)}</span><Icon name="arrow" />
            <span className="tag">{alternative.to.name} {quantity(alternative.to)}</span>
          </div>
          <dl>
            <dt><Icon name="check" />推荐理由</dt><dd>{alternative.reason}</dd>
            <dt><Icon name="swap" />步骤调整</dt><dd>{alternative.adjust}</dd>
            <dt><Icon name="info" />口味影响</dt><dd>{alternative.flavor}</dd>
          </dl>
          <p aria-live="polite" className="text-pine border-t border-line mt-3 pt-3">
            {dish.swapped ? '已采纳' : '采纳后'} · {scope}，{summary(forecast)}
          </p>
        </div>
      </section>}
    </div>
  </main>
}
