import { useState, type ReactNode } from 'react';
import {
  Check,
  CircleAlert as CircleAlertIcon,
  ClipboardList,
  FolderOpen,
  LoaderCircle,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';

export function PageHeading({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="page-eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}

export function Metric({
  icon,
  label,
  value,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  tone: string;
}) {
  return (
    <div className="metric-card">
      <span className={`metric-icon ${tone}`}>{icon}</span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
      <span className="metric-dots">•••</span>
    </div>
  );
}

export function PanelTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="panel-title">
      <div>
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return message ? (
    <div className="error-banner">
      <CircleAlertIcon size={16} /> {message}
    </div>
  ) : null;
}

export function Notice({
  message,
  kind = 'success',
  onClose,
}: {
  message: string;
  kind?: 'success' | 'error';
  onClose: () => void;
}) {
  if (!message) return null;
  return (
    <div className={`notice ${kind}`}>
      <span>{kind === 'success' ? <Check size={16} /> : <CircleAlertIcon size={16} />}</span>
      {message}
      <button onClick={onClose}>
        <X size={15} />
      </button>
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className={`modal ${wide ? 'wide' : ''}`}>
        <header>
          <h2>{title}</h2>
          <button className="icon-only" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function CredentialModal({
  credential,
  onClose,
}: {
  credential: { username: string; password: string };
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `用户名：${credential.username}\n初始密码：${credential.password}`,
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Modal title="账号已创建" onClose={onClose}>
      <div className="credential-warning">
        <ShieldCheck size={18} />
        <span>初始密码只会显示这一次，请复制并通过安全渠道交给用户。</span>
      </div>
      <div className="credential-box">
        <small>用户名</small>
        <b>{credential.username}</b>
        <small>随机初始密码</small>
        <code>{credential.password}</code>
      </div>
      <div className="modal-actions">
        <button className="button secondary" onClick={onClose}>
          关闭
        </button>
        <button className="button primary" onClick={() => void copy()}>
          {copied ? (
            <>
              <Check size={15} /> 已复制
            </>
          ) : (
            '复制账号信息'
          )}
        </button>
      </div>
    </Modal>
  );
}

export function AccessDenied({ onLogout }: { onLogout: () => void }) {
  return (
    <div className="denied">
      <ShieldCheck size={36} />
      <h1>此账号不是管理员</h1>
      <p>普通用户不能访问管理后台。</p>
      <button className="button secondary" onClick={onLogout}>
        <LogOut size={15} /> 退出登录
      </button>
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="loading">
      <LoaderCircle className="spin" size={20} />
      <span>{label}</span>
    </div>
  );
}

export function Empty({ label, detail }: { label: string; detail: string }) {
  return (
    <div className="empty">
      <FolderOpen size={23} />
      <b>{label}</b>
      <span>{detail}</span>
    </div>
  );
}

export function CircleAlert({ size = 16 }: { size?: number }) {
  return (
    <span className="alert-mark" style={{ width: size, height: size }}>
      !
    </span>
  );
}

export function FileCode({ size = 15 }: { size?: number }) {
  return <ClipboardList size={size} />;
}
