import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Check, CircleAlert, LoaderCircle, ShieldCheck } from 'lucide-react';
import { api, errorMessage, type Me } from '../api';

export function LoginPage({
  onLogin,
  initialNotice = '',
}: {
  onLogin: (user: Me) => void;
  initialNotice?: string;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const me = await api.login(username, password);
      onLogin(me);
      navigate('/', { replace: true });
    } catch (err) {
      setError(
        (err as { status?: number }).status === 401
          ? '用户名或密码不正确，请重试。'
          : errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-art">
        <div className="login-art-noise" />
        <div className="login-art-brand">
          <div className="brand-mark">
            <BookOpen size={19} />
          </div>
          <span>INTERVIEW PREP</span>
        </div>
        <div className="login-orbit orbit-one" />
        <div className="login-orbit orbit-two" />
        <div className="login-art-copy">
          <div className="eyebrow">
            <span className="eyebrow-line" /> YOUR NEXT CHAPTER STARTS HERE
          </div>
          <h1>
            把每一次准备
            <br />
            <em>变成从容。</em>
          </h1>
          <p>
            收藏好问题，整理好思路。
            <br />
            下一次面试，你会比想象中更有把握。
          </p>
          <div className="login-art-dots">
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
        <div className="login-art-foot">
          <span>个人面试题库</span>
          <span>01 / 03</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-mobile-brand">
          <div className="brand-mark">
            <BookOpen size={18} />
          </div>
          <span>INTERVIEW PREP</span>
        </div>
        <div className="login-form-wrap">
          <div className="login-kicker">欢迎回来</div>
          <h2>登录你的题库</h2>
          <p className="login-intro">继续积累，离理想的下一站更近一点。</p>
          {initialNotice && (
            <div className="success-notice">
              <Check size={15} /> {initialNotice}
            </div>
          )}
          <form onSubmit={submit}>
            <label className="field-label" htmlFor="username">
              用户名
            </label>
            <div className="input-wrap">
              <span className="input-prefix">@</span>
              <input
                id="username"
                autoComplete="username"
                placeholder="输入你的用户名"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
            <div className="field-label-row">
              <label className="field-label" htmlFor="password">
                密码
              </label>
              <button
                className="text-button"
                type="button"
                onClick={() => setError('请联系管理员重置密码。')}
              >
                忘记密码？
              </button>
            </div>
            <div className="input-wrap">
              <input
                id="password"
                autoComplete="current-password"
                type={show ? 'text' : 'password'}
                placeholder="输入你的密码"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button className="show-password" type="button" onClick={() => setShow(!show)}>
                {show ? '隐藏' : '显示'}
              </button>
            </div>
            {error && (
              <div className="error-banner">
                <CircleAlert size={15} /> {error}
              </div>
            )}
            <button className="primary-button login-submit" type="submit" disabled={busy}>
              {busy ? (
                <>
                  <LoaderCircle className="spin" size={16} /> 正在登录
                </>
              ) : (
                <>
                  登录 <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>
          <div className="login-divider">
            <span />
            <b>专注准备，不被打扰</b>
            <span />
          </div>
          <div className="login-security">
            <ShieldCheck size={15} />
            <span>账号由管理员创建 · 你的学习内容仅对你可见</span>
          </div>
        </div>
        <div className="login-panel-foot">
          <span>© 2026 Interview Prep</span>
          <span>用心准备，稳稳发挥。</span>
        </div>
      </section>
    </main>
  );
}
