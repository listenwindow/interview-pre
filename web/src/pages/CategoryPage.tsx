import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, Check, ChevronRight, CircleAlert } from 'lucide-react';
import {
  api,
  errorMessage,
  type ImportResult,
  type PublicBrief,
  type PublicCategory,
} from '../api';
import { ImportModal, Loading } from '../components/Modals';

export function CategoryPage({
  categories,
  refresh,
}: {
  categories: PublicCategory[];
  refresh: () => Promise<void>;
}) {
  const { categoryId = '' } = useParams();
  const id = Number(categoryId);
  const category = categories.find((item) => item.id === id);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [items, setItems] = useState<PublicBrief[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectMode, setSelectMode] = useState(params.get('select') === '1');
  const [selected, setSelected] = useState<number[]>([]);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    setSelected([]);
    api
      .publicQuestions(id)
      .then((list) => {
        if (live) setItems(list);
      })
      .catch((err) => {
        if (live) setError(errorMessage(err));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [id]);

  const toggle = (questionId: number) =>
    setSelected((current) =>
      current.includes(questionId)
        ? current.filter((x) => x !== questionId)
        : [...current, questionId],
    );

  const onImported = async (result: ImportResult) => {
    setImportOpen(false);
    setSelected([]);
    setSelectMode(false);
    setNotice(
      `成功导入 ${result.imported.length} 题${result.skipped_public_question_ids.length ? `，跳过 ${result.skipped_public_question_ids.length} 题（已在你的题库中）` : ''}。`,
    );
    await refresh();
  };

  return (
    <div className="page-wrap inner-page">
      <div className="breadcrumb">
        <Link to="/">题库首页</Link>
        <ChevronRight size={14} />
        <span>公共分类</span>
        <ChevronRight size={14} />
        <strong>{category?.name ?? '分类'}</strong>
      </div>

      <div className="category-page-heading">
        <div className="category-card-icon mint">
          <BookOpen size={19} />
        </div>
        <div>
          <div className="section-overline">PUBLIC COLLECTION</div>
          <h1>{category?.name ?? '公共分类'}</h1>
          <p>共 {items.length} 道题目，点击查看详情，或勾选后批量加入个人题库。</p>
        </div>
        <button
          className={`outline-button ${selectMode ? 'outline-active' : ''}`}
          onClick={() => {
            setSelectMode(!selectMode);
            setSelected([]);
          }}
        >
          <Check size={16} /> {selectMode ? '退出多选' : '多选导入'}
        </button>
      </div>

      {error && (
        <div className="error-banner">
          <CircleAlert size={15} /> {error}
        </div>
      )}
      {notice && (
        <div className="success-notice">
          <Check size={16} /> {notice}
        </div>
      )}

      {loading ? (
        <Loading label="正在读取题目…" />
      ) : (
        <div className="question-list">
          {items.map((question, index) => (
            <article
              className={`question-row ${selectMode ? 'selectable' : ''} ${selected.includes(question.id) ? 'row-selected' : ''}`}
              key={question.id}
              onClick={() =>
                selectMode ? toggle(question.id) : navigate(`/question/public/${question.id}`)
              }
            >
              {selectMode ? (
                <span className={`check-box ${selected.includes(question.id) ? 'checked' : ''}`}>
                  {selected.includes(question.id) && <Check size={13} />}
                </span>
              ) : (
                <div className="question-number">{String(index + 1).padStart(2, '0')}</div>
              )}
              <div className="question-row-main">
                <h3>{question.title}</h3>
                <div className="question-row-meta">
                  <span>{category?.name ?? '公共题库'}</span>
                </div>
              </div>
              <ChevronRight className="question-chevron" size={16} />
            </article>
          ))}
        </div>
      )}

      {!loading && items.length === 0 && (
        <div className="empty-state">
          <BookOpen size={24} />
          <strong>这个分类还没有题目</strong>
          <span>换个分类看看，或稍后再来。</span>
        </div>
      )}

      {selectMode && (
        <div className="select-bar">
          <span>
            已选 <b>{selected.length}</b> 题
          </span>
          <div>
            <button
              className="outline-button"
              onClick={() => setSelected(items.map((item) => item.id))}
            >
              全选
            </button>
            <button
              className="primary-button"
              disabled={selected.length === 0}
              onClick={() => setImportOpen(true)}
            >
              加入我的题库 <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {importOpen && (
        <ImportModal ids={selected} onClose={() => setImportOpen(false)} onDone={onImported} />
      )}
    </div>
  );
}
