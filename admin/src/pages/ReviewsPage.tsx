import { useEffect, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import {
  api,
  errorMessage,
  type Category,
  type PublicQuestionDetail,
  type ReviewRequest,
} from '../api';
import {
  Empty,
  ErrorBanner,
  Loading,
  Modal,
  Notice,
  PageHeading,
  PanelTitle,
} from '../components/Common';
import { MarkdownView } from '../components/MarkdownView';

export function ReviewsPage({ onReviewsChanged }: { onReviewsChanged?: () => void }) {
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [reviews, setReviews] = useState<ReviewRequest[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [detail, setDetail] = useState<ReviewRequest | null>(null);
  const [current, setCurrent] = useState<PublicQuestionDetail | null>(null);
  const [renderMd, setRenderMd] = useState(true);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');

  const load = async (status = filter) => {
    setLoading(true);
    setError('');
    try {
      const [rows, cats] = await Promise.all([api.reviews(status), api.categories()]);
      setReviews(rows);
      setCategories(cats);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(filter);
  }, [filter]);

  const openDetail = async (item: ReviewRequest) => {
    setDetail(item);
    setCurrent(null);
    setRejecting(false);
    setNote('');
    if (item.type === 'edit_question' && item.target_question_id != null) {
      try {
        setCurrent(await api.publicQuestion(item.target_question_id));
      } catch {
        setCurrent(null);
      }
    }
  };

  const approve = async () => {
    if (!detail) return;
    setBusy(true);
    setError('');
    try {
      await api.approveReview(detail.id);
      setNotice('已通过投稿，公共题库已更新。');
      setDetail(null);
      await load();
      onReviewsChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    if (!detail) return;
    if (!note.trim()) {
      setError('驳回时必须填写管理员备注。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.rejectReview(detail.id, note.trim());
      setNotice('已驳回投稿，申请人可以看到备注。');
      setDetail(null);
      await load();
      onReviewsChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const categoryName = (id: number | null) =>
    categories.find((cat) => cat.id === id)?.name ?? (id == null ? '—' : `#${id}（已删除）`);
  const statusLabel = { pending: '待审核', approved: '已通过', rejected: '已驳回' } as const;
  const tabs: { key: typeof filter; label: string }[] = [
    { key: 'pending', label: '待审核' },
    { key: 'approved', label: '已通过' },
    { key: 'rejected', label: '已驳回' },
    { key: 'all', label: '全部' },
  ];

  return (
    <div className="page">
      <PageHeading
        eyebrow="REVIEW CENTER"
        title="审核中心"
        subtitle="处理用户向公共题库的投稿：新题收录与内容改进。通过后自动入库并同步未自定义的个人副本。"
      />
      <ErrorBanner message={error} />
      <Notice message={notice} onClose={() => setNotice('')} />

      <section className="panel">
        <PanelTitle
          title="投稿列表"
          subtitle={`${reviews.length} 条记录`}
          action={
            <div className="users-tools">
              <div className="review-tabs">
                {tabs.map((tab) => (
                  <button
                    key={tab.key}
                    className={`review-tab ${filter === tab.key ? 'active' : ''}`}
                    onClick={() => setFilter(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button className="icon-only" onClick={() => void load()} title="刷新">
                <RefreshCw size={15} />
              </button>
            </div>
          }
        />

        {loading ? (
          <Loading label="正在读取投稿…" />
        ) : reviews.length === 0 ? (
          <Empty
            label="没有符合条件的投稿"
            detail={filter === 'pending' ? '当前没有待审核的投稿。' : '试试切换状态筛选。'}
          />
        ) : (
          <div className="question-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>投稿标题</th>
                  <th>类型</th>
                  <th>申请人</th>
                  <th>状态</th>
                  <th>提交时间</th>
                  <th className="align-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {reviews.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <button className="table-title" onClick={() => void openDetail(item)}>
                        {item.proposed_title}
                      </button>
                      <small className="table-answer-preview">
                        {item.reason.slice(0, 60)}
                        {item.reason.length > 60 ? '…' : ''}
                      </small>
                    </td>
                    <td>
                      <span className={`type-pill ${item.type}`}>
                        {item.type === 'new_question' ? '新题收录' : '内容改进'}
                      </span>
                    </td>
                    <td>
                      <div className="user-cell">
                        <span className="user-avatar">
                          {item.username.slice(0, 1).toUpperCase()}
                        </span>
                        <b>{item.username}</b>
                      </div>
                    </td>
                    <td>
                      <span className={`status-pill ${item.status}`}>
                        <i />
                        {statusLabel[item.status]}
                      </span>
                    </td>
                    <td className="muted-cell">
                      {new Date(item.created_at).toLocaleString('zh-CN', { hour12: false })}
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          className="button secondary tiny"
                          onClick={() => void openDetail(item)}
                        >
                          查看{item.status === 'pending' ? ' / 审核' : ''}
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

      {detail && (
        <Modal
          title={detail.status === 'pending' ? '审核投稿' : '投稿详情'}
          onClose={() => setDetail(null)}
          wide
        >
          <div className="review-detail">
            <div className="review-meta-grid">
              <div>
                <small>申请人</small>
                <b>{detail.username}</b>
              </div>
              <div>
                <small>类型</small>
                <b>{detail.type === 'new_question' ? '新题收录' : '内容改进'}</b>
              </div>
              <div>
                <small>{detail.type === 'new_question' ? '建议分类' : '目标公共题'}</small>
                <b>
                  {detail.type === 'new_question'
                    ? categoryName(detail.suggested_category_id)
                    : current
                      ? `#${current.id} ${current.title}`
                      : detail.target_question_id != null
                        ? `#${detail.target_question_id}（题目已删除）`
                        : '—'}
                </b>
              </div>
              <div>
                <small>状态</small>
                <b>{statusLabel[detail.status]}</b>
              </div>
            </div>

            <div className="review-reason">
              <small>投稿理由</small>
              <p>{detail.reason}</p>
            </div>

            <div className="admin-editor-tabs">
              <button
                type="button"
                className={renderMd ? 'active' : ''}
                onClick={() => setRenderMd(true)}
              >
                Markdown 渲染视图
              </button>
              <button
                type="button"
                className={!renderMd ? 'active' : ''}
                onClick={() => setRenderMd(false)}
              >
                原始文本对比
              </button>
            </div>

            {detail.type === 'edit_question' && detail.status === 'pending' && (
              <div className="review-compare">
                <div className="compare-col">
                  <div className="compare-head">
                    当前公共题内容
                    {!current && <span className="compare-missing">（题目已删除或不可读）</span>}
                  </div>
                  <h4>{current?.title ?? '—'}</h4>
                  <div className="compare-body">
                    {current ? (
                      renderMd ? (
                        <MarkdownView content={current.answer_md} />
                      ) : (
                        <pre className="compare-raw">{current.answer_md}</pre>
                      )
                    ) : (
                      '无法读取当前内容，通过后将以建议内容为准更新目标题目。'
                    )}
                  </div>
                </div>
                <div className="compare-col proposed">
                  <div className="compare-head">建议修改为</div>
                  <h4>{detail.proposed_title}</h4>
                  <div className="compare-body">
                    {renderMd ? (
                      <MarkdownView content={detail.proposed_answer_md} />
                    ) : (
                      <pre className="compare-raw">{detail.proposed_answer_md}</pre>
                    )}
                  </div>
                </div>
              </div>
            )}

            {(detail.type === 'new_question' || detail.status !== 'pending') && (
              <div className="review-proposed">
                <div className="compare-head">
                  {detail.status === 'pending' ? '投稿内容（通过后写入公共题库）' : '投稿内容'}
                </div>
                <h4>{detail.proposed_title}</h4>
                <div className="compare-body">
                  {renderMd ? (
                    <MarkdownView content={detail.proposed_answer_md} />
                  ) : (
                    <pre className="compare-raw">{detail.proposed_answer_md}</pre>
                  )}
                </div>
              </div>
            )}

            {detail.admin_note && (
              <div className="review-note">
                <small>管理员备注</small>
                <p>{detail.admin_note}</p>
              </div>
            )}

            {detail.status === 'pending' ? (
              rejecting ? (
                <div className="modal-form">
                  <label>
                    驳回备注（必填，申请人可见）
                    <textarea
                      autoFocus
                      rows={3}
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="说明驳回原因，例如：答案不完整、与现有题目重复…"
                    />
                  </label>
                  <div className="modal-actions">
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => setRejecting(false)}
                    >
                      返回
                    </button>
                    <button
                      className="button danger-outline"
                      disabled={busy || !note.trim()}
                      onClick={() => void reject()}
                    >
                      {busy ? '提交中…' : '确认驳回'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="modal-actions review-actions">
                  <button className="button secondary" onClick={() => setDetail(null)}>
                    关闭
                  </button>
                  <button
                    className="button danger-outline"
                    disabled={busy}
                    onClick={() => {
                      setRejecting(true);
                      setError('');
                    }}
                  >
                    驳回
                  </button>
                  <button className="button primary" disabled={busy} onClick={() => void approve()}>
                    {busy ? (
                      '处理中…'
                    ) : (
                      <>
                        <Check size={15} /> 通过并入库
                      </>
                    )}
                  </button>
                </div>
              )
            ) : (
              <div className="modal-actions">
                <button className="button secondary" onClick={() => setDetail(null)}>
                  关闭
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
