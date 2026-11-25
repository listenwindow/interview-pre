import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import {
  BookOpen,
  ChevronRight,
  ClipboardList,
  Database,
  FileText,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  MoreHorizontal,
  Users,
  X,
} from 'lucide-react';
import { api, errorMessage, setUnauthorizedHandler, type AdminUser } from './api';
import { AccessDenied } from './components/Common';
import { BankPage } from './pages/BankPage';
import { DashboardPage } from './pages/DashboardPage';
import { ImportsPage } from './pages/ImportsPage';
import { LoginPage } from './pages/LoginPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { UsersPage } from './pages/UsersPage';

type Section = 'overview' | 'bank' | 'imports' | 'reviews' | 'users';

export default function App() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const location = useLocation();

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api
      .me()
      .then((me) => setUser(me))
      .catch((error) => {
        if ((error as { status?: number }).status !== 401) setAuthError(errorMessage(error));
      })
      .finally(() => setAuthReady(true));
  }, []);

  if (!authReady) {
    return (
      <div className="boot-screen">
        <LoaderCircle className="spin" size={25} />
        <span>正在检查管理员登录状态…</span>
      </div>
    );
  }
  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage onLogin={setUser} initialError={authError} />} />
      </Routes>
    );
  }
  if (user.role !== 'admin') {
    return (
      <AccessDenied
        onLogout={async () => {
          await api.logout().catch(() => undefined);
          setUser(null);
        }}
      />
    );
  }
  return (
    <AdminShell
      user={user}
      onLogout={async () => {
        await api.logout().catch(() => undefined);
        setUser(null);
      }}
      location={location.pathname}
    />
  );
}

function AdminShell({
  user,
  onLogout,
  location,
}: {
  user: AdminUser;
  onLogout: () => void;
  location: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingReviews, setPendingReviews] = useState(0);

  const refreshBadge = useCallback(() => {
    api
      .stats()
      .then((s) => setPendingReviews(s.pending_reviews))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    refreshBadge();
  }, [location, refreshBadge]);

  const section: Section = location.startsWith('/bank')
    ? 'bank'
    : location.startsWith('/imports')
      ? 'imports'
      : location.startsWith('/reviews')
        ? 'reviews'
        : location.startsWith('/users')
          ? 'users'
          : 'overview';

  const titles: Record<Section, [string, string]> = {
    overview: ['工作台', '概览与快捷入口'],
    bank: ['公共题库', '分类与题目管理'],
    imports: ['批量导入', '粘贴解析 · 预览 · 确认入库'],
    reviews: ['审核中心', '用户投稿 · 通过 · 驳回'],
    users: ['用户管理', '账号与访问状态'],
  };

  return (
    <div className="admin-app">
      <aside className={`admin-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        <Link to="/" className="admin-brand">
          <span className="brand-icon">
            <BookOpen size={19} />
          </span>
          <span>
            <b>interview prep</b>
            <small>ADMIN CONSOLE</small>
          </span>
          <button
            className="sidebar-close"
            onClick={(event) => {
              event.preventDefault();
              setMobileOpen(false);
            }}
          >
            <X size={17} />
          </button>
        </Link>

        <div className="sidebar-caption">
          管理工作区 <MoreHorizontal size={16} />
        </div>

        <nav className="admin-nav">
          <NavItem
            to="/"
            active={section === 'overview'}
            icon={<LayoutDashboard size={18} />}
            label="工作台"
          />
          <NavItem
            to="/bank"
            active={section === 'bank'}
            icon={<Database size={18} />}
            label="公共题库"
          />
          <NavItem
            to="/imports"
            active={section === 'imports'}
            icon={<FileText size={18} />}
            label="批量导入"
          />
          <NavItem
            to="/reviews"
            active={section === 'reviews'}
            icon={<ClipboardList size={18} />}
            label="审核中心"
            badge={pendingReviews}
          />
          <NavItem
            to="/users"
            active={section === 'users'}
            icon={<Users size={18} />}
            label="用户管理"
          />
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-health">
          <span className="health-indicator" />
          <div>
            <b>API 服务</b>
            <small>Cookie / Token 验证</small>
          </div>
          <span className="health-tag">已连接</span>
        </div>

        <div className="sidebar-profile">
          <div className="profile-avatar">{user.username.slice(0, 1).toUpperCase()}</div>
          <div className="profile-text">
            <b>{user.username}</b>
            <small>系统管理员</small>
          </div>
          <button title="退出登录" onClick={onLogout}>
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <button className="mobile-menu" onClick={() => setMobileOpen(!mobileOpen)}>
            <Menu size={20} />
          </button>
          <div className="topbar-breadcrumb">
            管理后台 <ChevronRight size={14} /> <b>{titles[section][0]}</b>
          </div>
          <div className="topbar-right">
            <span className="today-label">Interview Prep / Admin</span>
            <span className="topbar-separator" />
            <span className="topbar-avatar">{user.username.slice(0, 1).toUpperCase()}</span>
          </div>
        </header>

        <main className="admin-content">
          <Routes>
            <Route path="/" element={<DashboardPage user={user} />} />
            <Route path="/bank/*" element={<BankPage />} />
            <Route path="/imports" element={<ImportsPage />} />
            <Route path="/reviews" element={<ReviewsPage onReviewsChanged={refreshBadge} />} />
            <Route path="/users" element={<UsersPage currentUser={user} />} />
            <Route path="*" element={<DashboardPage user={user} />} />
          </Routes>
        </main>

        <footer className="admin-footer">
          <span>INTERVIEW PREP ADMIN</span>
          <span>管理员工作区 · 数据直接来自 API</span>
        </footer>
      </div>

      {mobileOpen && (
        <button
          className="mobile-backdrop"
          aria-label="关闭导航"
          onClick={() => setMobileOpen(false)}
        />
      )}
    </div>
  );
}

function NavItem({
  to,
  active,
  icon,
  label,
  badge = 0,
}: {
  to: string;
  active: boolean;
  icon: ReactNode;
  label: string;
  badge?: number;
}) {
  return (
    <Link to={to} className={`admin-nav-item ${active ? 'active' : ''}`}>
      {icon}
      <span>{label}</span>
      {badge > 0 && <span className="nav-badge">{badge > 99 ? '99+' : badge}</span>}
      {active && <i />}
    </Link>
  );
}
