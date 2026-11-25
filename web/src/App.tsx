import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  BookOpen,
  ChevronRight,
  Folder,
  Home,
  KeyRound,
  Layers3,
  LoaderCircle,
  LogOut,
  Search,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  api,
  setUnauthorizedHandler,
  type Me,
  type PublicCategory,
  type Star as StarItem,
} from './api';
import { ChangePasswordModal } from './components/Modals';
import { SearchModal } from './components/SearchModal';
import { BrowsePage } from './pages/BrowsePage';
import { CategoryPage } from './pages/CategoryPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { MinePage } from './pages/MinePage';
import { MyQuestionPage } from './pages/MyQuestionPage';
import { PublicQuestionPage } from './pages/PublicQuestionPage';
import { SavedPage } from './pages/SavedPage';
import { SubmissionsPage } from './pages/SubmissionsPage';

export default function App() {
  const [user, setUser] = useState<Me | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loginNotice, setLoginNotice] = useState('');

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api
      .me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setAuthReady(true));
  }, []);

  if (!authReady) {
    return (
      <div className="boot-screen">
        <LoaderCircle className="spin" size={22} />
        <span>正在检查登录状态…</span>
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          user ? (
            <Navigate to="/" replace />
          ) : (
            <LoginPage
              initialNotice={loginNotice}
              onLogin={(logged) => {
                setLoginNotice('');
                setUser(logged);
              }}
            />
          )
        }
      />
      <Route
        path="*"
        element={
          user ? (
            <AppShell
              user={user}
              onLogout={async (notice = '') => {
                await api.logout().catch(() => undefined);
                setLoginNotice(notice);
                setUser(null);
              }}
            />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
    </Routes>
  );
}

function AppShell({ user, onLogout }: { user: Me; onLogout: (notice?: string) => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [stars, setStars] = useState<StarItem[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [cats, starred] = await Promise.all([api.publicCategories(), api.starred()]);
      setCategories(cats);
      setStars(starred);
    } catch {
      /* 页面内会展示具体错误 */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const tab = location.pathname.startsWith('/saved')
    ? 'saved'
    : location.pathname.startsWith('/mine') || location.pathname.startsWith('/question/my')
      ? 'mine'
      : 'library';
  const activeCategory = location.pathname.startsWith('/category/')
    ? Number(location.pathname.split('/')[2])
    : null;
  const go = (path: string) => navigate(path);

  return (
    <div className="app-root">
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand-lockup">
            <div className="brand-mark">
              <BookOpen size={17} />
            </div>
            <span className="brand-name">
              prep<span className="brand-dot">.</span>
            </span>
            <span className="brand-divider" />
            <span className="brand-caption">INTERVIEW NOTES</span>
          </Link>

          <button
            type="button"
            className="topbar-search-trigger"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={15} />
            <span>搜索题库知识点…</span>
            <kbd>Ctrl K</kbd>
          </button>

          <div className="topbar-actions">
            <button
              className="icon-button mobile-search-btn"
              onClick={() => setSearchOpen(true)}
              title="搜索题目"
              aria-label="搜索题目"
            >
              <Search size={17} />
            </button>
            <button
              className="icon-button"
              onClick={() => setPasswordOpen(true)}
              title="修改密码"
              aria-label="修改密码"
            >
              <KeyRound size={16} />
            </button>
            <button className="avatar-button" onClick={() => go('/mine')} aria-label="我的题库">
              <span>{user.username.slice(0, 1).toUpperCase()}</span>
              <i />
            </button>
            <button
              className="icon-button logout-button"
              onClick={() => onLogout()}
              aria-label="退出登录"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </header>

      <div className="workspace">
        <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
          <div className="sidebar-scroll">
            <div className="sidebar-eyebrow">WORKSPACE</div>
            <button
              className={`nav-row ${location.pathname === '/' ? 'selected' : ''}`}
              onClick={() => go('/')}
            >
              <Home size={17} />
              <span>题库首页</span>
              <ChevronRight size={14} className="nav-chevron" />
            </button>
            <button
              className={`nav-row ${tab === 'saved' ? 'selected' : ''}`}
              onClick={() => go('/saved')}
            >
              <Bookmark size={17} />
              <span>常看题库</span>
              <span className="nav-count">{stars.length}</span>
            </button>
            <button
              className={`nav-row ${tab === 'mine' ? 'selected' : ''}`}
              onClick={() => go('/mine')}
            >
              <Folder size={17} />
              <span>我的题库</span>
            </button>
            <button
              className={`nav-row ${location.pathname.startsWith('/browse') ? 'selected' : ''}`}
              onClick={() => go('/browse')}
            >
              <Layers3 size={17} />
              <span>选题导入</span>
            </button>
            <button
              className={`nav-row ${location.pathname.startsWith('/submissions') ? 'selected' : ''}`}
              onClick={() => go('/submissions')}
            >
              <Send size={17} />
              <span>我的投稿</span>
            </button>

            <div className="sidebar-section-head">
              <span>公共分类</span>
              <span className="tiny-dots">···</span>
            </div>
            <div className="category-nav">
              {categories.map((category) => (
                <button
                  key={category.id}
                  className={`category-nav-row ${activeCategory === category.id ? 'category-nav-active' : ''}`}
                  onClick={() => go(`/category/${category.id}`)}
                >
                  <span className="mini-category-icon mint">
                    <BookOpen size={15} />
                  </span>
                  <span>{category.name}</span>
                  <span className="category-nav-count">{category.question_count}</span>
                </button>
              ))}
              {categories.length === 0 && (
                <div className="sidebar-empty-cat">公共题库还没有分类</div>
              )}
            </div>

            <div className="sidebar-promo">
              <div className="promo-spark">
                <Sparkles size={15} />
              </div>
              <strong>保持好奇，持续生长。</strong>
              <p>每个好问题，都是一次新的开始。</p>
              <div className="promo-lines">
                <span />
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>

          <div className="sidebar-profile">
            <div className="profile-avatar">{user.username.slice(0, 1).toUpperCase()}</div>
            <div className="profile-meta">
              <strong>{user.username}</strong>
              <span>
                持续准备中 <i />
              </span>
            </div>
            <button className="profile-more" onClick={() => setPasswordOpen(true)} title="修改密码">
              <KeyRound size={15} />
            </button>
            <button className="profile-more" onClick={() => onLogout()} title="退出登录">
              <LogOut size={15} />
            </button>
          </div>
        </aside>

        <main className="main-content">
          <Routes>
            <Route path="/" element={<HomePage categories={categories} stars={stars} />} />
            <Route path="/browse" element={<BrowsePage categories={categories} />} />
            <Route
              path="/category/:categoryId"
              element={<CategoryPage categories={categories} refresh={refresh} />}
            />
            <Route
              path="/question/public/:questionId"
              element={<PublicQuestionPage categories={categories} refresh={refresh} />}
            />
            <Route
              path="/question/my/:questionId"
              element={<MyQuestionPage stars={stars} refresh={refresh} />}
            />
            <Route path="/mine" element={<MinePage refresh={refresh} />} />
            <Route path="/saved" element={<SavedPage stars={stars} refresh={refresh} />} />
            <Route path="/submissions" element={<SubmissionsPage />} />
            <Route path="*" element={<HomePage categories={categories} stars={stars} />} />
          </Routes>
        </main>
      </div>

      <nav className="mobile-tabbar">
        <button className={tab === 'saved' ? 'tab-active' : ''} onClick={() => go('/saved')}>
          <Bookmark size={19} />
          <span>常看</span>
        </button>
        <button className={tab === 'library' ? 'tab-active' : ''} onClick={() => go('/')}>
          <BookOpen size={19} />
          <span>分类</span>
        </button>
        <button className={tab === 'mine' ? 'tab-active' : ''} onClick={() => go('/mine')}>
          <Folder size={19} />
          <span>我的</span>
        </button>
      </nav>
      <button className="mobile-menu-fab" onClick={() => setMenuOpen(!menuOpen)}>
        {menuOpen ? <X size={20} /> : <span>☰</span>}
      </button>

      {searchOpen && <SearchModal onClose={() => setSearchOpen(false)} />}
      {passwordOpen && (
        <ChangePasswordModal
          onClose={() => setPasswordOpen(false)}
          onChanged={() => {
            setPasswordOpen(false);
            onLogout('密码已修改，请使用新密码重新登录。');
          }}
        />
      )}
    </div>
  );
}
