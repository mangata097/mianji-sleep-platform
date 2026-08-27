import { useEffect, useState } from 'react';
import { api } from './api';
import AuthView from './AuthView';
import { Privacy, Terms } from './Legal';
import Platform from './Platform';
import type { User } from './types';

function InviteAccept({ token, onDone }: { token: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('接受后，空间所有者可持续查看和导出你的全部日志与趋势，直到你退出或对方撤销授权。');
  async function accept() {
    setBusy(true);
    try { await api('/api/invitations/accept', { method: 'POST', body: JSON.stringify({ token }) }); setMessage('邀请已接受，正在进入你的睡眠空间……'); window.setTimeout(onDone, 800); }
    catch (error) { setMessage((error as Error).message); setBusy(false); }
  }
  return <main className="center-page"><section className="accept-card"><div className="brand"><i>◐</i> 眠迹</div><span className="eyebrow">成员邀请</span><h1>持续共享睡眠日志</h1><p>{message}</p><button className="primary" disabled={busy} onClick={() => void accept()}>{busy ? '正在接受…' : '接受邀请'}</button><a href="/">暂不接受</a></section></main>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const path = window.location.pathname;

  async function check() {
    setChecking(true);
    try { const result = await api<{ user: User }>('/api/auth/me'); setUser(result.user); }
    catch { setUser(null); }
    finally { setChecking(false); }
  }
  useEffect(() => { void check(); }, []);

  if (path === '/privacy') return <Privacy />;
  if (path === '/terms') return <Terms />;
  if (checking) return <main className="loading"><div className="brand"><i>◐</i> 眠迹</div><p>正在加载个人睡眠空间……</p></main>;
  if (!user) return <AuthView onAuthenticated={() => void check()} />;
  const invite = path.match(/^\/invite\/([^/]+)$/);
  if (invite) return <InviteAccept token={decodeURIComponent(invite[1])} onDone={() => { window.location.href = '/'; }} />;
  return <Platform user={user} onLoggedOut={() => setUser(null)} />;
}
