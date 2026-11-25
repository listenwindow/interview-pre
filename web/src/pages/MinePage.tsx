import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronRight,
  CircleAlert,
  Folder,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { api, errorMessage, type MyCategory, type MyQuestion, type MyQuestionBrief } from '../api';
import { Loading, Modal, QuestionEditorModal } from '../components/Modals';
import { MasteryChip } from '../components/StudyTools';

type MasteryFilter = 'all' | 'unmastered' | 'unfamiliar' | 'fuzzy' | 'mastered';

const FILTER_OPTIONS: { key: MasteryFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'unmastered', label: '只看未掌握' },
  { key: 'unfamiliar', label: '生疏' },
  { key: 'fuzzy', label: '模糊' },
  { key: 'mastered', label: '已掌握' },
];

export function MinePage({ refresh }: { refresh: () => Promise<void> }) {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<MyCategory[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [questions, setQuestions] = useState<MyQuestionBrief[]>([]);
  const [masteryFilter, setMasteryFilter] = useState<MasteryFilter>('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [categoryModal, setCategoryModal] = useState<{
    mode: 'create' | 'edit';
    item?: MyCategory;
  } | null>(null);
  const [categoryName, setCategoryName] = useState('');
  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; item?: MyQuestion } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'category' | 'question';
    id: number;
    name: string;
  } | null>(null);

  const load = async (categoryId = selected) => {
    setLoading(true);
    setError('');
    try {
      const cats = await api.myCategories();
      setCategories(cats);
      const useId =
        categoryId != null && cats.some((cat) => cat.id === categoryId)
          ? categoryId
          : (cats[0]?.id ?? null);
      setSelected(useId);
      setQuestions(useId == null ? [] : await api.myQuestions(useId));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(null);
  }, []);

  const visibleQuestions = questions.filter((item) => {
    if (masteryFilter === 'all') return true;
    if (masteryFilter === 'unmastered') return item.mastery_status !== 'mastered';
    return item.mastery_status === masteryFilter;
  });

  const isFiltered = masteryFilter !== 'all';

  const saveCategory = async (event: FormEvent) => {
    event.preventDefault();
    if (!categoryName.trim()) return;
    setError('');
    try {
      if (categoryModal?.mode === 'create') {
        const created = await api.createMyCategory(categoryName.trim());
        await load(created.id);
        setNotice('分类已创建');
      } else if (categoryModal?.item) {
        await api.renameMyCategory(categoryModal.item.id, categoryName.trim());
        await load(categoryModal.item.id);
        setNotice('分类已重命名');
      }
      setCategoryModal(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const moveCategory = async (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    [next[index], next[target]] = [next[target], next[index]];
    setBusy(true);
    setError('');
    try {
      setCategories(await api.reorderMyCategories(next.map((c) => c.id)));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const moveQuestion = async (questionId: number, delta: number) => {
    if (selected == null || isFiltered) return;
    const index = questions.findIndex((q) => q.id === questionId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[index], next[target]] = [next[target], next[index]];
    setBusy(true);
    setError('');
    try {
      setQuestions(
        await api.reorderMyQuestions(
          selected,
          next.map((q) => q.id),
        ),
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const openEditQuestion = async (item: MyQuestionBrief) => {
    setBusy(true);
    setError('');
    try {
      const full = await api.myQuestion(item.id);
      setEditor({ mode: 'edit', item: full });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const saveQuestion = async (title: string, answer: string, categoryId: number) => {
    if (editor?.mode === 'create') {
      await api.createMyQuestion({ category_id: categoryId, title, answer_md: answer });
    } else if (editor?.item) {
      await api.updateMyQuestion(editor.item.id, {
        category_id: categoryId,
        title,
        answer_md: answer,
      });
    }
    await load(categoryId);
    await refresh();
    setNotice(editor?.mode === 'create' ? '题目已创建' : '题目已更新');
    setEditor(null);
  };

  const performDelete = async () => {
    if (!confirmDelete) return;
    setError('');
    try {
      if (confirmDelete.kind === 'category') {
        await api.deleteMyCategory(confirmDelete.id);
        await load(null);
        setNotice('分类已删除');
      } else {
        await api.deleteMyQuestion(confirmDelete.id);
        await load(selected);
        await refresh();
        setNotice('题目已删除');
      }
      setConfirmDelete(null);
    } catch (err) {
      setError(errorMessage(err));
      setConfirmDelete(null);
    }
  };

  return (
    <div className="page-wrap inner-page">
      <div className="section-overline">YOUR PERSONAL SPACE</div>
      <div className="saved-heading">
        <div>
          <h1>
            我的题库<span className="heading-period">.</span>
          </h1>
          <p>私有题库，支持排序、跨分类移动与掌握度筛选；你改过的公共副本会自动保留个人内容。</p>
        </div>
        <button
          className="primary-button"
          onClick={() => {
            setCategoryName('');
            setCategoryModal({ mode: 'create' });
          }}
        >
          <Plus size={16} /> 新建分类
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
        <Loading label="正在读取我的题库…" />
      ) : (
        <div className="mine-layout">
          <section className="mine-cats">
            <div className="mine-panel-head">
              <span>我的分类</span>
              <b>{categories.length}</b>
            </div>
            {categories.map((item, index) => (
              <div
                key={item.id}
                className={`mine-cat-row ${selected === item.id ? 'selected' : ''}`}
              >
                <button
                  className="mine-cat-select"
                  onClick={() => {
                    setSelected(item.id);
                    void load(item.id);
                  }}
                >
                  <Folder size={15} />
                  <span>{item.name}</span>
                  {item.name_exists && <em title="存在同名分类">同名</em>}
                </button>
                <div className="mine-cat-actions">
                  <button
                    title="上移"
                    disabled={busy || index === 0}
                    onClick={() => void moveCategory(index, -1)}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    title="下移"
                    disabled={busy || index === categories.length - 1}
                    onClick={() => void moveCategory(index, 1)}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    title="重命名"
                    onClick={() => {
                      setCategoryName(item.name);
                      setCategoryModal({ mode: 'edit', item });
                    }}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    title="删除分类"
                    onClick={() =>
                      setConfirmDelete({ kind: 'category', id: item.id, name: item.name })
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
            {categories.length === 0 && (
              <div className="mine-empty-cat">
                还没有分类，先新建一个，或去「选题导入」挑几道公共题。
              </div>
            )}
          </section>

          <section className="mine-questions">
            <div className="mine-panel-head">
              <span>{categories.find((cat) => cat.id === selected)?.name ?? '题目'}</span>
              <button
                className="outline-button"
                disabled={selected == null}
                onClick={() => setEditor({ mode: 'create' })}
              >
                <Plus size={14} /> 新建题目
              </button>
            </div>

            {selected != null && questions.length > 0 && (
              <div className="list-toolbar">
                <span className="list-count">
                  显示 <b>{visibleQuestions.length}</b> / {questions.length} 题
                </span>
                <div className="list-filters">
                  {FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={`filter-chip ${masteryFilter === opt.key ? 'active' : ''}`}
                      onClick={() => setMasteryFilter(opt.key)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selected == null ? (
              <div className="empty-state">
                <Folder size={22} />
                <strong>先创建一个分类</strong>
                <span>题目需要放在分类里。</span>
              </div>
            ) : questions.length === 0 ? (
              <div className="empty-state">
                <BookOpen size={22} />
                <strong>这个分类还没有题目</strong>
                <span>新建题目，或从公共题库导入。</span>
              </div>
            ) : visibleQuestions.length === 0 ? (
              <div className="empty-state">
                <Check size={22} />
                <strong>当前筛选条件下没有题目</strong>
                <span>切换上方的掌握度筛选查看其他题目。</span>
              </div>
            ) : (
              <div className="question-list">
                {visibleQuestions.map((question, index) => {
                  const hasUpdate =
                    question.source_public_id != null &&
                    question.public_version != null &&
                    question.source_version != null &&
                    question.public_version > question.source_version;
                  return (
                    <article
                      className="question-row"
                      key={question.id}
                      onClick={() => navigate(`/question/my/${question.id}`)}
                    >
                      <div className="question-number">{String(index + 1).padStart(2, '0')}</div>
                      <div className="question-row-main">
                        <h3>{question.title}</h3>
                        <div className="question-row-meta">
                          <MasteryChip status={question.mastery_status} />
                          {question.source_public_id != null ? (
                            <span className="source-badge">
                              {question.is_customized
                                ? '公共副本 · 已自定义'
                                : '公共副本 · 自动同步'}
                            </span>
                          ) : (
                            <span>自建题目</span>
                          )}
                          {hasUpdate && (
                            <span className="update-badge">
                              公共题已更新至 v{question.public_version}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="row-end-actions" onClick={(event) => event.stopPropagation()}>
                        <button
                          title={isFiltered ? '切换到「全部」后可排序' : '上移'}
                          disabled={busy || isFiltered || index === 0}
                          onClick={() => void moveQuestion(question.id, -1)}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          title={isFiltered ? '切换到「全部」后可排序' : '下移'}
                          disabled={busy || isFiltered || index === questions.length - 1}
                          onClick={() => void moveQuestion(question.id, 1)}
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          title="编辑 / 移动分类"
                          disabled={busy}
                          onClick={() => void openEditQuestion(question)}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          title="删除"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'question',
                              id: question.id,
                              name: question.title,
                            })
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <ChevronRight className="question-chevron" size={16} />
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {categoryModal && (
        <Modal
          title={categoryModal.mode === 'create' ? '新建分类' : '重命名分类'}
          onClose={() => setCategoryModal(null)}
        >
          <form className="modal-form" onSubmit={saveCategory}>
            <label className="form-field">
              分类名称
              <input
                autoFocus
                maxLength={255}
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                placeholder="例如：React 高频题"
                required
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="outline-button"
                onClick={() => setCategoryModal(null)}
              >
                取消
              </button>
              <button className="primary-button" type="submit">
                保存
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editor && selected != null && (
        <QuestionEditorModal
          initial={editor.item}
          categories={categories}
          initialCategoryId={editor.item?.category_id ?? selected}
          onClose={() => setEditor(null)}
          onSave={saveQuestion}
        />
      )}

      {confirmDelete && (
        <Modal
          title={confirmDelete.kind === 'category' ? '删除分类' : '删除题目'}
          onClose={() => setConfirmDelete(null)}
        >
          <div className="modal-form">
            <p className="confirm-text">
              确定删除{confirmDelete.kind === 'category' ? '分类' : '题目'}「{confirmDelete.name}
              」？
              {confirmDelete.kind === 'category'
                ? '分类下还有题目时不能删除。'
                : '收藏也会一并移除，此操作不可恢复。'}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="outline-button"
                onClick={() => setConfirmDelete(null)}
              >
                取消
              </button>
              <button type="button" className="danger-button" onClick={() => void performDelete()}>
                <Trash2 size={15} /> 确认删除
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
