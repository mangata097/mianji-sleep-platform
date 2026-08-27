import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { Card, Empty, Field, Toast } from './components';
import { beforeWaterOptions, emptyPayload, fieldValue, mergePayload, metricDefs, napOptions, ratingOptions, waterOptions } from './model';
import type { Bootstrap, LogPayload, LogRecord, Member, Section, User } from './types';

type Tab = 'today' | 'logs' | 'trends' | 'me';

function today() { return new Date().toISOString().slice(0, 10); }

function mergeOcr(current: LogPayload, parsed: any) {
  return mergePayload(current, { sleep: parsed?.sleep || {}, daytime: parsed?.daytime || {} });
}

export default function Platform({ user, onLoggedOut }: { user: User; onLoggedOut: () => void }) {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [tab, setTab] = useState<Tab>('today');
  const [subjectId, setSubjectId] = useState(user.id);
  const [logDate, setLogDate] = useState(today());
  const [logs, setLogs] = useState<LogRecord[]>([]);
  const [form, setForm] = useState<LogPayload>(emptyPayload());
  const [logStatus, setLogStatus] = useState<'draft' | 'completed'>('draft');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState('');
  const [notice, setNotice] = useState('');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrText, setOcrText] = useState('');
  const [metricIndex, setMetricIndex] = useState(0);
  const [range, setRange] = useState(30);
  const [inviteChannel, setInviteChannel] = useState<'email' | 'phone'>('email');
  const [inviteTarget, setInviteTarget] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const loaded = useRef(false);
  const editRevision = useRef(0);

  function toast(message: string) { setNotice(message); window.setTimeout(() => setNotice(''), 2200); }
  const members = boot?.members || [{ id: user.id, displayName: user.displayName, relation: 'self' } as Member];
  const selectedMember = members.find((member) => member.id === subjectId) || members[0];
  const readOnly = subjectId !== user.id;

  async function loadBootstrap() {
    try { setBoot(await api<Bootstrap>('/api/bootstrap')); }
    catch (error) { toast((error as Error).message); }
  }

  async function loadLogs(nextSubjectId = subjectId, nextDate = logDate) {
    try {
      const result = await api<{ logs: LogRecord[] }>(`/api/logs?subjectId=${encodeURIComponent(nextSubjectId)}`);
      setLogs(result.logs);
      const record = result.logs.find((item) => item.logDate === nextDate);
      setForm(record ? mergePayload(emptyPayload(), record.payload) : emptyPayload());
      setLogStatus(record?.status || 'draft');
      editRevision.current += 1; setDirty(false); setLastSaved(record?.updatedAt || ''); loaded.current = true;
    } catch (error) { toast((error as Error).message); }
  }

  useEffect(() => { void loadBootstrap(); }, []);
  useEffect(() => { void loadLogs(subjectId, logDate); }, [subjectId, logDate]);

  async function save(nextStatus: 'draft' | 'completed' = logStatus, quiet = false) {
    if (readOnly) return true;
    if (saving) return false;
    const revisionAtStart = editRevision.current;
    setSaving(true);
    try {
      const result = await api<{ log: LogRecord }>(`/api/logs/${logDate}`, { method: 'PUT', body: JSON.stringify({ status: nextStatus, payload: form }) });
      setLogStatus(result.log.status); setLastSaved(result.log.updatedAt); if (editRevision.current === revisionAtStart) setDirty(false);
      setLogs((current) => [result.log, ...current.filter((item) => item.logDate !== result.log.logDate)].sort((a, b) => b.logDate.localeCompare(a.logDate)));
      if (!quiet) toast(nextStatus === 'completed' ? '今日日志已完成，仍可继续编辑' : '草稿已保存');
      return true;
    } catch (error) { toast((error as Error).message); return false; }
    finally { setSaving(false); }
  }

  async function changeDate(nextDate: string) {
    if (nextDate === logDate) return;
    if (dirty && !(await save(logStatus, true))) return;
    loaded.current = false; setDirty(false); setLogDate(nextDate);
  }

  async function changeSubject(nextSubjectId: string) {
    if (nextSubjectId === subjectId) return;
    if (dirty && !readOnly && !(await save(logStatus, true))) return;
    loaded.current = false; setDirty(false); setSubjectId(nextSubjectId);
  }

  useEffect(() => {
    if (!loaded.current || !dirty || readOnly || saving) return;
    const timer = window.setTimeout(() => void save(logStatus, true), 1400);
    return () => window.clearTimeout(timer);
  }, [form, dirty, readOnly, logStatus, saving]);

  function update(section: keyof LogPayload, key: string, value: string | boolean | string[]) {
    editRevision.current += 1;
    setForm((current) => ({ ...current, [section]: { ...current[section], [key]: value } }));
    setDirty(true);
  }

  async function runOcr(fileList: FileList | null) {
    if (!fileList?.length || readOnly) return;
    setOcrBusy(true); setOcrText('');
    const body = new FormData();
    body.set('logDate', logDate);
    Array.from(fileList).forEach((file) => body.append('files', file));
    try {
      const result = await api<{ uploads: Array<{ originalName: string; ocrText: string; parsed: any; status: string }> }>('/api/uploads/ocr', { method: 'POST', body });
      let next = form;
      for (const item of result.uploads) next = mergeOcr(next, item.parsed);
      editRevision.current += 1; setForm(next); setDirty(true);
      setOcrText(result.uploads.map((item) => `【${item.originalName}】\n${item.ocrText || '识别失败，请手动补充'}`).join('\n\n'));
      toast('识别完成，结果已填入并将自动暂存');
    } catch (error) { toast((error as Error).message); }
    finally { setOcrBusy(false); }
  }

  async function createInvite() {
    try {
      const result = await api<{ token: string }>('/api/invitations', { method: 'POST', body: JSON.stringify({ channel: inviteChannel, target: inviteTarget }) });
      const link = `${window.location.origin}/invite/${result.token}`;
      setInviteLink(link); setInviteTarget(''); await navigator.clipboard?.writeText(link).catch(() => undefined); toast('邀请链接已生成并复制');
      await loadBootstrap();
    } catch (error) { toast((error as Error).message); }
  }

  async function addTag() {
    if (!tagDraft.trim()) return;
    try { await api('/api/tags', { method: 'POST', body: JSON.stringify({ label: tagDraft }) }); setTagDraft(''); await loadBootstrap(); }
    catch (error) { toast((error as Error).message); }
  }

  async function removeTag(id: string) {
    await api(`/api/tags/${id}`, { method: 'DELETE' }); await loadBootstrap();
  }

  async function leaveSpace(id: string) {
    if (!window.confirm('退出后，对方将不能继续查看和导出你的日志。确认退出？')) return;
    await api(`/api/memberships/${id}`, { method: 'DELETE' }); await loadBootstrap(); toast('已退出并撤销共享');
  }

  async function revokeMember(id: string) {
    if (!window.confirm('确认移除该成员的持续共享授权？')) return;
    await api(`/api/members/${id}`, { method: 'DELETE' }); await loadBootstrap(); setSubjectId(user.id); toast('成员授权已撤销');
  }

  async function logout() { await api('/api/auth/logout', { method: 'POST', body: '{}' }); onLoggedOut(); }

  function toggleEnvironment(label: string) {
    const list = Array.isArray(form.bedtime.environmentTags) ? form.bedtime.environmentTags as string[] : [];
    update('bedtime', 'environmentTags', list.includes(label) ? list.filter((item) => item !== label) : [...list, label]);
  }

  function printDaily() { setTab('today'); window.setTimeout(() => window.print(), 150); }
  const savedLabel = saving ? '正在云端保存…' : dirty ? '有未保存修改' : lastSaved ? `已自动保存 ${new Date(lastSaved).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '尚未保存';

  const metric = metricDefs[metricIndex];
  const trendValues = useMemo(() => [...logs].reverse().slice(-range).map((record) => {
    const raw = record.payload[metric[1]]?.[metric[2]];
    const number = Number(raw);
    return { date: record.logDate.slice(5), value: Number.isFinite(number) ? number : 0 };
  }).filter((item) => item.value > 0), [logs, metricIndex, range]);
  const trendMax = Math.max(1, ...trendValues.map((item) => item.value));

  return <main className="app-shell">
    <header className="hero">
      <div className="topline"><div className="brand"><i>◐</i> 眠迹</div><button className="account-button" onClick={() => setTab('me')}>{selectedMember.displayName.slice(0, 1)}</button></div>
      <div className="hero-main"><div><p>个人睡眠空间</p><h1>{selectedMember.displayName}的睡眠日志</h1><span>{readOnly ? '成员持续授权 · 只读查看与导出' : savedLabel}</span></div><label className="date-picker"><span>日志日期</span><input type="date" value={logDate} onChange={(event) => void changeDate(event.target.value)} /></label></div>
      {members.length > 1 && <select className="member-select" value={subjectId} onChange={(event) => void changeSubject(event.target.value)}>{members.map((member) => <option value={member.id} key={member.id}>{member.displayName}{member.relation === 'self' ? '（本人）' : ''}</option>)}</select>}
    </header>

    <section className="page-content">
      {tab === 'today' && <div className="stack print-area">
        <div className="draft-banner"><div><b>{logStatus === 'completed' ? '✓ 已完成' : '● 草稿'}</b><span>{savedLabel}</span></div><div className="draft-actions">{logStatus === 'completed' && <button onClick={() => { editRevision.current += 1; setLogStatus('draft'); setDirty(true); }}>改为草稿</button>}<button onClick={() => void save('draft')}>保存草稿</button><button className="accent" onClick={() => void save('completed')}>完成今日日志</button></div></div>

        <Card number="01" title="华为截图与昨夜睡眠" dark action={<label className="upload-compact">{ocrBusy ? '识别中…' : '上传 1–5 张'}<input type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={readOnly || ocrBusy} onChange={(event) => void runOcr(event.target.files)} /></label>}>
          <p className="helper">原图保存在本机服务器持久卷中；中文 OCR 在服务器内离线执行。结果请复核，随后会自动保存为草稿。</p>
          <div className="form-grid sleep-grid">
            <Field label="入睡时间" type="time" value={fieldValue(form.sleep, 'startTime')} onChange={(v) => update('sleep', 'startTime', v)} disabled={readOnly}/><Field label="醒来时间" type="time" value={fieldValue(form.sleep, 'endTime')} onChange={(v) => update('sleep', 'endTime', v)} disabled={readOnly}/>
            <Field label="睡眠时长（min）" type="number" value={fieldValue(form.sleep, 'durationMin')} onChange={(v) => update('sleep', 'durationMin', v)} disabled={readOnly}/><Field label="睡眠得分" type="number" value={fieldValue(form.sleep, 'score')} onChange={(v) => update('sleep', 'score', v)} disabled={readOnly}/>
            <Field label="超过用户（%）" type="number" value={fieldValue(form.sleep, 'percentile')} onChange={(v) => update('sleep', 'percentile', v)} disabled={readOnly}/><Field label="星级" options={['1','2','3','4','5']} value={fieldValue(form.sleep, 'starRating')} onChange={(v) => update('sleep', 'starRating', v)} disabled={readOnly}/>
            <Field label="深睡（min）" type="number" value={fieldValue(form.sleep, 'deepMin')} onChange={(v) => update('sleep', 'deepMin', v)} disabled={readOnly}/><Field label="浅睡（min）" type="number" value={fieldValue(form.sleep, 'lightMin')} onChange={(v) => update('sleep', 'lightMin', v)} disabled={readOnly}/>
            <Field label="快速眼动（min）" type="number" value={fieldValue(form.sleep, 'remMin')} onChange={(v) => update('sleep', 'remMin', v)} disabled={readOnly}/><Field label="深睡比例（%）" type="number" value={fieldValue(form.sleep, 'deepRatio')} onChange={(v) => update('sleep', 'deepRatio', v)} disabled={readOnly}/>
            <Field label="浅睡比例（%）" type="number" value={fieldValue(form.sleep, 'lightRatio')} onChange={(v) => update('sleep', 'lightRatio', v)} disabled={readOnly}/><Field label="REM 比例（%）" type="number" value={fieldValue(form.sleep, 'remRatio')} onChange={(v) => update('sleep', 'remRatio', v)} disabled={readOnly}/>
            <Field label="清醒次数" type="number" value={fieldValue(form.sleep, 'awakeCount')} onChange={(v) => update('sleep', 'awakeCount', v)} disabled={readOnly}/><Field label="深睡连续性" type="number" value={fieldValue(form.sleep, 'deepContinuity')} onChange={(v) => update('sleep', 'deepContinuity', v)} disabled={readOnly}/>
            <Field label="呼吸质量" type="number" value={fieldValue(form.sleep, 'breathingQuality')} onChange={(v) => update('sleep', 'breathingQuality', v)} disabled={readOnly}/><Field label="平均心率" type="number" value={fieldValue(form.sleep, 'averageHeartRate')} onChange={(v) => update('sleep', 'averageHeartRate', v)} disabled={readOnly}/>
            <Field label="静息心率" type="number" value={fieldValue(form.sleep, 'restingHeartRate')} onChange={(v) => update('sleep', 'restingHeartRate', v)} disabled={readOnly}/><Field label="HRV（ms）" type="number" value={fieldValue(form.sleep, 'hrv')} onChange={(v) => update('sleep', 'hrv', v)} disabled={readOnly}/>
            <Field label="平均血氧（%）" type="number" value={fieldValue(form.sleep, 'spo2')} onChange={(v) => update('sleep', 'spo2', v)} disabled={readOnly}/><Field label="平均呼吸率" type="number" value={fieldValue(form.sleep, 'respiratoryRate')} onChange={(v) => update('sleep', 'respiratoryRate', v)} disabled={readOnly}/>
            <Field label="深睡块数" type="number" value={fieldValue(form.sleep, 'deepBlockCount')} onChange={(v) => update('sleep', 'deepBlockCount', v)} disabled={readOnly}/><Field label="最长深睡块（min）" type="number" value={fieldValue(form.sleep, 'longestDeepBlockMin')} onChange={(v) => update('sleep', 'longestDeepBlockMin', v)} disabled={readOnly}/>
            <Field label="最长深睡块时段" value={fieldValue(form.sleep, 'longestDeepBlockRange')} placeholder="04:09–04:48" onChange={(v) => update('sleep', 'longestDeepBlockRange', v)} disabled={readOnly}/><Field label="次长深睡块（min）" type="number" value={fieldValue(form.sleep, 'secondDeepBlockMin')} onChange={(v) => update('sleep', 'secondDeepBlockMin', v)} disabled={readOnly}/>
            <Field label="次长深睡块时段" value={fieldValue(form.sleep, 'secondDeepBlockRange')} placeholder="02:34–03:04" onChange={(v) => update('sleep', 'secondDeepBlockRange', v)} disabled={readOnly}/><Field label="≥30min 深睡块数" type="number" value={fieldValue(form.sleep, 'deepBlocksOver30')} onChange={(v) => update('sleep', 'deepBlocksOver30', v)} disabled={readOnly}/>
            <Field label="前4h深睡（min）" type="number" value={fieldValue(form.sleep, 'first4hDeepMin')} onChange={(v) => update('sleep', 'first4hDeepMin', v)} disabled={readOnly}/><Field label="前4h深睡比例（%）" type="number" value={fieldValue(form.sleep, 'first4hDeepRatio')} onChange={(v) => update('sleep', 'first4hDeepRatio', v)} disabled={true}/>
          </div>
          <div className="formula">前4h深睡比例 = 前4小时内深睡分钟数 ÷ 全夜深睡分钟数 × 100%</div>
          {ocrText && <details className="ocr-text"><summary>查看 OCR 原文</summary><pre>{ocrText}</pre></details>}
        </Card>

        <Card number="02" title="晨起主观感受" action={!readOnly && <button className="mini-save" onClick={() => void save(logStatus)}>保存本板块</button>}>
          <div className="form-grid"><Field label="醒来方式" options={['闹钟醒','自然醒','被打扰']} value={fieldValue(form.morning, 'wakeMethod')} onChange={(v) => update('morning', 'wakeMethod', v)} disabled={readOnly}/><Field label="解乏感" options={ratingOptions} value={fieldValue(form.morning, 'refreshed')} onChange={(v) => update('morning', 'refreshed', v)} disabled={readOnly}/><Field label="精神状态" options={ratingOptions} value={fieldValue(form.morning, 'mental')} onChange={(v) => update('morning', 'mental', v)} disabled={readOnly}/><Field label="梦境" options={['无梦 / 不记得','模糊','清晰']} value={fieldValue(form.morning, 'dream')} onChange={(v) => update('morning', 'dream', v)} disabled={readOnly}/></div>
        </Card>

        <Card number="03" title="日间记录" action={!readOnly && <button className="mini-save" onClick={() => void save(logStatus)}>保存本板块</button>}>
          <h3>三餐、饮水与摄入</h3><div className="form-grid">
            <Field label="早餐内容" value={fieldValue(form.daytime, 'breakfast')} onChange={(v) => update('daytime', 'breakfast', v)} disabled={readOnly}/><Field label="早餐饱腹感" options={ratingOptions} value={fieldValue(form.daytime, 'breakfastSatiety')} onChange={(v) => update('daytime', 'breakfastSatiety', v)} disabled={readOnly}/>
            <Field label="午餐内容" value={fieldValue(form.daytime, 'lunch')} onChange={(v) => update('daytime', 'lunch', v)} disabled={readOnly}/><Field label="午餐饱腹感" options={ratingOptions} value={fieldValue(form.daytime, 'lunchSatiety')} onChange={(v) => update('daytime', 'lunchSatiety', v)} disabled={readOnly}/>
            <Field label="晚餐内容" value={fieldValue(form.daytime, 'dinner')} onChange={(v) => update('daytime', 'dinner', v)} disabled={readOnly}/><Field label="晚餐饱腹感" options={ratingOptions} value={fieldValue(form.daytime, 'dinnerSatiety')} onChange={(v) => update('daytime', 'dinnerSatiety', v)} disabled={readOnly}/>
            <Field label="全天饮水量（mL）" options={waterOptions} value={fieldValue(form.daytime, 'waterMl')} onChange={(v) => update('daytime', 'waterMl', v)} disabled={readOnly}/><Field label="睡前3h内饮水量（mL）" options={beforeWaterOptions} value={fieldValue(form.daytime, 'waterBeforeSleepMl')} onChange={(v) => update('daytime', 'waterBeforeSleepMl', v)} disabled={readOnly}/>
            <Field label="补剂" value={fieldValue(form.daytime, 'supplement')} onChange={(v) => update('daytime', 'supplement', v)} disabled={readOnly}/><Field label="咖啡因" options={['无','少量','适中','大量']} value={fieldValue(form.daytime, 'caffeine')} onChange={(v) => update('daytime', 'caffeine', v)} disabled={readOnly}/>
            <Field label="茶多酚" options={['无','少量','适中','大量']} value={fieldValue(form.daytime, 'teaPolyphenol')} onChange={(v) => update('daytime', 'teaPolyphenol', v)} disabled={readOnly}/><Field label="酒精（饮入量/极限量）" options={['无','1/1','1/2','1/3','1/4','1/5']} value={fieldValue(form.daytime, 'alcoholRatio')} onChange={(v) => update('daytime', 'alcoholRatio', v)} disabled={readOnly}/>
          </div>
          <h3>运动、情绪与小睡</h3><div className="form-grid">
            <Field label="有无专门运动" options={['无','有']} value={fieldValue(form.daytime, 'dedicatedExercise')} onChange={(v) => update('daytime', 'dedicatedExercise', v)} disabled={readOnly}/>{fieldValue(form.daytime, 'dedicatedExercise') === '有' && <Field label="具体运动类型" value={fieldValue(form.daytime, 'exerciseType')} onChange={(v) => update('daytime', 'exerciseType', v)} disabled={readOnly}/>}<Field label="活动热量（kcal）" type="number" value={fieldValue(form.daytime, 'activityCalories')} onChange={(v) => update('daytime', 'activityCalories', v)} disabled={readOnly}/><Field label="锻炼时长（min）" type="number" value={fieldValue(form.daytime, 'exerciseMinutes')} onChange={(v) => update('daytime', 'exerciseMinutes', v)} disabled={readOnly}/><Field label="活动小时数" type="number" value={fieldValue(form.daytime, 'activeHours')} onChange={(v) => update('daytime', 'activeHours', v)} disabled={readOnly}/><Field label="步数" type="number" value={fieldValue(form.daytime, 'steps')} onChange={(v) => update('daytime', 'steps', v)} disabled={readOnly}/><Field label="距离（km）" type="number" value={fieldValue(form.daytime, 'distanceKm')} onChange={(v) => update('daytime', 'distanceKm', v)} disabled={readOnly}/><Field label="爬楼（m）" type="number" value={fieldValue(form.daytime, 'climbMeters')} onChange={(v) => update('daytime', 'climbMeters', v)} disabled={readOnly}/>
            <Field label="主观情绪" options={['低落','平静','愉悦','兴奋','焦虑']} value={fieldValue(form.daytime, 'mood')} onChange={(v) => update('daytime', 'mood', v)} disabled={readOnly}/><Field label="平均压力值" type="number" value={fieldValue(form.daytime, 'stressAverage')} onChange={(v) => update('daytime', 'stressAverage', v)} disabled={readOnly}/><Field label="今日小睡（min）" options={napOptions} value={fieldValue(form.daytime, 'napMinutes')} onChange={(v) => update('daytime', 'napMinutes', v)} disabled={readOnly}/><Field label="白天睡意" options={ratingOptions} value={fieldValue(form.daytime, 'daytimeSleepiness')} onChange={(v) => update('daytime', 'daytimeSleepiness', v)} disabled={readOnly}/><Field label="特殊事件标签" value={fieldValue(form.daytime, 'specialEvents')} placeholder="社交浓度大、经期、出差" onChange={(v) => update('daytime', 'specialEvents', v)} disabled={readOnly}/>
          </div>
        </Card>

        <Card number="04" title="睡前状态" action={!readOnly && <button className="mini-save" onClick={() => void save(logStatus)}>保存本板块</button>}>
          <div className="form-grid"><Field label="困意" options={ratingOptions} value={fieldValue(form.bedtime, 'sleepiness')} onChange={(v) => update('bedtime', 'sleepiness', v)} disabled={readOnly}/><Field label="饱腹感" options={ratingOptions} value={fieldValue(form.bedtime, 'satiety')} onChange={(v) => update('bedtime', 'satiety', v)} disabled={readOnly}/><Field label="上床时间" type="time" value={fieldValue(form.bedtime, 'bedTime')} onChange={(v) => update('bedtime', 'bedTime', v)} disabled={readOnly}/><Field label="关灯时间" type="time" value={fieldValue(form.bedtime, 'lightsOffTime')} onChange={(v) => update('bedtime', 'lightsOffTime', v)} disabled={readOnly}/><Field label="入睡潜伏期（min）" type="number" value={fieldValue(form.bedtime, 'latencyMin')} onChange={(v) => update('bedtime', 'latencyMin', v)} disabled={readOnly}/></div>
          <div className="tag-title">睡眠环境</div><div className="tag-strip">{(boot?.tags || []).map((tag) => { const on = (form.bedtime.environmentTags as string[]).includes(tag.label); return <button className={on ? 'active' : ''} disabled={readOnly} onClick={() => toggleEnvironment(tag.label)} key={tag.id}>{tag.label}</button>; })}</div>
        </Card>

        <Card number="05" title="今日随笔" action={!readOnly && <button className="mini-save" onClick={() => void save(logStatus)}>保存本板块</button>}>
          <Field label="是否记录" options={['无','有']} value={form.journal.enabled ? '有' : '无'} onChange={(v) => update('journal', 'enabled', v === '有')} disabled={readOnly}/>{Boolean(form.journal.enabled) && <Field label="随笔内容" multiline value={fieldValue(form.journal, 'text')} onChange={(v) => update('journal', 'text', v)} disabled={readOnly} placeholder="记录今天值得留意的事情……"/>}
        </Card>
      </div>}

      {tab === 'logs' && <div className="stack"><Card title={`${selectedMember.displayName}的每日日志`} action={<div className="button-row"><button onClick={printDaily}>本日打印/PDF</button><button onClick={() => { window.location.href = `/api/export.xlsx?subjectId=${encodeURIComponent(subjectId)}`; }}>全部 Excel</button><button onClick={() => { window.location.href = `/api/export.json?subjectId=${encodeURIComponent(subjectId)}`; }}>原始 JSON</button></div>}>
        <div className="log-list">{logs.length ? logs.map((record) => <button className="log-row" key={record.id} onClick={() => { setLogDate(record.logDate); setTab('today'); }}><span className="log-day">{record.logDate.slice(5).replace('-', '/')}</span><span><b>{record.payload.sleep.score || '—'} 分 · {record.payload.sleep.durationMin || '—'} min</b><small>深睡 {record.payload.sleep.deepRatio || '—'}% · 解乏 {record.payload.morning.refreshed || '—'}/5</small></span><span className={`status ${record.status}`}>{record.status === 'completed' ? '已完成' : `草稿 ${record.completionPercent}%`}</span></button>) : <Empty>还没有日志，先从“今天”创建第一份草稿。</Empty>}</div>
      </Card></div>}

      {tab === 'trends' && <div className="stack"><Card title={`${selectedMember.displayName} · 长期趋势`} action={<select value={range} onChange={(event) => setRange(Number(event.target.value))}><option value={14}>14天</option><option value={30}>30天</option><option value={90}>90天</option><option value={365}>1年</option></select>}>
        <div className="metric-tabs">{metricDefs.map((item, index) => <button className={metricIndex === index ? 'active' : ''} onClick={() => setMetricIndex(index)} key={item[0]}>{item[0]}</button>)}</div>
        <div className="chart">{trendValues.length ? trendValues.map((item) => <div className="chart-column" key={item.date}><span>{item.value}{metric[3]}</span><i style={{ height: `${Math.max(5, item.value / trendMax * 100)}%` }} /><small>{item.date}</small></div>) : <Empty>该指标还没有可绘制的数据。</Empty>}</div>
        <div className="formula">趋势用于观察个人长期变化，不用于评价单晚睡眠或作出医学诊断。</div>
      </Card></div>}

      {tab === 'me' && <div className="stack">
        <Card title="账号与数据"><div className="profile"><div className="profile-avatar">{user.displayName.slice(0, 1)}</div><div><b>{user.displayName}</b>{user.identities.map((identity) => <span key={identity.target}>{identity.channel === 'email' ? '邮箱' : '手机'} · {identity.target}</span>)}</div></div><div className="data-badges"><span>PostgreSQL 数据库</span><span>服务器离线 OCR</span><span>自动草稿</span><span>原图私有存储</span></div></Card>
        <Card title="邀请成员"><p className="helper">成员使用受邀账号接受一次后，你可以持续查看和导出其全部日志与趋势，直到任一方撤销授权。</p><div className="invite-form"><select value={inviteChannel} onChange={(e) => setInviteChannel(e.target.value as 'email' | 'phone')}><option value="email">邮箱</option><option value="phone">手机号</option></select><input value={inviteTarget} onChange={(e) => setInviteTarget(e.target.value)} placeholder={inviteChannel === 'email' ? 'member@example.com' : '+8613812345678'} /><button onClick={() => void createInvite()}>生成邀请</button></div>{inviteLink && <div className="invite-link"><span>{inviteLink}</span><button onClick={() => void navigator.clipboard.writeText(inviteLink)}>复制</button></div>}<div className="member-list">{members.map((member) => <div key={member.id}><span><b>{member.displayName}</b><small>{member.target}</small></span><span>{member.relation === 'self' ? '本人' : <button className="danger" onClick={() => void revokeMember(member.id)}>撤销授权</button>}</span></div>)}</div></Card>
        <Card title="我加入的空间">{boot?.joinedSpaces.length ? boot.joinedSpaces.map((space) => <div className="setting-row" key={space.id}><span><b>{space.ownerName}的空间</b><small>对方可持续查看你的全部日志</small></span><button className="danger" onClick={() => void leaveSpace(space.id)}>退出并撤销</button></div>) : <Empty>尚未加入其他人的空间。</Empty>}</Card>
        <Card title="常用睡眠环境"><div className="inline-form"><input value={tagDraft} onChange={(event) => setTagDraft(event.target.value)} placeholder="例如：空调偏冷" /><button onClick={() => void addTag()}>添加</button></div><div className="managed-tags">{(boot?.tags || []).map((tag) => <span key={tag.id}>{tag.label}<button onClick={() => void removeTag(tag.id)}>×</button></span>)}</div></Card>
        <Card title="隐私与账号"><div className="setting-row"><span><b>隐私政策</b><small>数据用途、存储与个人权利</small></span><a href="/privacy">查看</a></div><div className="setting-row"><span><b>退出登录</b><small>不会删除任何日志</small></span><button onClick={() => void logout()}>退出</button></div><div className="setting-row"><span><b>永久删除账号</b><small>不可恢复，请先导出并备份</small></span><button className="danger" onClick={async () => { const confirm = window.prompt('请输入：删除我的全部数据'); if (confirm !== '删除我的全部数据') return; await api('/api/account', { method: 'DELETE', body: JSON.stringify({ confirm }) }); onLoggedOut(); }}>删除</button></div></Card>
      </div>}
    </section>

    <nav><button className={tab === 'today' ? 'active' : ''} onClick={() => setTab('today')}><i>◐</i>今天</button><button className={tab === 'logs' ? 'active' : ''} onClick={() => setTab('logs')}><i>▤</i>日志</button><button className={tab === 'trends' ? 'active' : ''} onClick={() => setTab('trends')}><i>⌁</i>趋势</button><button className={tab === 'me' ? 'active' : ''} onClick={() => setTab('me')}><i>◎</i>我的</button></nav>
    <Toast message={notice} />
  </main>;
}
