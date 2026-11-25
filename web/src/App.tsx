import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ArrowDown, ArrowUp, Bookmark, BookOpen, Check, ChevronRight, CircleAlert, Folder, FolderOpen, Home, Inbox, KeyRound, Layers3, LoaderCircle, LogOut, MessageSquare, Pencil, Plus, Send, ShieldCheck, Sparkles, Square, Star, Trash2, X } from 'lucide-react';
import { api, errorMessage, setUnauthorizedHandler, streamAiChat, type AiMessage, type ImportResult, type Me, type MyCategory, type MyQuestion, type MyQuestionBrief, type PublicBrief, type PublicCategory, type PublicDetail, type Review, type Star as StarItem } from './api';

export default function App() {
  const [user, setUser] = useState<Me | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loginNotice, setLoginNotice] = useState('');
  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api.me().then(setUser).catch(() => setUser(null)).finally(() => setAuthReady(true));
  }, []);
  if (!authReady) return <div className="boot-screen"><LoaderCircle className="spin" size={22} /><span>正在检查登录状态…</span></div>;
  return <Routes>
    <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage initialNotice={loginNotice} onLogin={logged => { setLoginNotice(''); setUser(logged); }} />} />
    <Route path="*" element={user ? <AppShell user={user} onLogout={async (notice = '') => { await api.logout().catch(() => undefined); setLoginNotice(notice); setUser(null); }} /> : <Navigate to="/login" replace />} />
  </Routes>;
}

function LoginPage({ onLogin, initialNotice = '' }: { onLogin: (user: Me) => void; initialNotice?: string }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { const me = await api.login(username, password); onLogin(me); navigate('/', { replace: true }); }
    catch (err) { setError((err as { status?: number }).status === 401 ? '用户名或密码不正确，请重试。' : errorMessage(err)); }
    finally { setBusy(false); }
  };
  return <main className="login-page">
    <section className="login-art"><div className="login-art-noise" /><div className="login-art-brand"><div className="brand-mark"><BookOpen size={19} /></div><span>INTERVIEW PREP</span></div><div className="login-orbit orbit-one" /><div className="login-orbit orbit-two" /><div className="login-art-copy"><div className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT CHAPTER STARTS HERE</div><h1>把每一次准备<br /><em>变成从容。</em></h1><p>收藏好问题，整理好思路。<br />下一次面试，你会比想象中更有把握。</p><div className="login-art-dots"><i /><i /><i /><i /></div></div><div className="login-art-foot"><span>个人面试题库</span><span>01 / 03</span></div></section>
    <section className="login-panel"><div className="login-mobile-brand"><div className="brand-mark"><BookOpen size={18} /></div><span>INTERVIEW PREP</span></div><div className="login-form-wrap"><div className="login-kicker">欢迎回来</div><h2>登录你的题库</h2><p className="login-intro">继续积累，离理想的下一站更近一点。</p>{initialNotice && <div className="success-notice"><Check size={15} /> {initialNotice}</div>}<form onSubmit={submit}><label className="field-label" htmlFor="username">用户名</label><div className="input-wrap"><span className="input-prefix">@</span><input id="username" autoComplete="username" placeholder="输入你的用户名" value={username} onChange={e => setUsername(e.target.value)} required /></div><div className="field-label-row"><label className="field-label" htmlFor="password">密码</label><button className="text-button" type="button" onClick={() => setError('请联系管理员重置密码。')}>忘记密码？</button></div><div className="input-wrap"><input id="password" autoComplete="current-password" type={show ? 'text' : 'password'} placeholder="输入你的密码" value={password} onChange={e => setPassword(e.target.value)} required /><button className="show-password" type="button" onClick={() => setShow(!show)}>{show ? '隐藏' : '显示'}</button></div>{error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}<button className="primary-button login-submit" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={16} /> 正在登录</> : <>登录 <ArrowRight size={17} /></>}</button></form><div className="login-divider"><span /><b>专注准备，不被打扰</b><span /></div><div className="login-security"><ShieldCheck size={15} /><span>账号由管理员创建 · 你的学习内容仅对你可见</span></div></div><div className="login-panel-foot"><span>© 2026 Interview Prep</span><span>用心准备，稳稳发挥。</span></div></section>
  </main>;
}

function AppShell({ user, onLogout }: { user: Me; onLogout: (notice?: string) => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [stars, setStars] = useState<StarItem[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const refresh = useCallback(async () => {
    try { const [cats, starred] = await Promise.all([api.publicCategories(), api.starred()]); setCategories(cats); setStars(starred); } catch { /* 页面内会展示具体错误 */ }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);
  const tab = location.pathname.startsWith('/saved') ? 'saved' : location.pathname.startsWith('/mine') || location.pathname.startsWith('/question/my') ? 'mine' : 'library';
  const activeCategory = location.pathname.startsWith('/category/') ? Number(location.pathname.split('/')[2]) : null;
  const go = (path: string) => navigate(path);
  return <div className="app-root">
    <header className="topbar"><div className="topbar-inner"><Link to="/" className="brand-lockup"><div className="brand-mark"><BookOpen size={17} /></div><span className="brand-name">prep<span className="brand-dot">.</span></span><span className="brand-divider" /><span className="brand-caption">INTERVIEW NOTES</span></Link><div className="topbar-center"><span className="status-dot" /> 每天一点，稳步向前</div><div className="topbar-actions"><button className="icon-button" onClick={() => setPasswordOpen(true)} title="修改密码" aria-label="修改密码"><KeyRound size={16} /></button><button className="avatar-button" onClick={() => go('/mine')} aria-label="我的题库"><span>{user.username.slice(0, 1).toUpperCase()}</span><i /></button><button className="icon-button logout-button" onClick={() => onLogout()} aria-label="退出登录"><LogOut size={17} /></button></div></div></header>
    <div className="workspace"><aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}><div className="sidebar-scroll"><div className="sidebar-eyebrow">WORKSPACE</div><button className={`nav-row ${location.pathname === '/' ? 'selected' : ''}`} onClick={() => go('/')}><Home size={17} /><span>题库首页</span><ChevronRight size={14} className="nav-chevron" /></button><button className={`nav-row ${tab === 'saved' ? 'selected' : ''}`} onClick={() => go('/saved')}><Bookmark size={17} /><span>常看题库</span><span className="nav-count">{stars.length}</span></button><button className={`nav-row ${tab === 'mine' ? 'selected' : ''}`} onClick={() => go('/mine')}><Folder size={17} /><span>我的题库</span></button><button className={`nav-row ${location.pathname.startsWith('/browse') ? 'selected' : ''}`} onClick={() => go('/browse')}><Layers3 size={17} /><span>选题导入</span></button><button className={`nav-row ${location.pathname.startsWith('/submissions') ? 'selected' : ''}`} onClick={() => go('/submissions')}><Send size={17} /><span>我的投稿</span></button><div className="sidebar-section-head"><span>公共分类</span><span className="tiny-dots">···</span></div><div className="category-nav">{categories.map(category => <button key={category.id} className={`category-nav-row ${activeCategory === category.id ? 'category-nav-active' : ''}`} onClick={() => go(`/category/${category.id}`)}><span className="mini-category-icon mint"><BookOpen size={15} /></span><span>{category.name}</span><span className="category-nav-count">{category.question_count}</span></button>)}{categories.length === 0 && <div className="sidebar-empty-cat">公共题库还没有分类</div>}</div><div className="sidebar-promo"><div className="promo-spark"><Sparkles size={15} /></div><strong>保持好奇，持续生长。</strong><p>每个好问题，都是一次新的开始。</p><div className="promo-lines"><span /><span /><span /><span /><span /></div></div></div><div className="sidebar-profile"><div className="profile-avatar">{user.username.slice(0, 1).toUpperCase()}</div><div className="profile-meta"><strong>{user.username}</strong><span>持续准备中 <i /></span></div><button className="profile-more" onClick={() => setPasswordOpen(true)} title="修改密码"><KeyRound size={14} /></button><button className="profile-more" onClick={() => onLogout()} title="退出登录"><LogOut size={14} /></button></div></aside>
      <main className="main-content"><Routes>
        <Route path="/" element={<HomePage categories={categories} stars={stars} />} />
        <Route path="/browse" element={<BrowsePage categories={categories} />} />
        <Route path="/category/:categoryId" element={<CategoryPage categories={categories} refresh={refresh} />} />
        <Route path="/question/public/:questionId" element={<PublicQuestionPage categories={categories} refresh={refresh} />} />
        <Route path="/question/my/:questionId" element={<MyQuestionPage stars={stars} refresh={refresh} />} />
        <Route path="/mine" element={<MinePage refresh={refresh} />} />
        <Route path="/saved" element={<SavedPage stars={stars} refresh={refresh} />} />
        <Route path="/submissions" element={<SubmissionsPage />} />
        <Route path="*" element={<HomePage categories={categories} stars={stars} />} />
      </Routes></main></div>
    <nav className="mobile-tabbar"><button className={tab === 'saved' ? 'tab-active' : ''} onClick={() => go('/saved')}><Bookmark size={19} /><span>常看</span></button><button className={tab === 'library' ? 'tab-active' : ''} onClick={() => go('/')}><BookOpen size={19} /><span>分类</span></button><button className={tab === 'mine' ? 'tab-active' : ''} onClick={() => go('/mine')}><Folder size={19} /><span>我的</span></button></nav><button className="mobile-menu-fab" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={20} /> : <span>☰</span>}</button>
    {passwordOpen && <ChangePasswordModal onClose={() => setPasswordOpen(false)} onChanged={() => { setPasswordOpen(false); onLogout('密码已修改，请使用新密码重新登录。'); }} />}
  </div>;
}

function HomePage({ categories, stars }: { categories: PublicCategory[]; stars: StarItem[] }) {
  const navigate = useNavigate();
  const total = useMemo(() => categories.reduce((sum, cat) => sum + cat.question_count, 0), [categories]);
  return <div className="page-wrap home-page"><div className="welcome-line"><div className="welcome-date"><span className="welcome-date-mark" /> {new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}</div><div className="weather-note"><Sparkles size={14} /> 今天也适合向前一步</div></div><section className="hero-card"><div className="hero-content"><div className="hero-overline"><span>YOUR STUDY SPACE</span><i /></div><h1>准备得越充分，<br /><em>发挥就越从容。</em></h1><p>把零散的问题整理起来，让每一次复习<br className="desktop-break" />都更有方向。</p><div className="hero-actions"><button className="primary-button" onClick={() => navigate(categories.length ? `/category/${categories[0].id}` : '/browse')}>开始学习 <ArrowRight size={16} /></button><button className="hero-secondary" onClick={() => navigate('/saved')}><Bookmark size={15} /> 查看收藏</button></div></div><div className="hero-illustration"><div className="hero-circle circle-back" /><div className="hero-circle circle-front" /><div className="hero-orbit orbit-a" /><div className="hero-orbit orbit-b" /><div className="hero-floating-note"><span className="note-small">TODAY'S FOCUS</span><strong>一个好问题<br />值得多想一会。</strong><span className="note-lines"><i /><i /><i /></span></div><div className="hero-mini-card"><span><Check size={12} /></span> 已收藏 {stars.length} 道题</div><div className="hero-star hero-star-a">✳</div><div className="hero-star hero-star-b">✦</div><div className="hero-illustration-caption">LEARN AT YOUR OWN PACE</div></div><div className="hero-index">01 <span /> 06</div></section>
    <section className="stats-row"><div className="stat-block"><div className="stat-icon stat-icon-green"><BookOpen size={17} /></div><div><div className="stat-number">{total}<span> 道</span></div><div className="stat-caption">公共题库总题数</div></div></div><div className="stat-separator" /><div className="stat-block"><div className="stat-icon stat-icon-peach"><Star size={17} /></div><div><div className="stat-number">{stars.length}<span> 道</span></div><div className="stat-caption">已收藏题目</div></div></div><div className="stat-separator" /><div className="stat-block"><div className="stat-icon stat-icon-lilac"><Folder size={17} /></div><div><div className="stat-number">{categories.length}<span> 个</span></div><div className="stat-caption">公共分类</div></div></div></section>
    <section className="section-heading"><div><span className="section-overline">START WHERE YOU ARE</span><h2>选一个方向，开始今天的练习<span className="heading-period">.</span></h2><p>循序渐进，比一下子记住全部更重要。</p></div><button className="link-button" onClick={() => navigate('/browse')}>选题导入 <ArrowRight size={15} /></button></section><section className="category-grid">{categories.map(category => <button key={category.id} className="category-card" onClick={() => navigate(`/category/${category.id}`)}><div className="category-card-icon mint"><BookOpen size={19} /></div><div className="category-card-title">{category.name}</div><div className="category-card-meta"><span>{category.question_count} 道题目</span><span className="category-card-arrow"><ArrowRight size={15} /></span></div><div className="category-card-decoration" /></button>)}</section>{categories.length === 0 && <div className="empty-state"><BookOpen size={24} /><strong>公共题库还是空的</strong><span>管理员导入题目后，这里会展示全部分类。</span></div>}
    <section className="bottom-grid"><div className="quote-panel"><div className="quote-mark">“</div><p>你不必一开始就很厉害，<br />但要开始变得更好。</p><div className="quote-bottom"><span>— ZIG ZIGLAR</span><div className="quote-decoration"><i /><i /><i /><i /><i /></div></div></div></section></div>;
}

function BrowsePage({ categories }: { categories: PublicCategory[] }) {
  const navigate = useNavigate();
  return <div className="page-wrap inner-page"><div className="section-overline">BUILD YOUR OWN BANK</div><div className="saved-heading"><div><h1>选题导入<span className="heading-period">.</span></h1><p>进入分类，勾选想要的题目，批量加入你的个人题库；之后可自由编辑，公共题更新时副本会自动同步。</p></div></div><section className="category-grid">{categories.map(category => <button key={category.id} className="category-card" onClick={() => navigate(`/category/${category.id}?select=1`)}><div className="category-card-icon blue"><Layers3 size={19} /></div><div className="category-card-title">{category.name}</div><div className="category-card-meta"><span>勾选题目导入</span><span className="category-card-arrow"><ArrowRight size={15} /></span></div><div className="category-card-decoration" /></button>)}</section>{categories.length === 0 && <div className="empty-state"><BookOpen size={24} /><strong>公共题库还是空的</strong><span>等管理员导入题目后再来选题。</span></div>}</div>;
}

function CategoryPage({ categories, refresh }: { categories: PublicCategory[]; refresh: () => Promise<void> }) {
  const { categoryId = '' } = useParams();
  const id = Number(categoryId);
  const category = categories.find(item => item.id === id);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [items, setItems] = useState<PublicBrief[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectMode, setSelectMode] = useState(params.get('select') === '1');
  const [selected, setSelected] = useState<number[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  useEffect(() => {
    let live = true; setLoading(true); setError(''); setSelected([]);
    api.publicQuestions(id).then(list => { if (live) setItems(list); }).catch(err => { if (live) setError(errorMessage(err)); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id]);
  const toggle = (questionId: number) => setSelected(current => current.includes(questionId) ? current.filter(x => x !== questionId) : [...current, questionId]);
  const onImported = async (result: ImportResult) => {
    setImportOpen(false); setSelected([]); setSelectMode(false);
    setNotice(`成功导入 ${result.imported.length} 题${result.skipped_public_question_ids.length ? `，跳过 ${result.skipped_public_question_ids.length} 题（已在你的题库中）` : ''}。`);
    await refresh();
  };
  return <div className="page-wrap inner-page"><div className="breadcrumb"><Link to="/">题库首页</Link><ChevronRight size={14} /><span>公共分类</span><ChevronRight size={14} /><strong>{category?.name ?? '分类'}</strong></div><div className="category-page-heading"><div className="category-card-icon mint"><BookOpen size={19} /></div><div><div className="section-overline">PUBLIC COLLECTION</div><h1>{category?.name ?? '公共分类'}</h1><p>共 {items.length} 道题目，点击查看详情，或勾选后批量加入个人题库。</p></div><button className={`outline-button ${selectMode ? 'outline-active' : ''}`} onClick={() => { setSelectMode(!selectMode); setSelected([]); }}><Check size={16} /> {selectMode ? '退出多选' : '多选导入'}</button></div>{error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}{notice && <div className="success-notice"><Check size={16} /> {notice}</div>}{loading ? <Loading label="正在读取题目…" /> : <div className="question-list">{items.map((question, index) => <article className={`question-row ${selectMode ? 'selectable' : ''} ${selected.includes(question.id) ? 'row-selected' : ''}`} key={question.id} onClick={() => selectMode ? toggle(question.id) : navigate(`/question/public/${question.id}`)}>{selectMode ? <span className={`check-box ${selected.includes(question.id) ? 'checked' : ''}`}>{selected.includes(question.id) && <Check size={13} />}</span> : <div className="question-number">{String(index + 1).padStart(2, '0')}</div>}<div className="question-row-main"><h3>{question.title}</h3><div className="question-row-meta"><span>{category?.name ?? '公共题库'}</span></div></div><ChevronRight className="question-chevron" size={16} /></article>)}</div>}{!loading && items.length === 0 && <div className="empty-state"><BookOpen size={24} /><strong>这个分类还没有题目</strong><span>换个分类看看，或稍后再来。</span></div>}{selectMode && <div className="select-bar"><span>已选 <b>{selected.length}</b> 题</span><div><button className="outline-button" onClick={() => setSelected(items.map(item => item.id))}>全选</button><button className="primary-button" disabled={selected.length === 0} onClick={() => setImportOpen(true)}>加入我的题库 <ArrowRight size={15} /></button></div></div>}{importOpen && <ImportModal ids={selected} onClose={() => setImportOpen(false)} onDone={onImported} />}</div>;
}

function PublicQuestionPage({ categories, refresh }: { categories: PublicCategory[]; refresh: () => Promise<void> }) {
  const { questionId = '' } = useParams();
  const navigate = useNavigate();
  const [question, setQuestion] = useState<PublicDetail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true; setQuestion(null); setError(''); setNotice('');
    api.publicQuestion(Number(questionId)).then(detail => { if (live) setQuestion(detail); }).catch(err => { if (live) setError(errorMessage(err)); });
    return () => { live = false; };
  }, [questionId]);
  if (error) return <div className="page-wrap"><div className="error-banner"><CircleAlert size={15} /> {error}</div><div className="empty-state"><BookOpen size={24} /><strong>没有找到这道题</strong><button className="primary-button" onClick={() => navigate('/')}>返回题库</button></div></div>;
  if (!question) return <div className="page-wrap"><Loading label="正在读取题目…" /></div>;
  const copyAnswer = async () => { try { await navigator.clipboard.writeText(question.answer_md); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* 预览环境可能没有剪贴板权限 */ } };
  const onImported = async (result: ImportResult) => {
    setImportOpen(false); await refresh();
    setNotice(result.imported.length ? '已加入你的个人题库，可自由编辑。' : '这道题已在你的题库中，无需重复导入。');
  };
  return <div className="page-wrap inner-page"><div className="breadcrumb"><button className="breadcrumb-back" onClick={() => navigate(`/category/${question.category_id}`)}><ArrowLeft size={14} /> {question.category_name}</button><ChevronRight size={14} /><strong>题目详情</strong></div>{notice && <div className="success-notice"><Check size={16} /> {notice}</div>}<div className="detail-layout"><article className="answer-card"><div className="answer-topline"><div className="detail-category"><span className="mini-category-icon mint"><BookOpen size={15} /></span><span>{question.category_name}</span><i /><span>公共题库</span></div><div className="answer-tools"><button className="detail-tool" onClick={() => setImportOpen(true)}><FolderOpen size={16} /><span>加入我的题库</span></button><button className="detail-tool" onClick={() => setReviewOpen(true)}><Send size={15} /><span>投稿改进</span></button><button className="detail-tool" onClick={copyAnswer}><span>{copied ? '已复制' : '复制答案'}</span></button></div></div><div className="detail-title-wrap"><h1>{question.title}</h1><div className="detail-meta">公共题库 · 管理员维护</div></div><div className="answer-divider" /><div className="answer-content">{renderMarkdown(question.answer_md.split('\n'))}</div></article><aside className="detail-aside"><div className="toc-card"><div className="aside-title">题目信息</div><div className="toc-row">分类：{question.category_name}</div><div className="toc-row">来源：公共题库</div><div className="toc-divider" /><div className="aside-label">想要私有副本？</div><p className="aside-text">加入个人题库后可以自由编辑；公共题更新时，副本标题与答案会自动同步。</p></div><div className="aside-note"><Sparkles size={16} /><p>理解过程，比背下答案<br />更重要。</p><span>TAKE YOUR TIME</span></div></aside></div>{importOpen && <ImportModal ids={[question.id]} onClose={() => setImportOpen(false)} onDone={onImported} />}{reviewOpen && <ReviewModal mode="edit" target={question} categories={categories} onClose={() => setReviewOpen(false)} onDone={() => { setReviewOpen(false); setNotice('投稿已提交，等待管理员审核。可在「我的投稿」查看进度。'); }} />}</div>;
}

function MinePage({ refresh }: { refresh: () => Promise<void> }) {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<MyCategory[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [questions, setQuestions] = useState<MyQuestionBrief[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [categoryModal, setCategoryModal] = useState<{ mode: 'create' | 'edit'; item?: MyCategory } | null>(null);
  const [categoryName, setCategoryName] = useState('');
  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; item?: MyQuestion } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'category' | 'question'; id: number; name: string } | null>(null);
  const load = async (categoryId = selected) => {
    setLoading(true); setError('');
    try {
      const cats = await api.myCategories(); setCategories(cats);
      const useId = categoryId != null && cats.some(cat => cat.id === categoryId) ? categoryId : (cats[0]?.id ?? null);
      setSelected(useId); setQuestions(useId == null ? [] : await api.myQuestions(useId));
    } catch (err) { setError(errorMessage(err)); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(null); }, []);
  const saveCategory = async (event: FormEvent) => {
    event.preventDefault(); if (!categoryName.trim()) return; setError('');
    try {
      if (categoryModal?.mode === 'create') { const created = await api.createMyCategory(categoryName.trim()); await load(created.id); setNotice('分类已创建'); }
      else if (categoryModal?.item) { await api.renameMyCategory(categoryModal.item.id, categoryName.trim()); await load(categoryModal.item.id); setNotice('分类已重命名'); }
      setCategoryModal(null);
    } catch (err) { setError(errorMessage(err)); }
  };
  const removeCategory = (item: MyCategory) => setConfirmDelete({ kind: 'category', id: item.id, name: item.name });
  const moveCategory = async (index: number, delta: number) => {
    const target = index + delta; if (target < 0 || target >= categories.length) return;
    const next = [...categories]; [next[index], next[target]] = [next[target], next[index]];
    setBusy(true); setError('');
    try { const updated = await api.reorderMyCategories(next.map(c => c.id)); setCategories(updated); }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  };
  const moveQuestion = async (index: number, delta: number) => {
    if (selected == null) return;
    const target = index + delta; if (target < 0 || target >= questions.length) return;
    const next = [...questions]; [next[index], next[target]] = [next[target], next[index]];
    setBusy(true); setError('');
    try { const updated = await api.reorderMyQuestions(selected, next.map(q => q.id)); setQuestions(updated); }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  };
  const openEditQuestion = async (item: MyQuestionBrief) => {
    setBusy(true); setError('');
    try { const full = await api.myQuestion(item.id); setEditor({ mode: 'edit', item: full }); }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  };
  const saveQuestion = async (title: string, answer: string, categoryId: number) => {
    if (editor?.mode === 'create') await api.createMyQuestion({ category_id: categoryId, title, answer_md: answer });
    else if (editor?.item) await api.updateMyQuestion(editor.item.id, { category_id: categoryId, title, answer_md: answer });
    await load(categoryId); await refresh();
    setNotice(editor?.mode === 'create' ? '题目已创建' : '题目已更新'); setEditor(null);
  };
  const removeQuestion = (item: MyQuestionBrief) => setConfirmDelete({ kind: 'question', id: item.id, name: item.title });
  const performDelete = async () => {
    if (!confirmDelete) return;
    setError('');
    try {
      if (confirmDelete.kind === 'category') { await api.deleteMyCategory(confirmDelete.id); await load(null); setNotice('分类已删除'); }
      else { await api.deleteMyQuestion(confirmDelete.id); await load(selected); await refresh(); setNotice('题目已删除'); }
      setConfirmDelete(null);
    } catch (err) { setError(errorMessage(err)); setConfirmDelete(null); }
  };
  return <div className="page-wrap inner-page"><div className="section-overline">YOUR PERSONAL SPACE</div><div className="saved-heading"><div><h1>我的题库<span className="heading-period">.</span></h1><p>私有题库，支持排序与跨分类移动；未修改的公共副本自动同步，你改过的副本会保留个人内容。</p></div><button className="primary-button" onClick={() => { setCategoryName(''); setCategoryModal({ mode: 'create' }); }}><Plus size={16} /> 新建分类</button></div>{error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}{notice && <div className="success-notice"><Check size={16} /> {notice}</div>}{loading ? <Loading label="正在读取我的题库…" /> : <div className="mine-layout"><section className="mine-cats"><div className="mine-panel-head"><span>我的分类</span><b>{categories.length}</b></div>{categories.map((item, index) => <div key={item.id} className={`mine-cat-row ${selected === item.id ? 'selected' : ''}`}><button className="mine-cat-select" onClick={() => { setSelected(item.id); void load(item.id); }}><Folder size={15} /><span>{item.name}</span>{item.name_exists && <em title="存在同名分类">同名</em>}</button><div className="mine-cat-actions"><button title="上移" disabled={busy || index === 0} onClick={() => void moveCategory(index, -1)}><ArrowUp size={12} /></button><button title="下移" disabled={busy || index === categories.length - 1} onClick={() => void moveCategory(index, 1)}><ArrowDown size={12} /></button><button title="重命名" onClick={() => { setCategoryName(item.name); setCategoryModal({ mode: 'edit', item }); }}><Pencil size={13} /></button><button title="删除分类" onClick={() => removeCategory(item)}><Trash2 size={13} /></button></div></div>)}{categories.length === 0 && <div className="mine-empty-cat">还没有分类，先新建一个，或去「选题导入」挑几道公共题。</div>}</section><section className="mine-questions"><div className="mine-panel-head"><span>{categories.find(cat => cat.id === selected)?.name ?? '题目'}</span><button className="outline-button" disabled={selected == null} onClick={() => setEditor({ mode: 'create' })}><Plus size={14} /> 新建题目</button></div>{selected == null ? <div className="empty-state"><Folder size={22} /><strong>先创建一个分类</strong><span>题目需要放在分类里。</span></div> : questions.length === 0 ? <div className="empty-state"><BookOpen size={22} /><strong>这个分类还没有题目</strong><span>新建题目，或从公共题库导入。</span></div> : <div className="question-list">{questions.map((question, index) => { const hasUpdate = question.source_public_id != null && question.public_version != null && question.source_version != null && question.public_version > question.source_version; return <article className="question-row" key={question.id} onClick={() => navigate(`/question/my/${question.id}`)}><div className="question-number">{String(index + 1).padStart(2, '0')}</div><div className="question-row-main"><h3>{question.title}</h3><div className="question-row-meta">{question.source_public_id != null ? <span className="source-badge">{question.is_customized ? '来自公共题库 · 已自定义' : '来自公共题库 · 自动同步'}</span> : <span>自建题目</span>}{hasUpdate && <span className="update-badge">公共题已更新至 v{question.public_version}</span>}</div></div><div className="row-end-actions" onClick={event => event.stopPropagation()}><button title="上移" disabled={busy || index === 0} onClick={() => void moveQuestion(index, -1)}><ArrowUp size={13} /></button><button title="下移" disabled={busy || index === questions.length - 1} onClick={() => void moveQuestion(index, 1)}><ArrowDown size={13} /></button><button title="编辑 / 移动分类" disabled={busy} onClick={() => void openEditQuestion(question)}><Pencil size={14} /></button><button title="删除" onClick={() => removeQuestion(question)}><Trash2 size={14} /></button></div><ChevronRight className="question-chevron" size={16} /></article>; })}</div>}</section></div>}{categoryModal && <Modal title={categoryModal.mode === 'create' ? '新建分类' : '重命名分类'} onClose={() => setCategoryModal(null)}><form className="modal-form" onSubmit={saveCategory}><label className="form-field">分类名称<input autoFocus maxLength={255} value={categoryName} onChange={event => setCategoryName(event.target.value)} placeholder="例如：React 高频题" required /></label><div className="modal-actions"><button type="button" className="outline-button" onClick={() => setCategoryModal(null)}>取消</button><button className="primary-button" type="submit">保存</button></div></form></Modal>}{editor && selected != null && <QuestionEditorModal initial={editor.item} categories={categories} initialCategoryId={editor.item?.category_id ?? selected} onClose={() => setEditor(null)} onSave={saveQuestion} />}{confirmDelete && <Modal title={confirmDelete.kind === 'category' ? '删除分类' : '删除题目'} onClose={() => setConfirmDelete(null)}><div className="modal-form"><p className="confirm-text">确定删除{confirmDelete.kind === 'category' ? '分类' : '题目'}「{confirmDelete.name}」？{confirmDelete.kind === 'category' ? '分类下还有题目时不能删除。' : '收藏也会一并移除，此操作不可恢复。'}</p><div className="modal-actions"><button type="button" className="outline-button" onClick={() => setConfirmDelete(null)}>取消</button><button type="button" className="danger-button" onClick={() => void performDelete()}><Trash2 size={15} /> 确认删除</button></div></div></Modal>}</div>;
}

function MyQuestionPage({ stars, refresh }: { stars: StarItem[]; refresh: () => Promise<void> }) {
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
  const id = Number(questionId);
  const starred = stars.some(star => star.user_question_id === id);
  const load = useCallback(async () => {
    try { const [detail, cats, pubCats] = await Promise.all([api.myQuestion(id), api.myCategories(), api.publicCategories()]); setQuestion(detail); setCategories(cats); setPublicCategories(pubCats); }
    catch (err) { setError(errorMessage(err)); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const toggleStar = async () => {
    setBusy(true); setError('');
    try { if (starred) await api.unstar(id); else await api.star(id); await refresh(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  const saveEdit = async (title: string, answer: string, categoryId: number) => {
    if (!question) return;
    await api.updateMyQuestion(question.id, { category_id: categoryId, title, answer_md: answer });
    setEditor(false); setNotice('题目已更新'); await load(); await refresh();
  };
  const syncFromPublic = async () => {
    if (!question) return;
    setBusy(true); setError('');
    try {
      await api.syncMyQuestion(question.id);
      setSyncConfirm(false); setNotice('已同步为最新公共题库版本');
      await load(); await refresh();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  };
  if (error && !question) return <div className="page-wrap"><div className="error-banner"><CircleAlert size={15} /> {error}</div><div className="empty-state"><BookOpen size={24} /><strong>没有找到这道题</strong><button className="primary-button" onClick={() => navigate('/mine')}>返回我的题库</button></div></div>;
  if (!question) return <div className="page-wrap"><Loading label="正在读取题目…" /></div>;
  const categoryName = categories.find(cat => cat.id === question.category_id)?.name ?? '我的题库';
  const hasPublicUpdate = question.source_public_id != null && question.public_version != null && question.source_version != null && question.public_version > question.source_version;
  return <div className="page-wrap inner-page"><div className="breadcrumb"><button className="breadcrumb-back" onClick={() => navigate('/mine')}><ArrowLeft size={14} /> 我的题库</button><ChevronRight size={14} /><span>{categoryName}</span><ChevronRight size={14} /><strong>题目详情</strong></div>{error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}{notice && <div className="success-notice"><Check size={16} /> {notice}</div>}{hasPublicUpdate && <div className="update-banner"><div className="update-banner-text"><Sparkles size={15} /><span>公共题已更新至 <b>v{question.public_version}</b>（当前保留了你在 v{question.source_version} 上的个人编辑，未被覆盖）。</span></div><div className="update-banner-actions"><button className="outline-button" onClick={() => navigate(`/question/public/${question.source_public_id}`)}>查看公共题</button><button className="primary-button" disabled={busy} onClick={() => setSyncConfirm(true)}>同步最新版本</button></div></div>}<div className="detail-layout"><article className="answer-card"><div className="answer-topline"><div className="detail-category"><span className="mini-category-icon mint"><Folder size={15} /></span><span>{categoryName}</span><i /><span>个人题库</span></div><div className="answer-tools"><button className={`detail-tool ${aiOpen ? 'tool-active' : ''}`} onClick={() => setAiOpen(true)}><MessageSquare size={15} /><span>AI 答疑</span></button><button className={`detail-tool ${starred ? 'tool-active' : ''}`} disabled={busy} onClick={toggleStar}><Star size={16} /><span>{starred ? '已收藏' : '收藏'}</span></button><button className="detail-tool" onClick={() => setEditor(true)}><Pencil size={15} /><span>编辑</span></button><button className="detail-tool" onClick={() => setReviewOpen(true)}><Send size={15} /><span>申请收录</span></button></div></div><div className="detail-title-wrap"><h1>{question.title}</h1><div className="detail-meta">{question.source_public_id != null ? <span className="source-badge">{question.is_customized ? `来自公共题库 #${question.source_public_id} · 已自定义（公共更新不覆盖你的修改）` : `来自公共题库 #${question.source_public_id} · 公共题更新时自动同步`}</span> : '自建题目 · 仅自己可见'}</div></div><div className="answer-divider" /><div className="answer-content">{renderMarkdown(question.answer_md.split('\n'))}</div></article><aside className="detail-aside"><div className="toc-card"><div className="aside-title">题目信息</div><div className="toc-row">分类：{categoryName}</div><div className="toc-row">来源：{question.source_public_id != null ? (question.is_customized ? '公共题库副本（已自定义）' : '公共题库副本') : '自建'}</div><div className="toc-divider" /><button className="primary-button ai-aside-btn" onClick={() => setAiOpen(true)}><Sparkles size={14} /> 问问 AI 助手</button><div className="toc-divider" /><div className="aside-label">想分享给大家？</div><p className="aside-text">申请收录到公共题库，管理员审核通过后所有用户都能看到。</p></div><div className="aside-note"><Sparkles size={16} /><p>理解过程，比背下答案<br />更重要。</p><span>TAKE YOUR TIME</span></div></aside></div>{editor && <QuestionEditorModal initial={question} categories={categories} initialCategoryId={question.category_id} onClose={() => setEditor(false)} onSave={saveEdit} />}{reviewOpen && <ReviewModal mode="new" categories={publicCategories} initialTitle={question.title} initialAnswer={question.answer_md} onClose={() => setReviewOpen(false)} onDone={() => { setReviewOpen(false); setNotice('收录申请已提交，可在「我的投稿」查看进度。'); }} />}{syncConfirm && <Modal title="同步最新公共版本" onClose={() => setSyncConfirm(false)}><div className="modal-form"><p className="confirm-text">同步后，这道题的标题和答案将被公共题库最新版（v{question.public_version}）覆盖，你之前的个人修改会丢失，后续公共题更新也会重新自动同步。确定继续吗？</p><div className="modal-actions"><button type="button" className="outline-button" onClick={() => setSyncConfirm(false)}>取消</button><button type="button" className="primary-button" disabled={busy} onClick={() => void syncFromPublic()}>{busy ? '同步中…' : '确认同步'}</button></div></div></Modal>}{aiOpen && <AiChatDrawer question={question} onClose={() => setAiOpen(false)} />}</div>;
}

function SavedPage({ stars, refresh }: { stars: StarItem[]; refresh: () => Promise<void> }) {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const move = async (index: number, delta: number) => {
    const target = index + delta; if (target < 0 || target >= stars.length) return;
    const next = [...stars]; [next[index], next[target]] = [next[target], next[index]];
    setBusy(true); setError('');
    try { await api.reorderStarred(next.map(item => item.id)); await refresh(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  const remove = async (item: StarItem) => {
    setBusy(true); setError('');
    try { await api.unstar(item.user_question_id); await refresh(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return <div className="page-wrap inner-page"><div className="section-overline">YOUR BOOKMARKS</div><div className="saved-heading"><div><h1>常看题库<span className="heading-period">.</span></h1><p>把重要的问题留在手边，复习时更从容。用右侧箭头调整顺序。</p></div><span className="saved-count"><Bookmark size={15} /> {stars.length} 道已收藏</span></div>{error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}<div className="question-list saved-list">{stars.map((item, index) => <article className="question-row" key={item.id} onClick={() => navigate(`/question/my/${item.user_question_id}`)}><div className="question-number">{String(index + 1).padStart(2, '0')}</div><div className="question-row-main"><h3>{item.title}</h3><div className="question-row-meta"><span>{item.category_name}</span>{item.source_public_id != null && <><i /><span className="source-badge">公共副本</span></>}</div></div><div className="row-end-actions" onClick={event => event.stopPropagation()}><button title="上移" disabled={busy || index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /></button><button title="下移" disabled={busy || index === stars.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /></button><button title="取消收藏" disabled={busy} onClick={() => remove(item)}><Bookmark size={14} /></button></div><ChevronRight className="question-chevron" size={16} /></article>)}</div>{stars.length === 0 && <div className="empty-state"><Bookmark size={24} /><strong>还没有收藏题目</strong><span>在个人题目详情页点击「收藏」，把它留在这里。</span></div>}</div>;
}

function SubmissionsPage() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api.myReviews().then(list => { if (live) setReviews(list); }).catch(err => { if (live) setError(errorMessage(err)); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);
  const statusLabel = { pending: '待审核', approved: '已通过', rejected: '已驳回' } as const;
  return <div className="page-wrap inner-page"><div className="section-overline">YOUR CONTRIBUTIONS</div><div className="saved-heading"><div><h1>我的投稿<span className="heading-period">.</span></h1><p>向公共题库提交的新题与改进建议，管理员审核后会展示在这里。</p></div></div>{error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}{loading ? <Loading label="正在读取投稿…" /> : <div className="submission-list">{reviews.map(item => <article className="submission-card" key={item.id}><div className="submission-head"><span className={`type-chip ${item.type}`}>{item.type === 'new_question' ? '新题收录' : '内容改进'}</span><h3>{item.proposed_title}</h3><span className={`status-chip ${item.status}`}>{statusLabel[item.status]}</span></div><p className="submission-reason">{item.reason}</p>{item.admin_note && <div className="submission-note"><b>管理员备注：</b>{item.admin_note}</div>}<div className="submission-foot"><span>提交于 {new Date(item.created_at).toLocaleString('zh-CN', { hour12: false })}</span>{item.reviewed_at && <span>审核于 {new Date(item.reviewed_at).toLocaleString('zh-CN', { hour12: false })}</span>}</div></article>)}</div>}{!loading && reviews.length === 0 && <div className="empty-state"><Inbox size={24} /><strong>还没有投稿</strong><span>在公共题详情页点「投稿改进」，或在自建题详情页点「申请收录」。</span></div>}</div>;
}

function ImportModal({ ids, onClose, onDone }: { ids: number[]; onClose: () => void; onDone: (result: ImportResult) => Promise<void> }) {
  const [categories, setCategories] = useState<MyCategory[]>([]);
  const [target, setTarget] = useState<string>('auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api.myCategories().then(setCategories).catch(err => setError(errorMessage(err))); }, []);
  const submit = async () => {
    setBusy(true); setError('');
    try { const result = await api.importQuestions(ids, target === 'auto' ? null : Number(target)); await onDone(result); }
    catch (err) { setError(errorMessage(err)); setBusy(false); }
  };
  return <Modal title={`加入我的题库（${ids.length} 题）`} onClose={onClose}><div className="modal-form"><label className="form-field">目标分类<select value={target} onChange={event => setTarget(event.target.value)}><option value="auto">自动创建 / 复用同名分类</option>{categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label><p className="form-note">导入后可在「我的题库」自由编辑；重复导入的题目会自动跳过。</p>{error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}<div className="modal-actions"><button className="outline-button" onClick={onClose}>取消</button><button className="primary-button" disabled={busy} onClick={submit}>{busy ? <><LoaderCircle className="spin" size={15} /> 导入中…</> : <>确认导入 <ArrowRight size={15} /></>}</button></div></div></Modal>;
}

function ReviewModal({ mode, target, categories, initialTitle = '', initialAnswer = '', onClose, onDone }: { mode: 'new' | 'edit'; target?: PublicDetail; categories: PublicCategory[]; initialTitle?: string; initialAnswer?: string; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState(initialTitle || target?.title || '');
  const [answer, setAnswer] = useState(initialAnswer || target?.answer_md || '');
  const [categoryId, setCategoryId] = useState<string>(categories[0] ? String(categories[0].id) : '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await api.createReview(mode === 'new'
        ? { type: 'new_question', suggested_category_id: Number(categoryId), proposed_title: title.trim(), proposed_answer_md: answer.trim(), reason: reason.trim() }
        : { type: 'edit_question', target_question_id: target!.id, proposed_title: title.trim(), proposed_answer_md: answer.trim(), reason: reason.trim() });
      onDone();
    } catch (err) { setError(errorMessage(err)); setBusy(false); }
  };
  return <Modal title={mode === 'new' ? '申请收录到公共题库' : '投稿改进'} onClose={onClose} wide><form className="modal-form" onSubmit={submit}>{mode === 'new' ? <label className="form-field">公共分类<select value={categoryId} onChange={event => setCategoryId(event.target.value)} required>{categories.length === 0 && <option value="">公共题库还没有分类</option>}{categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label> : <div className="form-static"><small>目标公共题</small><b>#{target?.id} {target?.title}</b></div>}<label className="form-field">标题<input maxLength={500} value={title} onChange={event => setTitle(event.target.value)} required /></label><label className="form-field">答案（Markdown）<textarea rows={8} value={answer} onChange={event => setAnswer(event.target.value)} required /></label><label className="form-field">投稿理由<textarea rows={2} value={reason} onChange={event => setReason(event.target.value)} placeholder="说明这道题的价值或改进点…" required /></label>{error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}<div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>取消</button><button className="primary-button" type="submit" disabled={busy || (mode === 'new' && !categoryId)}>{busy ? '提交中…' : <>提交投稿 <Send size={14} /></>}</button></div></form></Modal>;
}

function QuestionEditorModal({ initial, categories, initialCategoryId, onClose, onSave }: { initial?: { title: string; answer_md: string }; categories: MyCategory[]; initialCategoryId: number; onClose: () => void; onSave: (title: string, answer: string, categoryId: number) => Promise<void> }) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [answer, setAnswer] = useState(initial?.answer_md ?? '');
  const [categoryId, setCategoryId] = useState<number>(initialCategoryId);
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onSave(title.trim(), answer, categoryId); } catch (err) { setError(errorMessage(err)); setBusy(false); }
  };
  return <Modal title={initial ? '编辑题目' : '新建题目'} onClose={onClose} wide><form className="modal-form" onSubmit={submit}>{categories.length > 0 && <label className="form-field">所属分类<select value={categoryId} onChange={event => setCategoryId(Number(event.target.value))}>{categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label>}<label className="form-field">题目标题<input autoFocus maxLength={500} value={title} onChange={event => setTitle(event.target.value)} placeholder="输入面试题" required /></label><div className="editor-tabs"><button type="button" className={tab === 'edit' ? 'active' : ''} onClick={() => setTab('edit')}>编辑</button><button type="button" className={tab === 'preview' ? 'active' : ''} onClick={() => setTab('preview')}>预览</button></div>{tab === 'edit' ? <label className="form-field">答案（支持 Markdown）<textarea rows={10} value={answer} onChange={event => setAnswer(event.target.value)} placeholder="整理你的思路、关键词或 Markdown 答案…" required /></label> : <div className="md-preview answer-content">{answer.trim() ? renderMarkdown(answer.split('\n')) : <span className="preview-empty">还没有内容</span>}</div>}{error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}<div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>取消</button><button className="primary-button" type="submit" disabled={busy}>{busy ? '保存中…' : <>保存题目 <Check size={15} /></>}</button></div></form></Modal>;
}

function ChangePasswordModal({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 8) { setError('新密码至少需要 8 位。'); return; }
    if (newPassword !== confirmPassword) { setError('两次输入的新密码不一致。'); return; }
    if (newPassword === oldPassword) { setError('新密码不能与当前密码相同。'); return; }
    setBusy(true); setError('');
    try {
      await api.changePassword(oldPassword, newPassword);
      onChanged();
    } catch (err) {
      const msg = errorMessage(err);
      setError(msg === 'Current password is incorrect' ? '当前密码不正确，请重试。' : msg);
      setBusy(false);
    }
  };
  return <Modal title="修改密码" onClose={onClose}><form className="modal-form" onSubmit={submit}><label className="form-field">当前密码<input type="password" autoComplete="current-password" value={oldPassword} onChange={e => setOldPassword(e.target.value)} required /></label><label className="form-field">新密码<input type="password" autoComplete="new-password" minLength={8} maxLength={128} placeholder="至少 8 位" value={newPassword} onChange={e => setNewPassword(e.target.value)} required /></label><label className="form-field">确认新密码<input type="password" autoComplete="new-password" minLength={8} maxLength={128} placeholder="再次输入新密码" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required /></label><p className="form-note">修改成功后，当前及其他设备的登录会话将立即失效，需要使用新密码重新登录。</p>{error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}<div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>取消</button><button className="primary-button" type="submit" disabled={busy}>{busy ? '提交中…' : '确认修改'}</button></div></form></Modal>;
}

function AiChatDrawer({ question, onClose }: { question: MyQuestion; onClose: () => void }) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [draftReply, setDraftReply] = useState('');
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true); setError('');
    try { setMessages(await api.aiMessages(question.id)); }
    catch (err) { setError(errorMessage(err)); }
    finally { setLoading(false); }
  }, [question.id]);

  useEffect(() => {
    void loadHistory();
    return () => { abortRef.current?.abort(); };
  }, [loadHistory]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, draftReply]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;
    setError(''); setInput(''); setStreaming(true); setDraftReply('');
    const optimisticUser: AiMessage = { id: -Date.now(), role: 'user', content: trimmed, created_at: new Date().toISOString() };
    setMessages(prev => [...prev, optimisticUser]);
    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = '';
    await streamAiChat(question.id, trimmed, {
      signal: controller.signal,
      onDelta: delta => { accumulated += delta; setDraftReply(accumulated); },
      onError: msg => { setError(msg); setStreaming(false); },
      onDone: () => {
        if (accumulated) {
          setMessages(prev => [...prev, { id: -(Date.now() + 1), role: 'assistant', content: accumulated, created_at: new Date().toISOString() }]);
        }
        setDraftReply('');
        setStreaming(false);
        void api.aiMessages(question.id).then(setMessages).catch(() => undefined);
      },
    });
  };

  const stop = () => { abortRef.current?.abort(); };
  const quickPrompts = ['用通俗例子讲讲核心原理', '面试官可能会怎么追问？', '帮我提炼 30 秒口述要点'];

  return <div className="ai-drawer-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <aside className="ai-drawer">
      <header className="ai-drawer-head">
        <div>
          <span className="ai-drawer-eyebrow"><Sparkles size={13} /> AI 面试答疑</span>
          <h2>{question.title}</h2>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="关闭"><X size={18} /></button>
      </header>
      <div className="ai-drawer-body">
        {loading ? <Loading label="正在读取对话历史…" /> : <>
          {messages.length === 0 && !draftReply && <div className="ai-empty">
            <Sparkles size={22} />
            <strong>围绕这道题随时向 AI 提问</strong>
            <span>助手已自动读取本题标题与参考答案，你可以追问底层原理、举例或模拟面试官追问。</span>
            <div className="ai-quick-prompts">
              {quickPrompts.map(prompt => <button key={prompt} type="button" onClick={() => void sendMessage(prompt)}>{prompt}</button>)}
            </div>
          </div>}
          {messages.map(msg => <div key={msg.id} className={`ai-msg ${msg.role}`}>
            <div className="ai-msg-role">{msg.role === 'user' ? '你' : 'AI 助手'}</div>
            <div className={`ai-msg-bubble ${msg.role === 'assistant' ? 'answer-content' : ''}`}>
              {msg.role === 'assistant' ? renderMarkdown(msg.content.split('\n')) : msg.content}
            </div>
          </div>)}
          {streaming && <div className="ai-msg assistant">
            <div className="ai-msg-role">AI 助手 <LoaderCircle className="spin" size={12} /></div>
            <div className="ai-msg-bubble answer-content">
              {draftReply ? renderMarkdown(draftReply.split('\n')) : <span className="preview-empty">正在思考…</span>}
            </div>
          </div>}
          {error && <div className="error-banner"><CircleAlert size={15} /> {error}</div>}
          <div ref={bottomRef} />
        </>}
      </div>
      <form className="ai-drawer-foot" onSubmit={e => { e.preventDefault(); void sendMessage(input); }}>
        <textarea rows={2} placeholder="输入你的追问（Enter 发送，Shift+Enter 换行）…" value={input} disabled={streaming} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendMessage(input); } }} />
        {streaming
          ? <button type="button" className="outline-button ai-send-btn" onClick={stop}><Square size={13} /> 停止</button>
          : <button type="submit" className="primary-button ai-send-btn" disabled={!input.trim()}><Send size={14} /> 发送</button>}
      </form>
    </aside>
  </div>;
}

function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section className={`modal ${wide ? 'wide' : ''}`}><header><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="关闭"><X size={17} /></button></header>{children}</section></div>;
}
function Loading({ label }: { label: string }) { return <div className="loading-state"><LoaderCircle className="spin" size={20} /><span>{label}</span></div>; }
function renderMarkdown(lines: string[]) {
  const output: ReactNode[] = []; let inCode = false; let code: string[] = []; let lang = ''; let list: string[] = [];
  const flushList = () => { if (list.length) { output.push(<ul key={`list-${output.length}`}>{list.map((item, index) => <li key={index}>{inline(item)}</li>)}</ul>); list = []; } };
  lines.forEach((raw, index) => { const line = raw.trimEnd(); if (line.startsWith('```')) { flushList(); if (!inCode) { inCode = true; code = []; lang = line.slice(3); } else { output.push(<div className="code-block" key={`code-${index}`}><div className="code-header"><span>{lang || 'CODE'}</span><span>● ● ●</span></div><pre><code>{code.join('\n')}</code></pre></div>); inCode = false; } return; } if (inCode) { code.push(raw); return; } if (!line.trim()) { flushList(); return; } if (line.startsWith('## ')) { flushList(); output.push(<h2 key={index}>{line.slice(3)}</h2>); return; } if (line.startsWith('### ')) { flushList(); output.push(<h3 key={index}>{line.slice(4)}</h3>); return; } if (/^\d+\. /.test(line)) { flushList(); const [number, ...text] = line.split(' '); output.push(<div className="answer-step" key={index}><span>{number.replace('.', '').padStart(2, '0')}</span><p>{inline(text.join(' '))}</p></div>); return; } if (line.startsWith('- ') || line.startsWith('* ')) { list.push(line.slice(2)); return; } flushList(); output.push(<p key={index}>{inline(line)}</p>); }); flushList(); return output;
}
function inline(text: string): ReactNode { return text.split(/(\*\*.*?\*\*|`[^`]+`)/g).map((part, index) => part.startsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : part.startsWith('`') ? <code className="inline-code" key={index}>{part.slice(1, -1)}</code> : part); }