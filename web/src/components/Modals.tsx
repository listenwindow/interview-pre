import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Check, CircleAlert, LoaderCircle, Send, X } from 'lucide-react';
import {
  api,
  errorMessage,
  type ImportResult,
  type MyCategory,
  type PublicCategory,
  type PublicDetail,
} from '../api';
import { MarkdownView } from './MarkdownView';

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className={`modal ${wide ? 'wide' : ''}`}>
        <header>
          <h2>{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="关闭">
            <X size={17} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="loading-state">
      <LoaderCircle className="spin" size={20} />
      <span>{label}</span>
    </div>
  );
}

export function ImportModal({
  ids,
  onClose,
  onDone,
}: {
  ids: number[];
  onClose: () => void;
  onDone: (result: ImportResult) => Promise<void>;
}) {
  const [categories, setCategories] = useState<MyCategory[]>([]);
  const [target, setTarget] = useState<string>('auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .myCategories()
      .then(setCategories)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await api.importQuestions(ids, target === 'auto' ? null : Number(target));
      await onDone(result);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={`加入我的题库（${ids.length} 题）`} onClose={onClose}>
      <div className="modal-form">
        <label className="form-field">
          目标分类
          <select value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="auto">自动创建 / 复用同名分类</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </label>
        <p className="form-note">导入后可在「我的题库」自由编辑；重复导入的题目会自动跳过。</p>
        {error && (
          <div className="error-banner">
            <CircleAlert size={15} /> {error}
          </div>
        )}
        <div className="modal-actions">
          <button className="outline-button" onClick={onClose}>
            取消
          </button>
          <button className="primary-button" disabled={busy} onClick={() => void submit()}>
            {busy ? (
              <>
                <LoaderCircle className="spin" size={15} /> 导入中…
              </>
            ) : (
              <>
                确认导入 <ArrowRight size={15} />
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function ReviewModal({
  mode,
  target,
  categories,
  initialTitle = '',
  initialAnswer = '',
  onClose,
  onDone,
}: {
  mode: 'new' | 'edit';
  target?: PublicDetail;
  categories: PublicCategory[];
  initialTitle?: string;
  initialAnswer?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(initialTitle || target?.title || '');
  const [answer, setAnswer] = useState(initialAnswer || target?.answer_md || '');
  const [categoryId, setCategoryId] = useState<string>(
    categories[0] ? String(categories[0].id) : '',
  );
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.createReview(
        mode === 'new'
          ? {
              type: 'new_question',
              suggested_category_id: Number(categoryId),
              proposed_title: title.trim(),
              proposed_answer_md: answer.trim(),
              reason: reason.trim(),
            }
          : {
              type: 'edit_question',
              target_question_id: target!.id,
              proposed_title: title.trim(),
              proposed_answer_md: answer.trim(),
              reason: reason.trim(),
            },
      );
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={mode === 'new' ? '申请收录到公共题库' : '投稿改进'} onClose={onClose} wide>
      <form className="modal-form" onSubmit={submit}>
        {mode === 'new' ? (
          <label className="form-field">
            公共分类
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              required
            >
              {categories.length === 0 && <option value="">公共题库还没有分类</option>}
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="form-static">
            <small>目标公共题</small>
            <b>
              #{target?.id} {target?.title}
            </b>
          </div>
        )}
        <label className="form-field">
          标题
          <input
            maxLength={500}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
          />
        </label>
        <label className="form-field">
          答案（Markdown）
          <textarea
            rows={8}
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            required
          />
        </label>
        <label className="form-field">
          投稿理由
          <textarea
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="说明这道题的价值或改进点…"
            required
          />
        </label>
        {error && (
          <div className="error-banner">
            <CircleAlert size={15} /> {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            取消
          </button>
          <button
            className="primary-button"
            type="submit"
            disabled={busy || (mode === 'new' && !categoryId)}
          >
            {busy ? (
              '提交中…'
            ) : (
              <>
                提交投稿 <Send size={14} />
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function QuestionEditorModal({
  initial,
  categories,
  initialCategoryId,
  onClose,
  onSave,
}: {
  initial?: { title: string; answer_md: string };
  categories: MyCategory[];
  initialCategoryId: number;
  onClose: () => void;
  onSave: (title: string, answer: string, categoryId: number) => Promise<void>;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [answer, setAnswer] = useState(initial?.answer_md ?? '');
  const [categoryId, setCategoryId] = useState<number>(initialCategoryId);
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave(title.trim(), answer, categoryId);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={initial ? '编辑题目' : '新建题目'} onClose={onClose} wide>
      <form className="modal-form" onSubmit={submit}>
        {categories.length > 0 && (
          <label className="form-field">
            所属分类
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(Number(event.target.value))}
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="form-field">
          题目标题
          <input
            autoFocus
            maxLength={500}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="输入面试题"
            required
          />
        </label>
        <div className="editor-tabs">
          <button
            type="button"
            className={tab === 'edit' ? 'active' : ''}
            onClick={() => setTab('edit')}
          >
            编辑
          </button>
          <button
            type="button"
            className={tab === 'preview' ? 'active' : ''}
            onClick={() => setTab('preview')}
          >
            预览
          </button>
        </div>
        {tab === 'edit' ? (
          <label className="form-field">
            答案（支持 Markdown / GFM 表格与代码块）
            <textarea
              rows={10}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              placeholder="整理你的思路、关键词或 Markdown 答案…"
              required
            />
          </label>
        ) : (
          <div className="md-preview answer-content">
            {answer.trim() ? (
              <MarkdownView content={answer} />
            ) : (
              <span className="preview-empty">还没有内容</span>
            )}
          </div>
        )}
        {error && (
          <div className="error-banner">
            <CircleAlert size={15} /> {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            取消
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? (
              '保存中…'
            ) : (
              <>
                保存题目 <Check size={15} />
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ChangePasswordModal({
  onClose,
  onChanged,
}: {
  onClose: () => void;
  onChanged: () => void;
}) {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 8) {
      setError('新密码至少需要 8 位。');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致。');
      return;
    }
    if (newPassword === oldPassword) {
      setError('新密码不能与当前密码相同。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.changePassword(oldPassword, newPassword);
      onChanged();
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg === 'Current password is incorrect' ? '当前密码不正确，请重试。' : msg);
      setBusy(false);
    }
  };

  return (
    <Modal title="修改密码" onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        <label className="form-field">
          当前密码
          <input
            type="password"
            autoComplete="current-password"
            value={oldPassword}
            onChange={(e) => setOldPassword(e.target.value)}
            required
          />
        </label>
        <label className="form-field">
          新密码
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            placeholder="至少 8 位"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
        </label>
        <label className="form-field">
          确认新密码
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            placeholder="再次输入新密码"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
        </label>
        <p className="form-note">
          修改成功后，当前及其他设备的登录会话将立即失效，需要使用新密码重新登录。
        </p>
        {error && (
          <div className="error-banner">
            <CircleAlert size={15} /> {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            取消
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? '提交中…' : '确认修改'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
