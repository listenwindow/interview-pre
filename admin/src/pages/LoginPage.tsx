import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CircleAlert, KeyRound, LoaderCircle, ShieldCheck, Users } from 'lucide-react';
import { api, errorMessage, type AdminUser } from '../api';

export function LoginPage({
  onLogin,
  initialError,
}: {
  onLogin: (user: AdminUser) => void;
  initialError: string;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const logged = await api.login(username, password);
      if (logged.role !== 'admin') {
        await api.logout().catch(() => undefined);
        throw new Error('此账号没有管理后台权限。');
      }
      onLogin(logged);
      navigate('/');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-screen">
      <div className="login-decoration decor-a" />
      <div className="login-decoration decor-b" />
      <section className="login-card">
        <div className="login-logo">
          <span className="logo-shield">
            <ShieldCheck size={20} />
          </span>
          <div>
            <strong>INTERVIEW PREP</strong>
            <small>ADMINISTRATION</small>
          </div>
        </div>
        <div className="login-heading">
          <div className="login-eyebrow">WORKSPACE ACCESS</div>
          <h1>
            欢迎回来<span>。</span>
          </h1>
          <p>登录管理后台，继续维护你的面试题库。</p>
        </div>
        <form onSubmit={submit} className="login-form">
          <label>
            管理员用户名
            <div className="login-input">
              <Users size={17} />
              <input
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="输入管理员用户名"
                required
              />
            </div>
          </label>
          <label>
            密码
            <div className="login-input">
              <KeyRound size={17} />
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="输入密码"
                required
              />
            </div>
          </label>
          {(error || initialError) && (
            <div className="error-banner">
              <CircleAlert size={16} />
              {error || initialError}
            </div>
          )}
          <button className="login-submit" disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle className="spin" size={17} /> 正在登录
              </>
            ) : (
              <>
                登录管理后台 <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>
        <div className="login-foot">
          <ShieldCheck size={15} />
          <span>仅管理员账号可访问 · 会话使用安全 Cookie 与 Token 凭证</span>
        </div>
      </section>
      <div className="login-copyright">INTERVIEW PREP · 管理工作区</div>
    </div>
  );
}
