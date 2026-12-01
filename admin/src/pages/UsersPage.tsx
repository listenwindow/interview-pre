import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Plus, RefreshCw, ShieldCheck, Trash2, UserCog } from 'lucide-react';
import { api, errorMessage, type AdminUser } from '../api';
import {
  CredentialModal,
  Empty,
  ErrorBanner,
  Loading,
  Modal,
  Notice,
  PageHeading,
  PanelTitle,
} from '../components/Common';

export function UsersPage({ currentUser }: { currentUser: AdminUser }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [credential, setCredential] = useState<{ username: string; password: string } | null>(null);
  const [filter, setFilter] = useState('all');
  const [passwordTarget, setPasswordTarget] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setUsers(await api.users());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const visible = users.filter(
    (item) => filter === 'all' || (filter === 'active' ? item.is_active : !item.is_active),
  );

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await api.createUser(username.trim());
      setCredential({ username: created.username, password: created.initial_password });
      setUsername('');
      setCreateOpen(false);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = async (user: AdminUser) => {
    if (!window.confirm(`为 ${user.username} 生成新密码？旧密码与已登录会话会立即失效。`)) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.resetPassword(user.id);
      setCredential({ username: result.username, password: result.initial_password });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!passwordTarget) return;
    setBusy(true);
    setError('');
    try {
      await api.setPassword(passwordTarget.id, newPassword);
      setNotice(`已为 ${passwordTarget.username} 设置新密码，旧密码与已登录会话已失效。`);
      setPasswordTarget(null);
      setNewPassword('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (user: AdminUser) => {
    if (user.id === currentUser.id && user.is_active) {
      setError('不能停用当前登录的管理员账号。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.updateUser(user.id, !user.is_active);
      setNotice(`${user.username} 已${user.is_active ? '停用' : '启用'}`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError('');
    try {
      await api.deleteUser(deleteTarget.id);
      setNotice(`账号 ${deleteTarget.username} 已永久删除。`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeading
        eyebrow="ACCOUNT DIRECTORY"
        title="用户管理"
        subtitle="创建普通用户、修改或重置密码、停用或删除不再使用的账号。"
        action={
          <button className="button primary" onClick={() => setCreateOpen(true)}>
            <Plus size={16} /> 创建用户
          </button>
        }
      />
      <ErrorBanner message={error} />
      <Notice message={notice} onClose={() => setNotice('')} />

      <section className="panel users-panel">
        <PanelTitle
          title="账号列表"
          subtitle={`${users.length} 个账号`}
          action={
            <div className="users-tools">
              <select value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="all">全部状态</option>
                <option value="active">已启用</option>
                <option value="inactive">已停用</option>
              </select>
              <button className="icon-only" onClick={() => void load()} title="刷新">
                <RefreshCw size={15} />
              </button>
            </div>
          }
        />

        {loading ? (
          <Loading label="正在读取用户…" />
        ) : (
          <div className="question-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>用户</th>
                  <th>角色</th>
                  <th>状态</th>
                  <th>创建时间</th>
                  <th className="align-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="user-cell">
                        <span className="user-avatar">
                          {user.username.slice(0, 1).toUpperCase()}
                        </span>
                        <span>
                          <b>{user.username}</b>
                          {user.id === currentUser.id && <small>当前账号</small>}
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className={`role-pill ${user.role}`}>
                        {user.role === 'admin' ? '管理员' : '普通用户'}
                      </span>
                    </td>
                    <td>
                      <span className={`status-pill ${user.is_active ? 'enabled' : 'disabled'}`}>
                        <i />
                        {user.is_active ? '已启用' : '已停用'}
                      </span>
                    </td>
                    <td className="muted-cell">
                      {user.created_at
                        ? new Date(user.created_at).toLocaleString('zh-CN', { hour12: false })
                        : '—'}
                    </td>
                    <td>
                      <div className="user-actions">
                        <button
                          className="button secondary tiny"
                          disabled={busy}
                          onClick={() => {
                            setPasswordTarget(user);
                            setNewPassword('');
                          }}
                        >
                          <UserCog size={13} /> 修改密码
                        </button>
                        <button
                          className="button secondary tiny"
                          disabled={busy}
                          onClick={() => void reset(user)}
                        >
                          <KeyRound size={13} /> 重置密码
                        </button>
                        <button
                          className={`button tiny ${user.is_active ? 'danger-outline' : 'success-outline'}`}
                          disabled={busy || (user.id === currentUser.id && user.is_active)}
                          onClick={() => void toggle(user)}
                        >
                          {user.is_active ? '停用' : '启用'}
                        </button>
                        <button
                          className="button tiny danger-outline"
                          disabled={busy || user.id === currentUser.id || user.role === 'admin'}
                          title={
                            user.id === currentUser.id
                              ? '不能删除当前登录的管理员账号'
                              : user.role === 'admin'
                                ? '不能删除管理员账号'
                                : '永久删除该账号及其私有数据'
                          }
                          onClick={() => setDeleteTarget(user)}
                        >
                          <Trash2 size={13} /> 删除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 && (
              <Empty label="没有符合条件的账号" detail="试试切换状态筛选。" />
            )}
          </div>
        )}
      </section>

      <div className="security-hint">
        <ShieldCheck size={16} />
        <span>初始密码只在创建/重置响应中显示一次，请通过安全渠道交给用户。</span>
      </div>

      {createOpen && (
        <Modal title="创建普通用户" onClose={() => setCreateOpen(false)}>
          <form className="modal-form" onSubmit={create}>
            <label>
              用户名
              <input
                autoFocus
                maxLength={100}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="输入新用户名"
                required
              />
            </label>
            <p className="form-note">系统会自动生成随机初始密码，创建后请立即复制并交给用户。</p>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setCreateOpen(false)}
              >
                取消
              </button>
              <button className="button primary" disabled={busy}>
                {busy ? '创建中…' : '创建用户'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {credential && (
        <CredentialModal credential={credential} onClose={() => setCredential(null)} />
      )}

      {passwordTarget && (
        <Modal
          title={`修改密码 · ${passwordTarget.username}`}
          onClose={() => setPasswordTarget(null)}
        >
          <form className="modal-form" onSubmit={savePassword}>
            <label>
              新密码
              <input
                type="password"
                autoFocus
                minLength={8}
                maxLength={128}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="至少 8 位"
                required
              />
            </label>
            <p className="form-note">
              保存后新密码立即生效、旧密码与已登录会话失效；请通过安全渠道告知该用户。
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setPasswordTarget(null)}
              >
                取消
              </button>
              <button className="button primary" disabled={busy}>
                {busy ? '保存中…' : '保存新密码'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deleteTarget && (
        <Modal title={`删除账号 · ${deleteTarget.username}`} onClose={() => setDeleteTarget(null)}>
          <div className="modal-form">
            <p className="form-note">
              确定永久删除用户「<b>{deleteTarget.username}</b>
              」？该用户的个人分类、个人题库、收藏、AI 对话与投稿记录将被一并删除，此操作不可恢复。
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="button danger-outline"
                disabled={busy}
                onClick={() => void confirmDelete()}
              >
                <Trash2 size={14} /> {busy ? '删除中…' : '确认删除'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
