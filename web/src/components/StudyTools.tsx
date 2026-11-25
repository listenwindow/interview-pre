import { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { MasteryStatus } from '../api';
import { MarkdownView } from './MarkdownView';

const RECITE_STORAGE_KEY = 'interview_prep_recite_mode';

export const MASTERY_LABELS: Record<MasteryStatus, string> = {
  unfamiliar: '生疏',
  fuzzy: '模糊',
  mastered: '已掌握',
};

export function useReciteMode() {
  const [reciteMode, setReciteMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(RECITE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleReciteMode = () => {
    setReciteMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(RECITE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  return { reciteMode, toggleReciteMode };
}

export function MasteryChip({ status }: { status: MasteryStatus }) {
  return <span className={`mastery-chip mastery-${status}`}>{MASTERY_LABELS[status]}</span>;
}

export function MasteryPicker({
  status,
  busy,
  onChange,
}: {
  status: MasteryStatus;
  busy?: boolean;
  onChange: (next: MasteryStatus) => void;
}) {
  const options: MasteryStatus[] = ['unfamiliar', 'fuzzy', 'mastered'];
  return (
    <div className="mastery-picker">
      <span className="mastery-picker-label">掌握程度：</span>
      <div className="mastery-picker-group">
        {options.map((opt) => (
          <button
            key={opt}
            type="button"
            disabled={busy}
            className={`mastery-btn mastery-${opt} ${status === opt ? 'is-selected' : ''}`}
            onClick={() => onChange(opt)}
          >
            {MASTERY_LABELS[opt]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ReciteAnswerBox({
  questionKey,
  answerMd,
  reciteMode,
}: {
  questionKey: string;
  answerMd: string;
  reciteMode: boolean;
}) {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    setRevealed(false);
  }, [questionKey, reciteMode]);

  if (reciteMode && !revealed) {
    return (
      <div className="recite-cover">
        <div className="recite-cover-icon">
          <EyeOff size={22} />
        </div>
        <strong>背题自测模式已开启</strong>
        <p>先在心里完整组织一遍回答要点，再点击下方按钮核对参考答案。</p>
        <button type="button" className="primary-button" onClick={() => setRevealed(true)}>
          <Eye size={15} /> 查看参考答案
        </button>
      </div>
    );
  }

  return (
    <div className="answer-content">
      {reciteMode && (
        <div className="recite-inline-bar">
          <span>已展开参考答案</span>
          <button type="button" className="text-button" onClick={() => setRevealed(false)}>
            重新隐藏
          </button>
        </div>
      )}
      <MarkdownView content={answerMd} />
    </div>
  );
}
