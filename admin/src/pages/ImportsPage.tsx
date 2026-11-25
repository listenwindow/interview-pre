import { useState } from 'react';
import { ArrowRight, LoaderCircle, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { api, errorMessage, type Draft } from '../api';
import {
  CircleAlert,
  Empty,
  ErrorBanner,
  Notice,
  PageHeading,
  PanelTitle,
} from '../components/Common';

type EditableDraft = Draft & { _uid: string };

const makeDraftUid = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function ImportsPage() {
  const [text, setText] = useState('');
  const [items, setItems] = useState<EditableDraft[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [step, setStep] = useState<'paste' | 'preview'>('paste');

  const active = items.filter((item) => !item.is_deleted);

  const parse = async () => {
    if (!text.trim()) {
      setError('先粘贴要整理的面试题文本。');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await api.parseImport(text);
      const initial: EditableDraft[] = response.items.map((item) => ({
        ...item,
        is_deleted: false,
        _uid: makeDraftUid(),
      }));
      setItems(initial);
      setStep('preview');
      const duplicate = await api.previewImport(response.items).catch(() => null);
      if (duplicate) {
        setItems((current) =>
          current.map((item, idx) =>
            duplicate.items[idx]
              ? {
                  ...item,
                  possible_duplicate_of: duplicate.items[idx].possible_duplicate_of,
                  duplicate_title: duplicate.items[idx].duplicate_title,
                  duplicate_score: duplicate.items[idx].duplicate_score,
                }
              : item,
          ),
        );
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const patch = (uid: string, changes: Partial<Draft>) =>
    setItems((current) =>
      current.map((item) => (item._uid === uid ? { ...item, ...changes } : item)),
    );

  const commit = async () => {
    setBusy(true);
    setError('');
    try {
      const payload: Draft[] = items.map(({ _uid: _, ...rest }) => rest);
      const result = await api.commitImport(payload);
      setNotice(`成功导入 ${result.imported_count} 道题，分类和题目已写入公共题库。`);
      setItems([]);
      setText('');
      setStep('paste');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeading
        eyebrow="PASTE · PREVIEW · COMMIT"
        title="批量导入"
        subtitle="粘贴整段文本，让模型帮你分段拆成题目；检查并修改后再确认入库。"
      />
      <ErrorBanner message={error} />
      <Notice message={notice} onClose={() => setNotice('')} />

      {step === 'paste' ? (
        <div className="import-layout">
          <section className="panel paste-panel">
            <PanelTitle
              title="粘贴面试题文本"
              subtitle="支持普通文本、问答标记和 Markdown；上限 200000 字符（自动分段解析）。"
            />
            <textarea
              className="paste-textarea"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={
                '把一大段面试题和答案粘贴到这里…\n\n例如：\nQ: 什么是闭包？\nA: 闭包是函数和词法作用域的组合。\n\nQ: Flex 和 Grid 有什么区别？\nA: Flex 适合一维布局，Grid 适合二维布局。'
              }
            />
            <div className="paste-footer">
              <span>{text.length.toLocaleString()} / 200,000 字符</span>
              <button
                className="button primary"
                disabled={loading || !text.trim()}
                onClick={() => void parse()}
              >
                {loading ? (
                  <>
                    <LoaderCircle className="spin" size={15} /> 正在解析整段文本…
                  </>
                ) : (
                  <>
                    <Sparkles size={15} /> 解析并查看草稿
                  </>
                )}
              </button>
            </div>
          </section>

          <aside className="panel import-guide">
            <span className="guide-icon">
              <Sparkles size={19} />
            </span>
            <div className="eyebrow-small">HOW IT WORKS</div>
            <h3>先整理，再入库。</h3>
            <div className="guide-step">
              <b>01</b>
              <span>
                <strong>粘贴全部内容</strong>
                <small>一次提交整段题目，不需要上传文件。</small>
              </span>
            </div>
            <div className="guide-step">
              <b>02</b>
              <span>
                <strong>模型分段拆解</strong>
                <small>超长文本按段落自动分批解析，防止截断。</small>
              </span>
            </div>
            <div className="guide-step">
              <b>03</b>
              <span>
                <strong>检查后确认</strong>
                <small>可修改或软删除；只有确认才写进公共题库。</small>
              </span>
            </div>
            <div className="guide-foot">
              <ShieldCheck size={14} /> 取消预览不会改动题库
            </div>
          </aside>
        </div>
      ) : (
        <section className="panel import-preview">
          <div className="preview-header">
            <div>
              <div className="eyebrow-small">REVIEW BEFORE IMPORT</div>
              <h2>
                题目预览 <span>{active.length}</span>
              </h2>
              <p>改动只在当前浏览器预览中；软删除项不会写入数据库。</p>
            </div>
            <div className="preview-buttons">
              <button
                className="button secondary"
                onClick={() => {
                  setStep('paste');
                  setError('');
                }}
              >
                返回修改原文
              </button>
              <button
                className="button primary"
                disabled={!active.length || busy}
                onClick={() => void commit()}
              >
                {busy ? (
                  '正在导入…'
                ) : (
                  <>
                    确认导入 {active.length} 道 <ArrowRight size={15} />
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="preview-list">
            {items.map((item, index) => (
              <article
                className={`draft-card ${item.is_deleted ? 'draft-deleted' : ''}`}
                key={item._uid}
              >
                <div className="draft-index">{String(index + 1).padStart(2, '0')}</div>
                <div className="draft-fields">
                  <label>
                    分类
                    <input
                      value={item.category_name}
                      disabled={item.is_deleted}
                      onChange={(event) => patch(item._uid, { category_name: event.target.value })}
                    />
                  </label>
                  <label>
                    题目标题
                    <input
                      value={item.title}
                      disabled={item.is_deleted}
                      onChange={(event) => patch(item._uid, { title: event.target.value })}
                    />
                  </label>
                  <label>
                    答案内容
                    <textarea
                      rows={4}
                      value={item.answer_md}
                      disabled={item.is_deleted}
                      onChange={(event) => patch(item._uid, { answer_md: event.target.value })}
                    />
                  </label>
                  {item.possible_duplicate_of && (
                    <div className="duplicate-hint">
                      <CircleAlert size={14} />
                      <span>
                        可能与公共题 <b>#{item.possible_duplicate_of}</b>「{item.duplicate_title}
                        」重复（相似度 {Math.round((item.duplicate_score || 0) * 100)}
                        %）。请确认是否仍要导入。
                      </span>
                    </div>
                  )}
                </div>
                <button
                  className={`draft-delete ${item.is_deleted ? 'restore' : ''}`}
                  onClick={() => patch(item._uid, { is_deleted: !item.is_deleted })}
                >
                  {item.is_deleted ? (
                    '恢复'
                  ) : (
                    <>
                      <Trash2 size={15} /> 删除
                    </>
                  )}
                </button>
              </article>
            ))}
          </div>

          {!items.length && <Empty label="没有题目草稿" detail="返回粘贴文本重新解析。" />}
        </section>
      )}
    </div>
  );
}
