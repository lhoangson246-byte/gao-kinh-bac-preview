import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';

const POLL_MS = 60_000;           // xem việc người khác vừa thêm / tick
const OPEN_KEY = 'gao_tasks_open';
const EMPTY = { title: '', note: '', day: '', time: '', assignee_id: '' };

/** Giờ Việt Nam hiện tại dạng "YYYY-MM-DDTHH:MM" để so với hạn chót (lưu theo giờ Việt Nam). */
const nowVN = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16);
const addDay = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Hạn chỉ có ngày thì tính tới cuối ngày đó. */
const dueKey = (due) => (due.length === 10 ? `${due}T23:59` : due);
function dueState(task) {
  if (!task.due_at || task.done_at) return '';
  const now = nowVN();
  if (dueKey(task.due_at) < now) return 'late';
  return task.due_at.slice(0, 10) === now.slice(0, 10) ? 'today' : '';
}
function dueLabel(due) {
  const [day, time] = due.split('T');
  const today = nowVN().slice(0, 10);
  const name = day === today ? 'Hôm nay' : day === addDay(today, 1) ? 'Ngày mai' : day === addDay(today, -1) ? 'Hôm qua'
    : `${day.slice(8, 10)}/${day.slice(5, 7)}`;
  return time ? `${name} ${time}` : name;
}
/** Giờ máy chủ (UTC "YYYY-MM-DD HH:MM:SS") → "25/12 14:05" giờ Việt Nam. */
function stamp(value) {
  const d = new Date(`${String(value).replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return '';
  const vn = new Date(d.getTime() + 7 * 3600_000).toISOString();
  return `${vn.slice(8, 10)}/${vn.slice(5, 7)} ${vn.slice(11, 16)}`;
}
const readOpen = () => { try { return localStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } };
const personLabel = (p) => `${p.full_name}${p.staff_title ? ` (${p.staff_title})` : p.owner ? ' (chủ cửa hàng)' : ''}`;

/**
 * Ghi chú, hạn chót, việc cần làm (25/12/2026): khung ở góc trái dưới mọi trang quản trị cho mọi nhân viên. Giao việc
 * cho từng người (thủ kho, giao hàng…), đặt hạn, ai cũng tick xong được; máy ghi ai tạo, ai tick. Quyền sửa / xoá do
 * máy chủ kiểm tra (người tạo việc hoặc chủ cửa hàng).
 */
export default function StaffTasks() {
  const [open, setOpen] = useState(readOpen);
  const [data, setData] = useState(null);             // { tasks, people, me }
  const [tab, setTab] = useState('mine');
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);       // id việc đang sửa
  const [more, setMore] = useState(false);            // hiện ô ghi chú dài
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const titleRef = useRef(null);

  const load = useCallback(() => api.staffTasks().then((d) => { setData(d); setError(''); }).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [load]);
  useEffect(() => { try { localStorage.setItem(OPEN_KEY, open ? '1' : '0'); } catch { /* bỏ qua */ } }, [open]);

  const me = data?.me;
  const tasks = data?.tasks || [];
  const isMine = (t) => t.assignee_id === me || (!t.assignee_id && t.created_by === me);
  const openTasks = tasks.filter((t) => !t.done_at);
  const mine = openTasks.filter(isMine);
  const lists = { mine, all: openTasks, done: tasks.filter((t) => t.done_at) };
  const shown = lists[tab];
  const late = mine.filter((t) => dueState(t) === 'late').length;
  const people = useMemo(() => data?.people || [], [data]);
  const canEdit = (t) => t.created_by === me || people.some((p) => p.id === me && p.owner);

  const set = (field, value) => setForm((cur) => ({ ...cur, [field]: value }));
  const reset = () => { setForm(EMPTY); setEditing(null); setMore(false); };
  const replace = (task) => setData((cur) => cur && ({ ...cur, tasks: cur.tasks.map((t) => (t.id === task.id ? task : t)) }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.title.trim()) { titleRef.current?.focus(); return; }
    const body = {
      title: form.title.trim(), note: form.note.trim() || null,
      due_at: form.day ? (form.time ? `${form.day}T${form.time}` : form.day) : null,
      assignee_id: form.assignee_id ? Number(form.assignee_id) : null,
    };
    setBusy(true);
    try {
      if (editing) replace((await api.staffTaskUpdate(editing, body)).task);
      else {
        const { task } = await api.staffTaskCreate(body);
        setData((cur) => cur && ({ ...cur, tasks: [task, ...cur.tasks] }));
        // Giao cho người khác thì chuyển sang "Tất cả" để thấy việc vừa thêm.
        if (!isMine(task) && tab === 'mine') setTab('all');
      }
      reset();
      setError('');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const toggle = async (task) => {
    replace({ ...task, done_at: task.done_at ? null : 'now' });   // tick ngay trên màn hình, máy chủ trả bản đúng
    try { replace((await api.staffTaskUpdate(task.id, { done: !task.done_at })).task); } catch (err) { replace(task); setError(err.message); }
  };
  const remove = async (task) => {
    if (!window.confirm(`Xoá việc "${task.title}"?`)) return;
    try {
      await api.staffTaskDelete(task.id);
      setData((cur) => cur && ({ ...cur, tasks: cur.tasks.filter((t) => t.id !== task.id) }));
      if (editing === task.id) reset();
    } catch (err) { setError(err.message); }
  };
  const edit = (task) => {
    const [day = '', time = ''] = (task.due_at || '').split('T');
    setForm({ title: task.title, note: task.note || '', day, time, assignee_id: task.assignee_id ? String(task.assignee_id) : '' });
    setEditing(task.id);
    setMore(!!task.note);
    titleRef.current?.focus();
  };

  if (!open) {
    return (
      <button type="button" className={`tasks-launch${late ? ' has-late' : ''}`} onClick={() => setOpen(true)}
              title="Ghi chú, hạn chót, việc cần làm" aria-label={`Việc cần làm: ${mine.length} việc của bạn${late ? `, ${late} quá hạn` : ''}`}>
        📝 Việc cần làm{mine.length > 0 && <b>{mine.length}</b>}
      </button>
    );
  }

  return (
    <section className="tasks-panel" aria-label="Ghi chú và việc cần làm">
      <header>
        <strong>📝 Ghi chú &amp; việc cần làm</strong>
        <button type="button" className="tasks-x" onClick={() => setOpen(false)} aria-label="Thu nhỏ">–</button>
      </header>
      <form className="tasks-form" onSubmit={submit}>
        <input ref={titleRef} className="input" value={form.title} maxLength={200} placeholder={editing ? 'Sửa việc…' : 'Thêm việc / ghi chú… (Enter để lưu)'}
               onChange={(e) => set('title', e.target.value)} aria-label="Việc cần làm" />
        {(form.title || editing || more) && (
          <>
            <div className="tasks-row">
              <label>Hạn<input className="input" type="date" value={form.day} onChange={(e) => set('day', e.target.value)} /></label>
              <label>Giờ<input className="input" type="time" value={form.time} disabled={!form.day} onChange={(e) => set('time', e.target.value)} /></label>
            </div>
            <label>Người làm
              <select className="input" value={form.assignee_id} onChange={(e) => set('assignee_id', e.target.value)}>
                <option value="">— Chưa giao ai —</option>
                {people.map((p) => <option key={p.id} value={p.id}>{personLabel(p)}{p.id === me ? ' — tôi' : ''}</option>)}
              </select>
            </label>
            {more
              ? <textarea className="input" rows={3} value={form.note} maxLength={1000} placeholder="Ghi chú thêm (hàng cần lấy, số điện thoại…)" onChange={(e) => set('note', e.target.value)} aria-label="Ghi chú thêm" />
              : <button type="button" className="link-button" onClick={() => setMore(true)}>+ Ghi chú thêm</button>}
            <div className="tasks-row">
              <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Thêm việc'}</button>
              <button type="button" className="btn btn-secondary" onClick={reset}>Huỷ</button>
            </div>
          </>
        )}
      </form>
      <div className="tasks-tabs" role="tablist">
        {[['mine', 'Của tôi'], ['all', 'Tất cả'], ['done', 'Đã xong']].map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
            {label} <small>{lists[key].length}</small>
          </button>
        ))}
      </div>
      {error && <p className="tasks-error" role="alert">{error}</p>}
      <ul className="tasks-list">
        {!data && <li className="tasks-empty">Đang tải…</li>}
        {data && shown.length === 0 && (
          <li className="tasks-empty">{tab === 'done' ? 'Chưa có việc nào xong trong 3 ngày qua.' : tab === 'mine' ? 'Bạn không còn việc nào. 🎉' : 'Chưa có việc nào.'}</li>
        )}
        {shown.map((t) => {
          const state = dueState(t);
          return (
            <li key={t.id} className={`${t.done_at ? 'done' : ''} ${state}`.trim() || undefined}>
              <input type="checkbox" checked={!!t.done_at} onChange={() => toggle(t)} aria-label={`${t.done_at ? 'Bỏ tick' : 'Tick xong'}: ${t.title}`} />
              <div>
                <p className="tasks-title">{t.title}</p>
                {t.note && <p className="tasks-note">{t.note}</p>}
                <p className="tasks-meta">
                  {t.due_at && <span className={`tasks-due ${state}`}>⏰ {dueLabel(t.due_at)}{state === 'late' ? ' · quá hạn' : ''}</span>}
                  <span>👤 {t.assignee_name ? `${t.assignee_name}${t.assignee_title ? ` (${t.assignee_title})` : ''}` : 'Chưa giao ai'}</span>
                  {t.done_at && t.done_at !== 'now'
                    ? <span>✓ {t.done_by_name || 'Đã xong'} · {stamp(t.done_at)}</span>
                    : <span>✎ {t.creator_name || '—'} · {stamp(t.created_at)}</span>}
                </p>
              </div>
              {canEdit(t) && (
                <span className="tasks-actions">
                  {!t.done_at && <button type="button" onClick={() => edit(t)} aria-label={`Sửa: ${t.title}`} title="Sửa">✎</button>}
                  <button type="button" onClick={() => remove(t)} aria-label={`Xoá: ${t.title}`} title="Xoá">×</button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
