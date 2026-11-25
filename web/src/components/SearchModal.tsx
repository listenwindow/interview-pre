import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, ChevronRight, CircleAlert, Folder, LoaderCircle, Search, X } from 'lucide-react';
import { api, errorMessage, type SearchResult } from '../api';
import { MasteryChip } from './StudyTools';

export function SearchModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SearchResult | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResult(null);
      setError('');
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      api
        .search(trimmed)
        .then((res) => {
          if (live) {
            setResult(res);
            setError('');
          }
        })
        .catch((err) => {
          if (live) setError(errorMessage(err));
        })
        .finally(() => {
          if (live) setLoading(false);
        });
    }, 240);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const jump = (path: string) => {
    onClose();
    navigate(path);
  };

  const totalHits = (result?.public.length ?? 0) + (result?.mine.length ?? 0);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="modal wide search-modal">
        <div className="search-modal-input">
          <Search size={17} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索公共题库或我的题库（标题 / 答案关键词）…"
          />
          {loading && <LoaderCircle className="spin" size={16} />}
          {query && (
            <button
              type="button"
              className="icon-button"
              onClick={() => setQuery('')}
              aria-label="清空"
            >
              <X size={15} />
            </button>
          )}
          <button type="button" className="icon-button" onClick={onClose} aria-label="关闭">
            <X size={17} />
          </button>
        </div>

        <div className="search-modal-body">
          {error && (
            <div className="error-banner">
              <CircleAlert size={15} /> {error}
            </div>
          )}

          {!query.trim() && (
            <div className="empty-search">
              <Search size={18} />
              <span>输入关键词快速定位知识点，支持快捷键 Ctrl+K 随时唤起</span>
            </div>
          )}

          {query.trim() && !loading && result && totalHits === 0 && (
            <div className="empty-search">
              <Search size={18} />
              <span>没有找到与「{query.trim()}」相关的题目</span>
            </div>
          )}

          {result && result.mine.length > 0 && (
            <div className="search-group">
              <div className="search-group-title">
                <Folder size={14} /> 我的题库（{result.mine.length}）
              </div>
              {result.mine.map((item) => (
                <button
                  key={`my-${item.id}`}
                  type="button"
                  className="search-hit"
                  onClick={() => jump(`/question/my/${item.id}`)}
                >
                  <div className="search-hit-main">
                    <div className="search-hit-head">
                      <strong>{item.title}</strong>
                      <MasteryChip status={item.mastery_status} />
                    </div>
                    <div className="search-hit-meta">{item.category_name}</div>
                    {item.snippet && <p className="search-hit-snippet">{item.snippet}</p>}
                  </div>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          )}

          {result && result.public.length > 0 && (
            <div className="search-group">
              <div className="search-group-title">
                <BookOpen size={14} /> 公共题库（{result.public.length}）
              </div>
              {result.public.map((item) => (
                <button
                  key={`pub-${item.id}`}
                  type="button"
                  className="search-hit"
                  onClick={() => jump(`/question/public/${item.id}`)}
                >
                  <div className="search-hit-main">
                    <strong>{item.title}</strong>
                    <div className="search-hit-meta">{item.category_name}</div>
                    {item.snippet && <p className="search-hit-snippet">{item.snippet}</p>}
                  </div>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
