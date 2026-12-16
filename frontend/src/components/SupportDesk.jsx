import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { playChime } from './OrderAlerts.jsx';
import { Photo, PhotoButton, PhotoPreview, base64Of, usePhoto } from './ChatPhoto.jsx';

const POLL_MS = 5000;              // tin chưa đọc, khi trang đang mở trước mắt
const HIDDEN_POLL_MS = 20_000;     // tab đang ẩn: vẫn hỏi để kêu chuông
const OPEN_POLL_MS = 3000;         // cuộc chat đang mở
const MAX_CHARS = 1000;
const SEEN_KEY = 'gao_support_seen';
const PHONE = '(max-width: 640px)';

const soundOn = () => { try { return localStorage.getItem('gao_order_sound') !== '0'; } catch { return true; } };
const readSeen = () => { try { return Number(sessionStorage.getItem(SEEN_KEY)) || 0; } catch { return 0; } };
const writeSeen = (id) => { try { sessionStorage.setItem(SEEN_KEY, String(id)); } catch { /* bỏ qua */ } };
const when = (value) => {
  const d = new Date(`${String(value).replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })} ${time}`;
};

/**
 * Cửa sổ chat với khách ở mọi trang quản trị (14/12/2026), cho tài khoản có quyền "Chat với khách" (kế toán).
 * Khách nhắn tới thì kêu chuông và bật cửa sổ đúng cuộc chat đó (điện thoại: bật thanh báo, bấm vào mới mở để
 * không che việc đang làm). Không cướp con trỏ đang gõ; chỉ tính là đã đọc khi nhân viên bấm vào cửa sổ hoặc trả lời.
 */
export default function SupportDesk() {
  const [unread, setUnread] = useState([]);
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState(null);          // null = đang xem danh sách
  const [threads, setThreads] = useState(null);
  const [thread, setThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [drafts, setDrafts] = useState({});                // câu đang gõ dở, theo từng khách
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const photo = usePhoto('Chưa đọc được ảnh này. Chọn ảnh JPG, PNG hoặc WEBP.');
  const [notice, setNotice] = useState(null);              // thanh báo trên điện thoại
  const [params, setParams] = useSearchParams();
  const rootRef = useRef(null);
  const listRef = useRef(null);
  const seen = useRef(readSeen());
  const lastId = useRef(0);
  const activeRef = useRef(null);
  const state = useRef({});
  state.current = { open, activeId, drafts };
  activeRef.current = activeId;
  const text = drafts[activeId] || '';

  // Đổi sang khách khác thì bỏ ảnh đang chọn, tránh gửi nhầm người.
  useEffect(() => { photo.clear(); }, [activeId]);

  const show = useCallback((id) => {
    setNotice(null); setOpen(true); setActiveId(id); setError('');
  }, []);

  const check = useCallback(async () => {
    let list;
    try { ({ threads: list } = await api.adminSupportUnread()); } catch { return; }   // mất mạng: thử lại lượt sau
    setUnread(list);
    const newest = list[0];
    if (!newest || newest.last_customer_id <= seen.current) return;
    seen.current = newest.last_customer_id;
    writeSeen(newest.last_customer_id);
    if (soundOn()) playChime();
    const { open: isOpen, activeId: current, drafts: typed } = state.current;
    // Đang xem hoặc đang gõ dở cho một khách khác thì giữ nguyên, chỉ hiện số ở nút danh sách.
    if (isOpen && current && (current === newest.id || typed[current]?.trim() || rootRef.current?.contains(document.activeElement))) return;
    if (window.matchMedia(PHONE).matches && !isOpen) setNotice(newest);
    else show(newest.id);
  }, [show]);

  useEffect(() => {
    let timer = 0;
    let stopped = false;
    const loop = async () => {
      window.clearTimeout(timer);
      await check();
      if (!stopped) timer = window.setTimeout(loop, document.hidden ? HIDDEN_POLL_MS : POLL_MS);
    };
    loop();
    const onVisible = () => { if (!document.hidden) loop(); };
    const onPush = (event) => { if (event.data?.type === 'gao:push' && event.data.kind === 'support') loop(); };
    const onOpen = (event) => { if (Number.isInteger(event.detail)) show(event.detail); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('gao:chat-open', onOpen);
    navigator.serviceWorker?.addEventListener('message', onPush);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('gao:chat-open', onOpen);
      navigator.serviceWorker?.removeEventListener('message', onPush);
    };
  }, [check, show]);

  // Mở từ thông báo trên điện thoại: /quan-tri?chat=12
  useEffect(() => {
    const id = Number(params.get('chat'));
    if (!Number.isInteger(id) || id <= 0) return;
    show(id);
    setParams((p) => { const next = new URLSearchParams(p); next.delete('chat'); return next; }, { replace: true });
  }, [params, setParams, show]);

  const receive = useCallback((id, data) => {
    if (activeRef.current !== id) return;      // đã chuyển sang khách khác trong lúc chờ
    setThread(data.thread);
    const fresh = (data.messages || []).filter((m) => m.id > lastId.current);
    if (!fresh.length) return;
    lastId.current = fresh[fresh.length - 1].id;
    setMessages((cur) => [...cur, ...fresh]);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    let timer = 0;
    let stopped = false;
    if (activeId) { lastId.current = 0; setThread(null); setMessages([]); }
    const loop = async () => {
      if (!document.hidden) {
        try {
          if (activeId) receive(activeId, await api.adminSupportThread(activeId, lastId.current));
          else { const d = await api.adminSupportThreads(); if (!stopped) setThreads(d.threads); }
          if (!stopped) setError('');
        } catch (err) { if (!stopped) setError(err.message); }
      }
      if (!stopped) timer = window.setTimeout(loop, activeId ? OPEN_POLL_MS : POLL_MS);
    };
    loop();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [open, activeId, receive]);

  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [messages]);

  const markRead = async () => {
    if (!thread || !lastId.current || thread.staff_read_id >= thread.last_customer_id) return;
    const id = thread.id;
    const upTo = lastId.current;
    setThread((cur) => (cur ? { ...cur, staff_read_id: upTo, unread: 0 } : cur));
    setUnread((cur) => cur.filter((t) => t.id !== id));
    try { await api.adminSupportRead(id, upTo); } catch { /* lượt hỏi sau hiện lại là chưa đọc */ }
  };

  const reply = async () => {
    const message = text.trim();
    const id = activeId;
    if ((!message && !photo.url) || busy) return;
    setBusy(true); setError('');
    try {
      receive(id, await api.adminSupportReply(id, message, lastId.current, photo.url ? base64Of(photo.url) : undefined));
      photo.clear();
      setDrafts((cur) => ({ ...cur, [id]: '' }));
      setUnread((cur) => cur.filter((t) => t.id !== id));
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const setStatus = async (status) => {
    const id = activeId;
    try {
      const d = await api.adminSupportStatus(id, status);
      if (status === 'closed') { setUnread((cur) => cur.filter((t) => t.id !== id)); setActiveId(null); } else setThread(d.thread);
    } catch (err) { setError(err.message); }
  };

  const others = unread.filter((t) => !open || t.id !== activeId).length;

  return (
    <div className="support-desk" ref={rootRef}>
      {notice && !open && (
        <div className="desk-notice" role="alert">
          <button type="button" className="desk-notice-open" onClick={() => show(notice.id)}>
            <strong>💬 {notice.customer_name} vừa nhắn</strong>
            <span>{notice.last_body}</span>
          </button>
          <button type="button" className="desk-x" aria-label="Đóng thông báo" onClick={() => setNotice(null)}>×</button>
        </div>
      )}

      {open && (
        <section className="desk-window" role="dialog" aria-label="Chat với khách" onPointerDown={markRead} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
          <header>
            {activeId && (
              <button type="button" className="desk-back" onClick={() => { setActiveId(null); setError(''); }} aria-label="Danh sách khách">
                ‹{others > 0 && <b>{others}</b>}
              </button>
            )}
            <div>
              <strong>{activeId ? thread?.customer_name || 'Đang mở…' : 'Chat với khách'}</strong>
              {activeId && thread && (thread.customer_phone
                ? <a href={`tel:${thread.customer_phone}`}>📞 {thread.customer_phone}</a>
                : <small>Khách chưa để số điện thoại</small>)}
            </div>
            {activeId && thread && (
              <button type="button" className="desk-done" onClick={() => setStatus(thread.status === 'open' ? 'closed' : 'open')}>
                {thread.status === 'open' ? 'Xong' : 'Mở lại'}
              </button>
            )}
            <button type="button" className="desk-x" aria-label="Thu nhỏ cửa sổ chat" onClick={() => setOpen(false)}>×</button>
          </header>

          {error && <p className="desk-error" role="alert">{error}</p>}

          {!activeId ? (
            <ul className="desk-list">
              {threads === null && <li className="desk-empty">Đang tải…</li>}
              {threads?.length === 0 && <li className="desk-empty">Chưa có khách nào nhắn.</li>}
              {threads?.map((t) => (
                <li key={t.id}>
                  <button type="button" className={t.unread > 0 ? 'unread' : t.status === 'closed' ? 'closed' : ''} onClick={() => show(t.id)}>
                    <span><strong>{t.customer_name}</strong><time>{when(t.updated_at)}</time></span>
                    <span><em>{t.last_sender === 'staff' ? 'Cửa hàng: ' : ''}{t.last_body}</em>{t.unread > 0 && <b>{t.unread}</b>}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <div className="desk-messages" ref={listRef} aria-live="polite">
                {messages.map((m) => (m.sender === 'context' ? (
                  <details key={m.id} className="desk-context">
                    <summary>Khách đã hỏi trợ lý (khách gửi kèm)</summary>
                    <p>{m.body}</p>
                  </details>
                ) : (
                  <div key={m.id} className={`desk-msg ${m.sender}`}>
                    {m.image_id && <Photo src={api.adminSupportImageUrl(activeId, m.image_id)} />}
                    {m.body && <p>{m.body}</p>}
                    <small>{m.sender === 'staff' && m.staff_name ? `${m.staff_name} · ` : ''}{when(m.created_at)}</small>
                  </div>
                )))}
                {thread?.status === 'closed' && <p className="desk-empty">Đã đánh dấu xong. Trả lời tiếp thì cuộc chat mở lại.</p>}
              </div>
              <PhotoPreview photo={photo} />
              <form onSubmit={(e) => { e.preventDefault(); reply(); }} onPaste={photo.onPaste}>
                <PhotoButton photo={photo} />
                <textarea
                  rows={2} value={text} maxLength={MAX_CHARS} placeholder="Trả lời khách…" aria-label="Trả lời khách" onFocus={markRead}
                  onChange={(e) => setDrafts((cur) => ({ ...cur, [activeId]: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); reply(); } }}
                />
                <button type="submit" className="btn btn-primary" disabled={busy || photo.busy || (!text.trim() && !photo.url)}>{busy ? 'Đang gửi' : 'Gửi'}</button>
              </form>
            </>
          )}
        </section>
      )}

      {!open && (
        <button type="button" className={`desk-launch${unread.length ? ' has-unread' : ''}`} onClick={() => { setNotice(null); setActiveId(unread[0]?.id ?? null); setOpen(true); }}
                aria-label={unread.length ? `Chat với khách, ${unread.length} khách đang chờ` : 'Chat với khách'}>
          <span aria-hidden="true">💬</span> Chat khách{unread.length > 0 && <b>{unread.length}</b>}
        </button>
      )}
    </div>
  );
}
