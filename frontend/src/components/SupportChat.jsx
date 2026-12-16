import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { readSupport, saveSupport } from '../support-session.js';
import { Photo, PhotoButton, PhotoPreview, base64Of, usePhoto } from './ChatPhoto.jsx';

const FAST_MS = 4000;
const SLOW_MS = 12_000;
const CALM_AFTER_MS = 3 * 60_000;      // 3 phút không có tin mới thì hỏi thưa hơn
const MAX_CHARS = 1000;
const MAX_CONTEXT = 4000;

const timeOf = (value) => {
  const d = new Date(`${String(value).replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
};

/** Ảnh trong cuộc chat: tải bằng mã bí mật của cuộc chat, nhớ lại trong phiên để không tải hai lần. */
const loaded = new Map();
let usedPhoto = '';      // ảnh từ trợ lý đã gửi hoặc đã bỏ: mở lại khung thì không đính kèm lần nữa
function SupportPhoto({ session, id }) {
  const { t } = useI18n();
  const key = `${session.id}-${id}`;
  const [src, setSrc] = useState(loaded.get(key) || '');
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (src) return undefined;
    let active = true;
    api.supportImage({ id: session.id, token: session.token, image_id: id }).then((url) => { loaded.set(key, url); if (active) setSrc(url); }).catch(() => active && setGone(true));
    return () => { active = false; };
  }, [key]);
  return gone ? <p>[{t('chat.photoGone')}]</p> : <Photo src={src} />;
}

/**
 * Phần "Chat với nhân viên" trong khung chat mascot (14/12/2026). `transcript` là đoạn khách vừa hỏi trợ lý
 * [{ role, content }]; chỉ gửi đi khi khách để dấu tích. `firstPhoto` là ảnh khách vừa gửi trợ lý, đính kèm sẵn (bỏ được).
 */
export default function SupportChat({ transcript = [], firstPhoto = '' }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [session, setSession] = useState(readSupport);
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState('open');
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState({ name: user?.full_name || '', phone: user?.phone || '', message: '', share: true });
  const [text, setText] = useState('');
  const photo = usePhoto(t('chat.photoBad'), firstPhoto === usedPhoto ? '' : firstPhoto);
  useEffect(() => { if (!photo.url) usedPhoto = firstPhoto; }, [photo.url, firstPhoto]);
  const listRef = useRef(null);
  const lastId = useRef(0);
  const lastNews = useRef(Date.now());

  /** Nhận phản hồi của máy chủ: thêm tin chưa có và nhớ tin cuối đã xem (để báo tin mới khi khung chat đóng). */
  const receive = useCallback((current, data) => {
    const fresh = (data.messages || []).filter((m) => m.id > lastId.current);
    setStatus(data.status);
    setOffline(false);
    if (!fresh.length) return;
    lastId.current = fresh[fresh.length - 1].id;
    lastNews.current = Date.now();
    setMessages((cur) => [...cur, ...fresh]);
    saveSupport({ ...current, seen: lastId.current, at: Date.now() });
  }, []);

  const forget = useCallback(() => {
    saveSupport(null);
    lastId.current = 0;
    setSession(null); setMessages([]); setStatus('open'); setError('');
  }, []);

  useEffect(() => {
    if (!session) return undefined;
    let stopped = false;
    let timer = 0;
    const controller = new AbortController();
    const tick = async () => {
      window.clearTimeout(timer);
      if (!document.hidden) {
        try {
          const data = await api.supportSync({ id: session.id, token: session.token, after: lastId.current }, { signal: controller.signal });
          if (stopped) return;
          receive(session, data);
        } catch (err) {
          if (stopped) return;
          if (err?.status === 404) { forget(); return; }
          setOffline(true);
        }
      }
      window.clearTimeout(timer);
      if (!stopped) timer = window.setTimeout(tick, Date.now() - lastNews.current > CALM_AFTER_MS ? SLOW_MS : FAST_MS);
    };
    tick();
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stopped = true; controller.abort(); window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [session, receive, forget]);

  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [messages, status]);

  const start = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setErrors({});
    try {
      const context = form.share && transcript.length
        ? transcript.map((m) => `${m.role === 'user' ? t('support.you') : t('support.bot')}: ${m.content || `[${t('chat.photoAlt')}]`}`).join('\n').slice(-MAX_CONTEXT) : '';
      const { id, token, ...data } = await api.supportOpen({ name: form.name, phone: form.phone, message: form.message, ...(context ? { context } : {}), ...(photo.url ? { image: base64Of(photo.url) } : {}) });
      photo.clear();
      const created = { id, token, seen: 0, at: Date.now() };
      lastId.current = 0;
      saveSupport(created);
      setMessages([]);
      receive(created, data);
      setSession(created);
    } catch (err) { setError(err.message); setErrors(err.errors || {}); } finally { setBusy(false); }
  };

  const send = async () => {
    const message = text.trim();
    if ((!message && !photo.url) || busy || !session) return;
    setBusy(true); setError('');
    try {
      receive(session, await api.supportSend({ id: session.id, token: session.token, message, after: lastId.current, ...(photo.url ? { image: base64Of(photo.url) } : {}) }));
      setText('');
      photo.clear();
    } catch (err) {
      if (err?.status === 404) forget(); else setError(err.message);
    } finally { setBusy(false); }
  };

  if (!session) {
    const field = (key) => ({ value: form[key], onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })), 'aria-invalid': !!errors[key] });
    return (
      <form className="support-form" onSubmit={start} onPaste={photo.onPaste}>
        <p>{t('support.intro')}</p>
        <label>{t('support.name')}<input type="text" required maxLength={60} autoComplete="name" {...field('name')} /></label>
        {errors.name && <small className="support-error">{errors.name}</small>}
        <label>{t('support.phone')}<input type="tel" inputMode="tel" maxLength={20} autoComplete="tel" {...field('phone')} /></label>
        <small className={errors.phone ? 'support-error' : ''}>{errors.phone || t('support.phoneHint')}</small>
        <PhotoPreview photo={photo} />
        <label>{t('support.message')}<textarea rows={3} required={!photo.url} maxLength={MAX_CHARS} {...field('message')} /></label>
        {!photo.url && <PhotoButton photo={photo} wide />}
        {transcript.length > 0 && (
          <label className="support-share">
            <input type="checkbox" checked={form.share} onChange={(e) => setForm((f) => ({ ...f, share: e.target.checked }))} /> {t('support.share')}
          </label>
        )}
        {error && <p className="support-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy || photo.busy || !form.name.trim() || (!form.message.trim() && !photo.url)}>{busy ? t('support.sending') : t('support.start')}</button>
        <small>{t('support.note')}</small>
      </form>
    );
  }

  const answered = messages.some((m) => m.sender === 'staff');
  return (
    <>
      <div className="chat-list" ref={listRef} aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.sender === 'customer' ? 'me' : 'bot'}`}>
            {m.sender === 'staff' && <small className="support-who">{m.staff_name || t('support.staffName')}</small>}
            {m.image_id && <SupportPhoto session={session} id={m.image_id} />}
            {m.body && <p>{m.body}</p>}
            <small className="support-time">{timeOf(m.created_at)}</small>
          </div>
        ))}
        {messages.length > 0 && !answered && status === 'open' && <p className="support-info">{t('support.waiting')}</p>}
        {status === 'closed' && (
          <p className="support-info">{t('support.closed')} <button type="button" className="support-link" onClick={forget}>{t('support.new')}</button></p>
        )}
        {offline && <p className="support-info" role="status">{t('support.offline')}</p>}
      </div>
      {error && <p className="support-error in-chat" role="alert">{error}</p>}
      <PhotoPreview photo={photo} />
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(); }} onPaste={photo.onPaste}>
        <PhotoButton photo={photo} />
        <textarea
          rows={1} value={text} maxLength={MAX_CHARS} placeholder={t('support.placeholder')} aria-label={t('support.placeholder')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
        />
        <button type="submit" className="chat-send" disabled={busy || photo.busy || (!text.trim() && !photo.url)} aria-label={t('chat.send')}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 11.5 21 3l-8.5 18-2-7.5z" fill="currentColor" /></svg>
        </button>
      </form>
      <p className="chat-note">{t('support.note')}</p>
    </>
  );
}
