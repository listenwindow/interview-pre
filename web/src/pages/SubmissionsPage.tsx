import { useEffect, useState } from 'react';
import { CircleAlert, Inbox } from 'lucide-react';
import { api, errorMessage, type Review } from '../api';
import { Loading } from '../components/Modals';

export function SubmissionsPage() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    api
      .myReviews()
      .then((list) => {
        if (live) setReviews(list);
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
  }, []);

  const statusLabel = { pending: '待审核', approved: '已通过', rejected: '已驳回' } as const;

  return (
    <div className="page-wrap inner-page">
      <div className="section-overline">YOUR CONTRIBUTIONS</div>
      <div className="saved-heading">
        <div>
          <h1>
            我的投稿<span className="heading-period">.</span>
          </h1>
          <p>向公共题库提交的新题与改进建议，管理员审核后会展示在这里。</p>
        </div>
      </div>

      {error && (
        <div className="error-banner">
          <CircleAlert size={15} /> {error}
        </div>
      )}

      {loading ? (
        <Loading label="正在读取投稿…" />
      ) : (
        <div className="submission-list">
          {reviews.map((item) => (
            <article className="submission-card" key={item.id}>
              <div className="submission-head">
                <span className={`type-chip ${item.type}`}>
                  {item.type === 'new_question' ? '新题收录' : '内容改进'}
                </span>
                <h3>{item.proposed_title}</h3>
                <span className={`status-chip ${item.status}`}>{statusLabel[item.status]}</span>
              </div>
              <p className="submission-reason">{item.reason}</p>
              {item.admin_note && (
                <div className="submission-note">
                  <b>管理员备注：</b>
                  {item.admin_note}
                </div>
              )}
              <div className="submission-foot">
                <span>
                  提交于 {new Date(item.created_at).toLocaleString('zh-CN', { hour12: false })}
                </span>
                {item.reviewed_at && (
                  <span>
                    审核于 {new Date(item.reviewed_at).toLocaleString('zh-CN', { hour12: false })}
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {!loading && reviews.length === 0 && (
        <div className="empty-state">
          <Inbox size={24} />
          <strong>还没有投稿</strong>
          <span>在公共题详情页点「投稿改进」，或在自建题详情页点「申请收录」。</span>
        </div>
      )}
    </div>
  );
}
