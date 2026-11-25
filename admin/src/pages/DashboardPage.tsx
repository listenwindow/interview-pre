import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  ClipboardList,
  Database,
  FileText,
  ShieldCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { api, errorMessage, type AdminUser } from '../api';
import { ErrorBanner, Metric, PageHeading, PanelTitle } from '../components/Common';

export function DashboardPage({ user }: { user: AdminUser }) {
  const [counts, setCounts] = useState({
    categories: 0,
    questions: 0,
    users: 0,
    pending_reviews: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    api
      .stats()
      .then((stats) => {
        if (live) setCounts(stats);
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

  return (
    <div className="page">
      <PageHeading
        eyebrow="OVERVIEW"
        title="工作台"
        subtitle={`早上好，${user.username}。这里是今天的题库概览。`}
      />
      <ErrorBanner message={error} />

      <div className="metric-grid">
        <Metric
          icon={<Database size={19} />}
          label="公共分类"
          value={loading ? '—' : counts.categories}
          tone="blue"
        />
        <Metric
          icon={<BookOpen size={19} />}
          label="公共题目"
          value={loading ? '—' : counts.questions}
          tone="green"
        />
        <Metric
          icon={<Users size={19} />}
          label="注册用户"
          value={loading ? '—' : counts.users}
          tone="violet"
        />
        <Metric
          icon={<ClipboardList size={19} />}
          label="待审核投稿"
          value={loading ? '—' : counts.pending_reviews}
          tone="orange"
        />
      </div>

      <div className="dashboard-grid">
        <section className="panel welcome-panel">
          <div className="welcome-art">
            <div className="welcome-orbit orbit-a" />
            <div className="welcome-orbit orbit-b" />
            <div className="welcome-icon">
              <BookOpen size={29} />
            </div>
            <span className="welcome-star star-a">✦</span>
            <span className="welcome-star star-b">✳</span>
          </div>
          <div className="welcome-copy">
            <div className="eyebrow-small">YOUR ADMIN WORKSPACE</div>
            <h2>好内容，值得认真整理。</h2>
            <p>从题库分类与用户账号开始，逐步把经验沉淀成体系。</p>
            <Link to="/bank" className="button primary">
              管理题库 <ArrowRight size={15} />
            </Link>
          </div>
        </section>

        <section className="panel quick-panel">
          <PanelTitle title="快捷操作" subtitle="常用管理入口" />
          <Link className="quick-row" to="/bank">
            <span className="quick-icon qi-blue">
              <Database size={17} />
            </span>
            <span>
              <b>整理公共题库</b>
              <small>新建分类、添加题目</small>
            </span>
            <ChevronRight size={16} />
          </Link>
          <Link className="quick-row" to="/imports">
            <span className="quick-icon qi-amber">
              <FileText size={17} />
            </span>
            <span>
              <b>粘贴导入题目</b>
              <small>模型解析、预览后确认</small>
            </span>
            <ChevronRight size={16} />
          </Link>
          <Link className="quick-row" to="/reviews">
            <span className="quick-icon qi-blue">
              <ClipboardList size={17} />
            </span>
            <span>
              <b>处理用户投稿</b>
              <small>
                {loading ? '查看待审核记录' : `当前 ${counts.pending_reviews} 条待审核`}
              </small>
            </span>
            <ChevronRight size={16} />
          </Link>
          <Link className="quick-row" to="/users">
            <span className="quick-icon qi-violet">
              <UserCog size={17} />
            </span>
            <span>
              <b>管理用户账号</b>
              <small>创建、重置密码、停用</small>
            </span>
            <ChevronRight size={16} />
          </Link>
        </section>
      </div>

      <section className="panel dashboard-note">
        <span className="note-icon">
          <ShieldCheck size={17} />
        </span>
        <div>
          <b>接口连接提示</b>
          <p>
            页面通过 Cookie 与持久化 Token 凭证调用后端 API。若看到连接错误，请先启动
            FastAPI；浏览器跨域调用还需要后端 CORS 白名单允许当前管理端来源。
          </p>
        </div>
      </section>
    </div>
  );
}
