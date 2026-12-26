import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon';
import './notes.css';

export type Review = { score: number; note: string };

type NutritionInfo = {
  kcal: number;
  nutrients: string[];
  advice: string;
  allergen?: string;
};

// Values are fixed per serving for the two-person demo recipes.
const nutritionExamples: Record<string, NutritionInfo> = {
  番茄滑蛋: { kcal: 155, nutrients: ['蛋白质', '脂肪', '维生素 C'], advice: '搭配杂粮饭', allergen: '含鸡蛋' },
  青椒炒蛋: { kcal: 145, nutrients: ['蛋白质', '脂肪', '维生素 C'], advice: '搭配全谷主食', allergen: '含鸡蛋' },
  葱香蛋炒饭: { kcal: 260, nutrients: ['碳水化合物', '蛋白质', '脂肪'], advice: '搭配时蔬', allergen: '含鸡蛋' },
  白菜豆腐汤: { kcal: 65, nutrients: ['蛋白质', '膳食纤维', '钙'], advice: '搭配主食', allergen: '含大豆' },
  香菇炒青菜: { kcal: 65, nutrients: ['膳食纤维', '维生素 C'], advice: '搭配豆腐或瘦肉' },
  胡萝卜炒肉: { kcal: 205, nutrients: ['蛋白质', '胡萝卜素', '脂肪'], advice: '生抽调味，少加盐', allergen: '生抽可能含大豆、小麦' },
  番茄豆腐: { kcal: 145, nutrients: ['蛋白质', '维生素 C', '钙'], advice: '搭配杂粮饭', allergen: '含大豆' },
  青椒肉丝: { kcal: 175, nutrients: ['蛋白质', '脂肪', '维生素 C'], advice: '搭配全谷主食' },
  青椒蛋炒饭: { kcal: 265, nutrients: ['碳水化合物', '蛋白质', '维生素 C'], advice: '搭配清汤', allergen: '含鸡蛋' },
  青菜豆腐汤: { kcal: 65, nutrients: ['蛋白质', '膳食纤维', '钙'], advice: '搭配主食', allergen: '含大豆' },
  蒜蓉青菜: { kcal: 50, nutrients: ['膳食纤维', '维生素 C'], advice: '搭配豆腐或瘦肉' },
  胡萝卜炒香菇: { kcal: 100, nutrients: ['胡萝卜素', '膳食纤维'], advice: '生抽调味，少加盐', allergen: '生抽可能含大豆、小麦' },
};

const RATING_VALUES = [1, 2, 3, 4, 5];

export function Notes({
  name,
  demo,
  review,
  onSave,
}: {
  name: string;
  demo: boolean;
  review?: Review;
  onSave: (review: Review) => void;
}) {
  const [open, setOpen] = useState(false);
  const [score, setScore] = useState(0);
  const [note, setNote] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const noteId = useId();

  const savedScore = Math.max(0, Math.min(5, Math.floor(review?.score || 0)));
  const savedNote = review?.note || '';
  const hasReview = Boolean(review);
  const canSubmit = score > 0 || note.trim().length > 0;
  const info = demo && Object.hasOwn(nutritionExamples, name) ? nutritionExamples[name] : undefined;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
  }, [open]);

  function openEditor() {
    setScore(savedScore);
    setNote(savedNote);
    setOpen(true);
  }

  function closeEditor() {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
  }

  function handleClose() {
    setOpen(false);
    requestAnimationFrame(() => {
      if (triggerRef.current?.isConnected) triggerRef.current.focus();
    });
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedNote = note.trim();
    if (score === 0 && !trimmedNote) return;
    closeEditor();
    onSave({ score, note: trimmedNote });
  }

  return (
    <div className="notes">
      <section className="review-box">
        <div className="notes-row">
          <h3>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2C6 2 1 6 1 11c0 3 1.4 5 3.6 6.7L2 22l7-2.2c1 .2 2 .2 3 .2 6 0 11-4 11-9S18 2 12 2Z" />
            </svg>
            我的评价
          </h3>
          <button ref={triggerRef} type="button" onClick={openEditor}>
            <Icon name="edit" size={15} />
            {hasReview ? '修改评价' : '添加评价'}
          </button>
        </div>
        {savedScore > 0 && (
          <p className="score" aria-label={`${savedScore} 星`}>
            {'★'.repeat(savedScore)}
            {'☆'.repeat(5 - savedScore)}
          </p>
        )}
        {savedNote && <p>{savedNote}</p>}
        {!hasReview && <p className="notes-muted">做过这道菜后，给它打个分，记下烹饪心得吧。</p>}
      </section>

      <section className="nutrition-box">
        <div className="notes-row">
          <h3>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M11 1a11 11 0 1 0 8 19L11 12ZM13 1v10h10A11 11 0 0 0 13 1m1 12 7 6a11 11 0 0 0 2-6Z" />
            </svg>
            营养分析
          </h3>
          {info && <small>每人份 · 示例数据</small>}
        </div>
        {info ? (
          <dl>
            <dt>热量估算</dt>
            <dd>
              <strong>约 {info.kcal} 千卡</strong>
            </dd>
            <dt>营养成分</dt>
            <dd>
              {info.nutrients.map((nutrient) => <span key={nutrient}>{nutrient}</span>)}
            </dd>
            <dt>饮食建议</dt>
            <dd><span className="advice">{info.advice}</span></dd>
            <dt>过敏提示</dt>
            <dd>{info.allergen ? <span className="allergen">{info.allergen}</span> : '请核对食材与调料标签'}</dd>
          </dl>
        ) : (
          <p className="mt-2">这道菜暂未提供营养数据，请核对食材与调料标签。</p>
        )}
      </section>

      <dialog
        ref={dialogRef}
        className="notes-dialog"
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          closeEditor();
        }}
        onClose={handleClose}
      >
        <form onSubmit={handleSubmit}>
          <h2 id={titleId}>{name} · 我的评价</h2>
          <fieldset className="rating">
            <legend>评分</legend>
            <div className="notes-rating-row">
              {RATING_VALUES.map((value) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="score"
                    aria-label={`${value} 星`}
                    value={value}
                    checked={score === value}
                    onChange={() => setScore(value)}
                  />
                  <span aria-hidden="true">★</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="notes-note-label" htmlFor={noteId}>
            烹饪心得
          </label>
          <textarea
            id={noteId}
            name="note"
            maxLength={300}
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="例如，下次少放一点盐"
          />
          <div className="notes-actions">
            <button className="secondary" type="button" onClick={closeEditor}>
              取消
            </button>
            <button className="primary" type="submit" disabled={!canSubmit}>
              保存评价
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
