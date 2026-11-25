import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUpDown,
  FolderOpen,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { api, errorMessage, type Category, type Question } from '../api';
import {
  Empty,
  ErrorBanner,
  FileCode,
  Loading,
  Modal,
  Notice,
  PageHeading,
  PanelTitle,
} from '../components/Common';
import { MarkdownView } from '../components/MarkdownView';

export function BankPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [categoryModal, setCategoryModal] = useState<{
    mode: 'create' | 'edit';
    item?: Category;
  } | null>(null);
  const [questionModal, setQuestionModal] = useState<{
    mode: 'create' | 'edit';
    item?: Question;
  } | null>(null);
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('edit');
  const [categoryName, setCategoryName] = useState('');
  const [questionForm, setQuestionForm] = useState({ title: '', answer_md: '' });
  const [search, setSearch] = useState('');

  const load = async (categoryId = selected) => {
    setLoading(true);
    setError('');
    try {
      const cats = await api.categories();
      setCategories(cats);
      const useId =
        categoryId != null && cats.some((cat) => cat.id === categoryId)
          ? categoryId
          : (cats[0]?.id ?? null);
      setSelected(useId);
      setQuestions(useId == null ? [] : await api.questions(useId));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(null);
  }, []);

  const isFiltering = search.trim().length > 0;
  const visible = questions.filter((item) =>
    item.title.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const openCategory = (mode: 'create' | 'edit', item?: Category) => {
    setCategoryName(item?.name ?? '');
    setCategoryModal({ mode, item });
  };

  const saveCategory = async (event: FormEvent) => {
    event.preventDefault();
    if (!categoryName.trim()) return;
    setBusy(true);
    setError('');
    try {
      if (categoryModal?.mode === 'create') {
        const created = await api.createCategory(categoryName.trim());
        await load(created.id);
        setNotice('分类已创建');
      } else if (categoryModal?.item) {
        await api.updateCategory(categoryModal.item.id, categoryName.trim());
        await load(categoryModal.item.id);
        setNotice('分类名称已更新');
      }
      setCategoryModal(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const removeCategory = async (item: Category) => {
    if (!window.confirm(`确定删除分类“${item.name}”？空分类才可以删除。`)) return;
    setBusy(true);
    setError('');
    try {
      await api.deleteCategory(item.id);
      await load(null);
      setNotice('分类已删除');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const moveCategory = async (index: number, delta: number) => {
    const next = [...categories];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setBusy(true);
    try {
      await api.reorderCategories(next.map((x) => x.id));
      await load(selected);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const openQuestion = (mode: 'create' | 'edit', item?: Question) => {
    setQuestionForm({ title: item?.title ?? '', answer_md: item?.answer_md ?? '' });
    setEditorTab('edit');
    setQuestionModal({ mode, item });
  };

  const saveQuestion = async (event: FormEvent) => {
    event.preventDefault();
    if (selected == null) return;
    setBusy(true);
    setError('');
    try {
      const payload = {
        category_id: selected,
        title: questionForm.title.trim(),
        answer_md: questionForm.answer_md.trim(),
      };
      if (questionModal?.mode === 'create') await api.createQuestion(payload);
      else if (questionModal?.item) await api.updateQuestion(questionModal.item.id, payload);
      await load(selected);
      setQuestionModal(null);
      setNotice(questionModal?.mode === 'create' ? '题目已创建' : '题目已更新');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const removeQuestion = async (item: Question) => {
    if (!window.confirm(`确定删除题目“${item.title}”？`)) return;
    setBusy(true);
    setError('');
    try {
      await api.deleteQuestion(item.id);
      await load(selected);
      setNotice('题目已删除');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const moveQuestion = async (questionId: number, delta: number) => {
    if (isFiltering || selected == null) return;
    const index = questions.findIndex((q) => q.id === questionId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[index], next[target]] = [next[target], next[index]];
    setBusy(true);
    try {
      await api.reorderQuestions(
        selected,
        next.map((x) => x.id),
      );
      await load(selected);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeading
        eyebrow="PUBLIC KNOWLEDGE BASE"
        title="公共题库"
        subtitle="维护公共分类与题目内容，变更会同步到未自定义的个人副本。"
        action={
          <button className="button primary" onClick={() => openCategory('create')}>
            <Plus size={16} /> 新建分类
          </button>
        }
      />
      <ErrorBanner message={error} />
      <Notice message={notice} onClose={() => setNotice('')} />

      <div className="bank-layout">
        <section className="panel category-panel">
          <PanelTitle
            title="题库分类"
            subtitle={`${categories.length} 个分类`}
            action={
              <button className="icon-only" title="刷新" onClick={() => void load(null)}>
                <RefreshCw size={15} />
              </button>
            }
          />
          {loading ? (
            <Loading label="正在读取分类…" />
          ) : categories.length === 0 ? (
            <Empty label="还没有分类" detail="先创建一个公共分类。" />
          ) : (
            <div className="category-list">
              {categories.map((item, index) => (
                <div
                  key={item.id}
                  className={`category-admin-row ${selected === item.id ? 'selected' : ''}`}
                >
                  <button
                    className="category-select"
                    onClick={() => {
                      setSelected(item.id);
                      void load(item.id);
                    }}
                  >
                    <span className="category-row-icon">
                      <FolderOpen size={17} />
                    </span>
                    <span className="category-row-name">{item.name}</span>
                    <span className="row-count">
                      {selected === item.id ? questions.length : '·'}
                    </span>
                  </button>
                  <div className="row-actions">
                    <button
                      title="上移"
                      disabled={!index || busy}
                      onClick={() => void moveCategory(index, -1)}
                    >
                      <ArrowUpDown size={13} />
                    </button>
                    <button
                      title="下移"
                      disabled={index === categories.length - 1 || busy}
                      onClick={() => void moveCategory(index, 1)}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button title="重命名" onClick={() => openCategory('edit', item)}>
                      <Settings size={14} />
                    </button>
                    <button
                      className="danger-action"
                      title="删除空分类"
                      onClick={() => void removeCategory(item)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="category-panel-foot">
            <span>
              <span className="mini-online" /> 排序变化即时保存
            </span>
            <span>点击分类管理题目</span>
          </div>
        </section>

        <section className="panel questions-panel">
          <PanelTitle
            title={
              selected == null
                ? '分类题目'
                : (categories.find((item) => item.id === selected)?.name ?? '分类题目')
            }
            subtitle={selected == null ? '先选择或新建一个分类' : `${questions.length} 道题目`}
            action={
              <div className="question-heading-actions">
                <label className="table-search">
                  <Search size={14} />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="搜索标题"
                  />
                </label>
                <button
                  className="button secondary small"
                  disabled={selected == null}
                  onClick={() => openQuestion('create')}
                >
                  <Plus size={15} /> 添加题目
                </button>
              </div>
            }
          />
          {loading ? (
            <Loading label="正在读取题目…" />
          ) : selected == null ? (
            <Empty label="请选择一个分类" detail="选择左侧分类查看题目，或先创建分类。" />
          ) : visible.length === 0 ? (
            <Empty
              label={search ? '没有匹配题目' : '这个分类还没有题目'}
              detail={search ? '试试其他关键词。' : '添加第一道面试题开始整理。'}
            />
          ) : (
            <div className="question-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>题目标题</th>
                    <th>版本</th>
                    <th>排序</th>
                    <th className="align-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item, index) => (
                    <tr key={item.id}>
                      <td>
                        <button className="table-title" onClick={() => openQuestion('edit', item)}>
                          {item.title}
                        </button>
                        <small className="table-answer-preview">
                          {item.answer_md.slice(0, 76)}
                          {item.answer_md.length > 76 ? '…' : ''}
                        </small>
                      </td>
                      <td>
                        <span className="version-pill">v{item.version}</span>
                      </td>
                      <td>
                        <span className="sort-number">{item.sort_order + 1}</span>
                      </td>
                      <td>
                        <div className="table-actions">
                          <button
                            title={isFiltering ? '清空搜索后可调整排序' : '上移'}
                            disabled={isFiltering || !index || busy}
                            onClick={() => void moveQuestion(item.id, -1)}
                          >
                            <ArrowUpDown size={14} />
                          </button>
                          <button
                            title={isFiltering ? '清空搜索后可调整排序' : '下移'}
                            disabled={isFiltering || index === questions.length - 1 || busy}
                            onClick={() => void moveQuestion(item.id, 1)}
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button title="编辑" onClick={() => openQuestion('edit', item)}>
                            <Settings size={15} />
                          </button>
                          <button
                            className="danger-action"
                            title="删除"
                            onClick={() => void removeQuestion(item)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {categoryModal && (
        <Modal
          title={categoryModal.mode === 'create' ? '新建公共分类' : '重命名分类'}
          onClose={() => setCategoryModal(null)}
        >
          <form className="modal-form" onSubmit={saveCategory}>
            <label>
              分类名称
              <input
                autoFocus
                maxLength={255}
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                placeholder="例如：浏览器与网络"
                required
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setCategoryModal(null)}
              >
                取消
              </button>
              <button className="button primary" disabled={busy}>
                {busy ? '保存中…' : '保存'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {questionModal && (
        <Modal
          title={questionModal.mode === 'create' ? '添加题目' : '编辑题目'}
          onClose={() => setQuestionModal(null)}
          wide
        >
          <form className="modal-form" onSubmit={saveQuestion}>
            <label>
              题目标题
              <input
                autoFocus
                maxLength={500}
                value={questionForm.title}
                onChange={(event) =>
                  setQuestionForm({ ...questionForm, title: event.target.value })
                }
                placeholder="输入面试题标题"
                required
              />
            </label>
            <div className="admin-editor-tabs">
              <button
                type="button"
                className={editorTab === 'edit' ? 'active' : ''}
                onClick={() => setEditorTab('edit')}
              >
                编辑 Markdown
              </button>
              <button
                type="button"
                className={editorTab === 'preview' ? 'active' : ''}
                onClick={() => setEditorTab('preview')}
              >
                渲染预览
              </button>
            </div>
            {editorTab === 'edit' ? (
              <label>
                答案内容 <span className="label-hint">支持 GFM 表格、代码块与列表</span>
                <textarea
                  rows={10}
                  value={questionForm.answer_md}
                  onChange={(event) =>
                    setQuestionForm({ ...questionForm, answer_md: event.target.value })
                  }
                  placeholder="整理要点、步骤和示例代码…"
                  required
                />
              </label>
            ) : (
              <div className="admin-md-preview">
                {questionForm.answer_md.trim() ? (
                  <MarkdownView content={questionForm.answer_md} />
                ) : (
                  <span className="muted-cell">暂无内容可预览</span>
                )}
              </div>
            )}
            <div className="modal-help">
              <FileCode size={15} /> Markdown
              会原样保存；答案变更会递增题目版本并同步未自定义的关联个人副本。
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setQuestionModal(null)}
              >
                取消
              </button>
              <button className="button primary" disabled={busy}>
                {busy ? '保存中…' : '保存题目'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
