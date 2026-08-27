import { useEffect, useState } from 'react';
import { api } from './api';

interface Props { onAuthenticated: () => void }

export default function AuthView({ onAuthenticated }: Props) {
  const [channel, setChannel] = useState<'email' | 'phone'>('email');
  const [target, setTarget] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [code, setCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [devCode, setDevCode] = useState('');
  const [capabilities, setCapabilities] = useState({ emailEnabled: true, phoneEnabled: false, devCodeVisible: false });

  useEffect(() => { api<typeof capabilities>('/api/auth/capabilities').then(setCapabilities).catch(() => undefined); }, []);

  async function requestCode() {
    setBusy(true); setMessage('');
    try {
      const result = await api<{ challengeId: string; devCode?: string }>('/api/auth/request-code', { method: 'POST', body: JSON.stringify({ channel, target, consent }) });
      setChallengeId(result.challengeId); setDevCode(result.devCode || ''); setMessage('验证码已发送，有效期 10 分钟。');
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }

  async function verify() {
    setBusy(true); setMessage('');
    try {
      await api('/api/auth/verify-code', { method: 'POST', body: JSON.stringify({ challengeId, code, displayName }) });
      onAuthenticated();
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }

  const enabled = channel === 'email' ? capabilities.emailEnabled : capabilities.phoneEnabled;
  return <main className="auth-shell">
    <section className="auth-visual"><div className="moon" /><p>MIANJI · 睡眠日志</p><h1>把每一晚，<br />还给长期趋势。</h1><span>独立账号 · 自动草稿 · 原图与日志自主保存</span></section>
    <section className="auth-panel">
      <div className="auth-card">
        <div className="brand"><i>◐</i> 眠迹</div>
        <h2>{challengeId ? '输入验证码' : '登录或创建账号'}</h2>
        <p>{challengeId ? `验证码已发送至 ${target}` : '首次验证成功会自动创建个人睡眠空间。'}</p>
        {!challengeId ? <>
          <div className="segmented"><button className={channel === 'email' ? 'active' : ''} onClick={() => setChannel('email')}>邮箱</button><button className={channel === 'phone' ? 'active' : ''} onClick={() => setChannel('phone')}>手机号</button></div>
          <label className="auth-field"><span>{channel === 'email' ? '邮箱地址' : '国际手机号'}</span><input value={target} onChange={(event) => setTarget(event.target.value)} placeholder={channel === 'email' ? 'name@example.com' : '+8613812345678'} /></label>
          <label className="auth-field"><span>显示名称（首次注册使用）</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="例如：西西" /></label>
          <label className="consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>我已阅读并同意<a href="/privacy">隐私政策</a>和<a href="/terms">使用条款</a>，同意处理睡眠健康数据。</span></label>
          {!enabled && <div className="auth-warning">管理员尚未配置该验证渠道，请改用另一种方式。</div>}
          <button className="primary" disabled={busy || !enabled || !consent || !target} onClick={() => void requestCode()}>{busy ? '正在发送…' : '获取验证码'}</button>
        </> : <>
          <label className="auth-field"><span>6 位验证码</span><input inputMode="numeric" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} placeholder="000000" /></label>
          {devCode && <div className="dev-code">本地验收验证码：<b>{devCode}</b></div>}
          <button className="primary" disabled={busy || code.length !== 6} onClick={() => void verify()}>{busy ? '正在验证…' : '登录'}</button>
          <button className="text-button" onClick={() => { setChallengeId(''); setCode(''); setDevCode(''); }}>更换账号</button>
        </>}
        {message && <div className="auth-message">{message}</div>}
      </div>
    </section>
  </main>;
}
