import { Button } from './ui/button'
import { Icon } from './Icon'
import { Photo, Tag } from './Kitchen'
import { quantity, type Dish, type Menu } from './plan'
import type { Gap } from './meal'

type MealProps = { dishes: Dish[]; gaps: Gap[]; remove: (id: string) => void }

export function MealSummary({ dishes, gaps, remove, menu, onExample }: MealProps & {
  menu: Menu; onExample: (ids: string[]) => void
}) {
  const example = menu.recipes.slice(0, 2)
  return <aside className="summary panel">
    <div className="between">
      <h2><Icon name="meal" size={22} />本餐菜单{dishes.length > 0 && ' · ' + dishes.length + ' 道'}</h2>
      {dishes.length > 0 && <a className="link" href="#meal">查看购物清单 ↗</a>}
    </div>
    {dishes.length ? <>
      <div className="flex gap-2.5 flex-wrap my-3">
        {dishes.map(dish => <button className="chip" key={dish.id} aria-label={'移除' + dish.name} onClick={() => remove(dish.id)}>
          <Photo id={dish.id} />{dish.name}<Icon name="close" size={16} />
        </button>)}
      </div>
      <div aria-live="polite"><Tag gaps={gaps} /></div>
    </> : <>
      <p className="muted mt-1.5">点「＋」选菜，或试选两道菜看看库存够不够。</p>
      <Button className="self-start mt-3" variant="secondary" size="sm"
        onClick={() => onExample(example.map(dish => dish.id))}>
        <Icon name="spark" size={16} />体验示例 · 试选两道菜
      </Button>
    </>}
  </aside>
}

function breakdown(gap: Gap) {
  return '需 ' + gap.needs.map(quantity).join(' + ') + ' · 已有 ' + (gap.stock.map(quantity).join(' + ') || '0')
}

function exportList(dishes: Dish[], gaps: Gap[]) {
  const lines = ['本餐菜单', ...dishes.map(dish => dish.name)]
  for (const status of ['buy', 'confirm']) {
    const group = gaps.filter(gap => gap.status === status)
    if (!group.length) continue
    lines.push('', status === 'buy' ? '需要购买' : '待核对')
    for (const gap of group) lines.push(gap.name + ' ' + (status === 'buy' ? quantity(gap) : breakdown(gap)))
  }
  if (!gaps.length) lines.push('食材齐全')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }))
  link.download = '本餐购物清单.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function MealPage({ dishes, gaps, remove }: MealProps) {
  return <main className="meal-page panel">
    <h1>本餐清单</h1>
    <div className="p-5">
      <div className="between mb-4">
        <h2>已选 {dishes.length} 道菜</h2><a className="link" href="#ideas">＋ 继续选菜</a>
      </div>
      {dishes.map(dish => <div className="meal-row" key={dish.id}>
        <a href={'#' + dish.id} className="flex items-center gap-3 flex-1">
          <Photo id={dish.id} />
          <div><strong>{dish.name}</strong>
            <p className="muted">{dish.needs.slice(0, 2).map(row => row.name + ' ' + quantity(row)).join('、')}</p>
          </div>
        </a>
        <Button variant="outline" size="icon" onClick={() => remove(dish.id)} aria-label={'移除' + dish.name}><Icon name="close" /></Button>
      </div>)}
      {dishes.length ? <>
        <div className="between flex-wrap mt-6 mb-3"><h2>购物清单</h2><Tag gaps={gaps} /></div>
        {gaps.map(gap => <div className="meal-row justify-between" key={gap.name}>
          <div><strong>{gap.name}</strong><p className="muted">{breakdown(gap)}</p></div>
          <span className="tag missing">{gap.status === 'buy' ? quantity(gap) : '待确认'}</span>
        </div>)}
        <Button size="lg" className="w-full my-3" onClick={() => exportList(dishes, gaps)}>
          <Icon name="download" />导出购物清单
        </Button>
      </> : <p className="muted">从推荐菜谱中选一道，看看家里的食材够不够。</p>}
    </div>
  </main>
}
