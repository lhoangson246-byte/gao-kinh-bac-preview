import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { chatPhoto } from '../image-shrink.js';
import { useI18n } from '../i18n/index.jsx';

/* Gửi và xem ảnh trong khung chat (16/12/2026), dùng chung cho Bé Gạo, chat với nhân viên và cửa sổ chat của quản trị. */
export const base64Of = (dataUrl) => dataUrl.slice(dataUrl.indexOf(',') + 1);

/** Ảnh đang chờ gửi: chọn từ máy, chụp, hoặc dán Ctrl+V; thu nhỏ ngay trên máy. */
export function usePhoto(badMessage, first = '') {
  const [url, setUrl] = useState(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const turn = useRef(0);
  const pick = async (file) => {
    if (!file) return;
    const mine = ++turn.current;
    setBusy(true); setError('');
    try { const next = await chatPhoto(file); if (mine === turn.current) setUrl(next); } catch { if (mine === turn.current) setError(badMessage); } finally { if (mine === turn.current) setBusy(false); }
  };
  const clear = () => { turn.current += 1; setUrl(''); setBusy(false); setError(''); };
  const onPaste = (e) => {
    const file = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (file && !e.clipboardData.getData('text/plain')) { e.preventDefault(); pick(file); }
  };
  return { url, busy, error, pick, clear, onPaste };
}

const Camera = () => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 7.5h3.2L8.8 5h6.4l1.6 2.5H20A1.5 1.5 0 0 1 21.5 9v9a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle cx="12" cy="13" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>;

export function PhotoButton({ photo, wide = false }) {
  const { t } = useI18n();
  const input = useRef(null);
  return (
    <>
      <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files[0]; e.target.value = ''; photo.pick(file); }} />
      <button type="button" className={wide ? 'btn btn-secondary chat-photo-wide' : 'chat-photo-btn'} aria-label={t('chat.photo')} title={t('chat.photo')} disabled={photo.busy} onClick={() => input.current.click()}><Camera />{wide && <span>{t('chat.photo')}</span>}</button>
    </>
  );
}

/** Ảnh sắp gửi, nằm trên ô nhập. */
export function PhotoPreview({ photo }) {
  const { t } = useI18n();
  if (!photo.url && !photo.busy && !photo.error) return null;
  return (
    <div className="chat-photo-next">
      {photo.error ? <small role="alert">{photo.error}</small> : photo.url ? <img src={photo.url} alt="" /> : <span className="chat-photo-wait" role="status" />}
      {!photo.busy && <button type="button" aria-label={t('chat.photoRemove')} onClick={photo.clear}>×</button>}
    </div>
  );
}

/** Ảnh trong tin nhắn, chạm để xem lớn. */
export function Photo({ src }) {
  const { t } = useI18n();
  const [big, setBig] = useState(false);
  useEffect(() => {
    if (!big) return undefined;
    const close = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setBig(false); } };
    window.addEventListener('keydown', close, true);
    return () => window.removeEventListener('keydown', close, true);
  }, [big]);
  if (!src) return <span className="chat-photo-wait" role="status" />;
  return (
    <>
      <button type="button" className="chat-photo" aria-label={t('chat.photoOpen')} onClick={() => setBig(true)}><img src={src} alt={t('chat.photoAlt')} /></button>
      {big && createPortal(<button type="button" className="chat-photo-big" autoFocus aria-label={t('chat.close')} onClick={() => setBig(false)}><img src={src} alt={t('chat.photoAlt')} /></button>, document.body)}
    </>
  );
}
