import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from './Icon'

const options = [
  { value: 'default', label: '默认排序' },
  { value: 'time', label: '最快做好' },
  { value: 'lack', label: '最少补买' },
] as const

export function RecipeSort({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const open = active !== null
  const selected = Math.max(0, options.findIndex(option => option.value === value))
  const id = useId()
  const listboxId = id + '-listbox'
  const optionId = (index: number) => id + '-option-' + index

  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setActive(null)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  function commit(index: number) {
    const option = options[index]
    if (option.value !== value) onChange(option.value)
    setActive(null)
    trigger.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Tab' || event.key === 'Escape') {
      setActive(null)
      return
    }
    if (event.key === 'Home') setActive(0)
    else if (event.key === 'End') setActive(options.length - 1)
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive(open ? (active + step + options.length) % options.length : selected)
    } else if (open && (event.key === 'Enter' || event.key === ' ')) commit(active)
    else return
    event.preventDefault()
  }

  return <div ref={root} className="recipe-sort">
    <div className="sort-surface" data-open={open}>
      <button ref={trigger} type="button" className="sort-trigger" role="combobox" aria-label="菜谱排序"
        aria-haspopup="listbox" aria-controls={listboxId} aria-expanded={open}
        aria-activedescendant={open ? optionId(active) : undefined}
        onClick={() => setActive(open ? null : selected)} onKeyDown={onKeyDown}>
        <span>{options[selected].label}</span>
        <Icon name="chevron" size={16} />
      </button>
      <ul id={listboxId} className="sort-options" role="listbox" aria-label="菜谱排序" hidden={!open}
        onMouseDown={event => event.preventDefault()}>
        {options.map((option, index) => <li key={option.value} id={optionId(index)} role="option"
          aria-selected={index === selected} data-active={index === active}
          onMouseMove={() => setActive(index)} onClick={() => commit(index)}>
          <span>{option.label}</span>
          {index === selected && <Icon name="check" size={15} />}
        </li>)}
      </ul>
    </div>
  </div>
}
