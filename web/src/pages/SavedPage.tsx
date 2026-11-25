import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, Bookmark, ChevronRight, CircleAlert } from 'lucide-react';
import { api, errorMessage, type Star as StarItem } from '../api';
import { MasteryChip } from '../components/StudyTools';

type FilterKey = 'all' | 'unmastered' | 'unfamiliar' | 'fuzzy' | 'mastered';

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'unmastered', label: '只看未掌握' },
  { key: 'unfamiliar', label: '生疏' },
  { key: 'fuzzy', label: '模糊' },
  { key: 'mastered', label: '已掌握' },
];

export function SavedPage({ stars, refresh }: { stars: StarItem[]; refresh: () => Promise<void> }) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const visible = stars.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'unmastered') return item.mastery_status !== 'mastered';
    return item.mastery_status === filter;
  });

  const isFiltered = filter !== 'all';

  const move = async (starId: number, delta: number) => {
    if (isFiltered) return;
    const index = stars.findIndex((s) => s.id === starId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= stars.length) return;
    const next = [...stars];
    [next[index], next[target]] = [next[target], next[index]];
    setBusy(true);
    setError('');
    try {
      await api.reorderStarred(next.map((item) => item.id));
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: StarItem) => {
    setBusy(true);
    setError('');
    try {
      await api.unstar(item.user_question_id);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-wrap inner-page">
      <div className="section-overline">YOUR BOOKMARKS</div>
      <div className="saved-heading">
        <div>
          <h1>
            常看题库<span className="heading-period">.</span>
          </h1>
          <p>把重要的问题留在手边，复习时更从容。支持按掌握度筛选和调整顺序。</p>
        </div>
        <span className="saved-count">
          <Bookmark size={15} /> {stars.length} 道已收藏
        </span>
      </div>

      {error && (
        <div className="error-banner">
          <CircleAlert size={15} /> {error}
        </div>
      )}

      {stars.length > 0 && (
        <div className="list-toolbar">
          <span className="list-count">
            显示 <b>{visible.length}</b> / {stars.length} 题
          </span>
          <div className="list-filters">
            {FILTERS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={`filter-chip ${filter === opt.key ? 'active' : ''}`}
                onClick={() => setFilter(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="question-list saved-list">
        {visible.map((item, index) => (
          <article
            className="question-row"
            key={item.id}
            onClick={() => navigate(`/question/my/${item.user_question_id}`)}
          >
            <div className="question-number">{String(index + 1).padStart(2, '0')}</div>
            <div className="question-row-main">
              <h3>{item.title}</h3>
              <div className="question-row-meta">
                <MasteryChip status={item.mastery_status} />
                <span>{item.category_name}</span>
                {item.source_public_id != null && (
                  <>
                    <i />
                    <span className="source-badge">公共副本</span>
                  </>
                )}
              </div>
            </div>
            <div className="row-end-actions" onClick={(event) => event.stopPropagation()}>
              <button
                title={isFiltered ? '切换到「全部」后可排序' : '上移'}
                disabled={busy || isFiltered || index === 0}
                onClick={() => void move(item.id, -1)}
              >
                <ArrowUp size={14} />
              </button>
              <button
                title={isFiltered ? '切换到「全部」后可排序' : '下移'}
                disabled={busy || isFiltered || index === stars.length - 1}
                onClick={() => void move(item.id, 1)}
              >
                <ArrowDown size={14} />
              </button>
              <button title="取消收藏" disabled={busy} onClick={() => void remove(item)}>
                <Bookmark size={14} />
              </button>
            </div>
            <ChevronRight className="question-chevron" size={16} />
          </article>
        ))}
      </div>

      {stars.length === 0 ? (
        <div className="empty-state">
          <Bookmark size={24} />
          <strong>还没有收藏题目</strong>
          <span>在个人题目详情页点击「收藏」，把它留在这里。</span>
        </div>
      ) : (
        visible.length === 0 && (
          <div className="empty-state">
            <Bookmark size={24} />
            <strong>当前筛选条件下没有收藏题目</strong>
            <span>切换上方的掌握度筛选查看其他收藏。</span>
          </div>
        )
      )}
    </div>
  );
}
