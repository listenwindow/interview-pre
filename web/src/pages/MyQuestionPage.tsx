import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  CircleAlert,
  Eye,
  EyeOff,
  Folder,
  MessageSquare,
  Pencil,
  Send,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  api,
  errorMessage,
  type MasteryStatus,
  type MyCategory,
  type MyQuestion,
  type PublicCategory,
  type Star as StarItem,
} from '../api';
import { AiChatDrawer } from '../components/AiChatDrawer';
import { Loading, Modal, QuestionEditorModal, ReviewModal } from '../components/Modals';
import { MasteryPicker, ReciteAnswerBox, useReciteMode } from '../components/StudyTools';

export function MyQuestionPage({
  stars,
  refresh,
}: {
  stars: StarItem[];
  refresh: () => Promise<void>;
}) {
  const { questionId = '' } = useParams();
  const navigate = useNavigate();
  const [question, setQuestion] = useState<MyQuestion | null>(null);
  const [categories, setCategories] = useState<MyCategory[]>([]);
  const [publicCategories, setPublicCategories] = useState<PublicCategory[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [syncConfirm, setSyncConfirm] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { reciteMode, toggleReciteMode } = useReciteMode();

  const id = Number(questionId);
  const starred = stars.some((star) => star.user_question_id === id);

  const load = useCallback(async () => {
    try {
      const [detail, cats, pubCats] = await Promise.all([
        api.myQuestion(id),
        api.myCategories(),
        api.publicCategories(),
      ]);
      setQuestion(detail);
      setCategories(cats);
      setPublicCategories(pubCats);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleStar = async () => {
    setBusy(true);
    setError('');
    try {
      if (starred) await api.unstar(id);
      else await api.star(id);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const changeMastery = async (next: MasteryStatus) => {
    if (!question || question.mastery_status === next) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api.updateMyMastery(question.id, next);
      setQuestion((prev) => (prev ? { ...prev, mastery_status: updated.mastery_status } : prev));
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (title: string, answer: string, categoryId: number) => {
    if (!question) return;
    await api.updateMyQuestion(question.id, { category_id: categoryId, title, answer_md: answer });
    setEditor(false);
    setNotice('题目已更新');
    await load();
    await refresh();
  };

  const syncFromPublic = async () => {
    if (!question) return;
    setBusy(true);
    setError('');
    try {
      await api.syncMyQuestion(question.id);
      setSyncConfirm(false);
      setNotice('已同步为最新公共题库版本');
      await load();
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error && !question) {
    return (
      <div className="page-wrap">
        <div className="error-banner">
          <CircleAlert size={15} /> {error}
        </div>
        <div className="empty-state">
          <BookOpen size={24} />
          <strong>没有找到这道题</strong>
          <button className="primary-button" onClick={() => navigate('/mine')}>
            返回我的题库
          </button>
        </div>
      </div>
    );
  }
  if (!question) {
    return (
      <div className="page-wrap">
        <Loading label="正在读取题目…" />
      </div>
    );
  }

  const categoryName =
    categories.find((cat) => cat.id === question.category_id)?.name ?? '我的题库';
  const hasPublicUpdate =
    question.source_public_id != null &&
    question.public_version != null &&
    question.source_version != null &&
    question.public_version > question.source_version;

  return (
    <div className="page-wrap inner-page">
      <div className="breadcrumb">
        <button className="breadcrumb-back" onClick={() => navigate('/mine')}>
          <ArrowLeft size={14} /> 我的题库
        </button>
        <ChevronRight size={14} />
        <span>{categoryName}</span>
        <ChevronRight size={14} />
        <strong>题目详情</strong>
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

      {hasPublicUpdate && (
        <div className="update-banner">
          <div className="update-banner-text">
            <Sparkles size={15} />
            <span>
              公共题已更新至 <b>v{question.public_version}</b>（当前保留了你在 v
              {question.source_version} 上的个人编辑，未被覆盖）。
            </span>
          </div>
          <div className="update-banner-actions">
            <button
              className="outline-button"
              onClick={() => navigate(`/question/public/${question.source_public_id}`)}
            >
              查看公共题
            </button>
            <button className="primary-button" disabled={busy} onClick={() => setSyncConfirm(true)}>
              同步最新版本
            </button>
          </div>
        </div>
      )}

      <div className="detail-layout">
        <article className="answer-card">
          <div className="answer-topline">
            <div className="detail-category">
              <span className="mini-category-icon mint">
                <Folder size={15} />
              </span>
              <span>{categoryName}</span>
              <i />
              <span>个人题库</span>
            </div>
            <div className="answer-tools">
              <button
                className={`detail-tool ${reciteMode ? 'tool-active' : ''}`}
                onClick={toggleReciteMode}
                title="开启后默认隐藏答案，便于先自测再核对"
              >
                {reciteMode ? <EyeOff size={15} /> : <Eye size={15} />}
                <span>{reciteMode ? '背题中' : '背题模式'}</span>
              </button>
              <button
                className={`detail-tool ${aiOpen ? 'tool-active' : ''}`}
                onClick={() => setAiOpen(true)}
              >
                <MessageSquare size={15} />
                <span>AI 答疑</span>
              </button>
              <button
                className={`detail-tool ${starred ? 'tool-active' : ''}`}
                disabled={busy}
                onClick={() => void toggleStar()}
              >
                <Star size={16} />
                <span>{starred ? '已收藏' : '收藏'}</span>
              </button>
              <button className="detail-tool" onClick={() => setEditor(true)}>
                <Pencil size={15} />
                <span>编辑</span>
              </button>
              <button className="detail-tool" onClick={() => setReviewOpen(true)}>
                <Send size={15} />
                <span>申请收录</span>
              </button>
            </div>
          </div>

          <div className="detail-title-wrap">
            <h1>{question.title}</h1>
            <div className="detail-meta">
              {question.source_public_id != null ? (
                <span className="source-badge">
                  {question.is_customized
                    ? `来自公共题库 #${question.source_public_id} · 已自定义（公共更新不覆盖你的修改）`
                    : `来自公共题库 #${question.source_public_id} · 公共题更新时自动同步`}
                </span>
              ) : (
                '自建题目 · 仅自己可见'
              )}
            </div>
          </div>

          <div className="answer-divider" />
          <ReciteAnswerBox
            questionKey={`my-${question.id}`}
            answerMd={question.answer_md}
            reciteMode={reciteMode}
          />
          <div className="answer-feedback">
            <MasteryPicker
              status={question.mastery_status}
              busy={busy}
              onChange={(next) => void changeMastery(next)}
            />
          </div>
        </article>

        <aside className="detail-aside">
          <div className="toc-card">
            <div className="aside-title">题目信息</div>
            <div className="toc-row">分类：{categoryName}</div>
            <div className="toc-row">
              来源：
              {question.source_public_id != null
                ? question.is_customized
                  ? '公共题库副本（已自定义）'
                  : '公共题库副本'
                : '自建'}
            </div>
            <div className="toc-divider" />
            <button className="primary-button ai-aside-btn" onClick={() => setAiOpen(true)}>
              <Sparkles size={14} /> 问问 AI 助手
            </button>
            <div className="toc-divider" />
            <div className="aside-label">想分享给大家？</div>
            <p className="aside-text">申请收录到公共题库，管理员审核通过后所有用户都能看到。</p>
          </div>
          <div className="aside-note">
            <Sparkles size={16} />
            <p>
              理解过程，比背下答案
              <br />
              更重要。
            </p>
            <span>TAKE YOUR TIME</span>
          </div>
        </aside>
      </div>

      {editor && (
        <QuestionEditorModal
          initial={question}
          categories={categories}
          initialCategoryId={question.category_id}
          onClose={() => setEditor(false)}
          onSave={saveEdit}
        />
      )}

      {reviewOpen && (
        <ReviewModal
          mode="new"
          categories={publicCategories}
          initialTitle={question.title}
          initialAnswer={question.answer_md}
          onClose={() => setReviewOpen(false)}
          onDone={() => {
            setReviewOpen(false);
            setNotice('收录申请已提交，可在「我的投稿」查看进度。');
          }}
        />
      )}

      {syncConfirm && (
        <Modal title="同步最新公共版本" onClose={() => setSyncConfirm(false)}>
          <div className="modal-form">
            <p className="confirm-text">
              同步后，这道题的标题和答案将被公共题库最新版（v{question.public_version}
              ）覆盖，你之前的个人修改会丢失，后续公共题更新也会重新自动同步。确定继续吗？
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="outline-button"
                onClick={() => setSyncConfirm(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                onClick={() => void syncFromPublic()}
              >
                {busy ? '同步中…' : '确认同步'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {aiOpen && <AiChatDrawer question={question} onClose={() => setAiOpen(false)} />}
    </div>
  );
}
