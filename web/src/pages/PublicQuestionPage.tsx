import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  CircleAlert,
  Eye,
  EyeOff,
  FolderOpen,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  api,
  errorMessage,
  type ImportResult,
  type PublicCategory,
  type PublicDetail,
} from '../api';
import { ImportModal, Loading, ReviewModal } from '../components/Modals';
import { ReciteAnswerBox, useReciteMode } from '../components/StudyTools';

export function PublicQuestionPage({
  categories,
  refresh,
}: {
  categories: PublicCategory[];
  refresh: () => Promise<void>;
}) {
  const { questionId = '' } = useParams();
  const navigate = useNavigate();
  const [question, setQuestion] = useState<PublicDetail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const { reciteMode, toggleReciteMode } = useReciteMode();

  useEffect(() => {
    let live = true;
    setQuestion(null);
    setError('');
    setNotice('');
    api
      .publicQuestion(Number(questionId))
      .then((detail) => {
        if (live) setQuestion(detail);
      })
      .catch((err) => {
        if (live) setError(errorMessage(err));
      });
    return () => {
      live = false;
    };
  }, [questionId]);

  if (error) {
    return (
      <div className="page-wrap">
        <div className="error-banner">
          <CircleAlert size={15} /> {error}
        </div>
        <div className="empty-state">
          <BookOpen size={24} />
          <strong>没有找到这道题</strong>
          <button className="primary-button" onClick={() => navigate('/')}>
            返回题库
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

  const copyAnswer = async () => {
    try {
      await navigator.clipboard.writeText(question.answer_md);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const onImported = async (result: ImportResult) => {
    setImportOpen(false);
    await refresh();
    setNotice(
      result.imported.length
        ? '已加入你的个人题库，可自由编辑与标记掌握度。'
        : '这道题已在你的题库中，无需重复导入。',
    );
  };

  return (
    <div className="page-wrap inner-page">
      <div className="breadcrumb">
        <button
          className="breadcrumb-back"
          onClick={() => navigate(`/category/${question.category_id}`)}
        >
          <ArrowLeft size={14} /> {question.category_name}
        </button>
        <ChevronRight size={14} />
        <strong>题目详情</strong>
      </div>

      {notice && (
        <div className="success-notice">
          <Check size={16} /> {notice}
        </div>
      )}

      <div className="detail-layout">
        <article className="answer-card">
          <div className="answer-topline">
            <div className="detail-category">
              <span className="mini-category-icon mint">
                <BookOpen size={15} />
              </span>
              <span>{question.category_name}</span>
              <i />
              <span>公共题库</span>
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
              <button className="detail-tool" onClick={() => setImportOpen(true)}>
                <FolderOpen size={16} />
                <span>加入我的题库</span>
              </button>
              <button className="detail-tool" onClick={() => setReviewOpen(true)}>
                <Send size={15} />
                <span>投稿改进</span>
              </button>
              <button className="detail-tool" onClick={() => void copyAnswer()}>
                <span>{copied ? '已复制' : '复制答案'}</span>
              </button>
            </div>
          </div>

          <div className="detail-title-wrap">
            <h1>{question.title}</h1>
            <div className="detail-meta">公共题库 · 管理员维护</div>
          </div>
          <div className="answer-divider" />
          <ReciteAnswerBox
            questionKey={`pub-${question.id}`}
            answerMd={question.answer_md}
            reciteMode={reciteMode}
          />
        </article>

        <aside className="detail-aside">
          <div className="toc-card">
            <div className="aside-title">题目信息</div>
            <div className="toc-row">分类：{question.category_name}</div>
            <div className="toc-row">来源：公共题库</div>
            <div className="toc-divider" />
            <div className="aside-label">想要私有副本？</div>
            <p className="aside-text">
              加入个人题库后可标记掌握程度、使用 AI 答疑、自由补充个人笔记。
            </p>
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

      {importOpen && (
        <ImportModal ids={[question.id]} onClose={() => setImportOpen(false)} onDone={onImported} />
      )}
      {reviewOpen && (
        <ReviewModal
          mode="edit"
          target={question}
          categories={categories}
          onClose={() => setReviewOpen(false)}
          onDone={() => {
            setReviewOpen(false);
            setNotice('投稿已提交，等待管理员审核。可在「我的投稿」查看进度。');
          }}
        />
      )}
    </div>
  );
}
