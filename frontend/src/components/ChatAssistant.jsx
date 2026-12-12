import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatVND } from '../api';
import { useCart } from '../context/CartContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import ProductImage from './ProductImage.jsx';

const STORE_KEY = 'gao_chat';
const MAX_KEEP = 30;          // số tin giữ lại trong phiên
const MAX_SEND = 16;          // số tin gửi lên máy chủ mỗi lượt
const MAX_CHARS = 600;
const SUGGESTIONS = ['chat.s1', 'chat.s2', 'chat.s3', 'chat.howto'];

const readHistory = () => {
  try {
    const list = JSON.parse(sessionStorage.getItem(STORE_KEY) || '[]');
    return Array.isArray(list) ? list.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').slice(-MAX_KEEP) : [];
  } catch { return []; }
};

/**
 * Khung chat tư vấn mở từ cô bé mascot (12/12/2026). Lời trợ lý hiện dạng chữ thường (không HTML); gợi ý sản phẩm
 * là thẻ có nút "Thêm vào giỏ" — giá trên thẻ lấy từ máy chủ, đơn hàng vẫn do máy chủ tính lại.
 */
export default function ChatAssistant({ onClose }) {
  const { t, lang, unit } = useI18n();
  const { add, items } = useCart();
  const [messages, setMessages] = useState(readHistory);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-MAX_KEEP))); } catch { /* chặn lưu thì thôi */ }
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); abortRef.current?.abort(); };
  }, [onClose]);

  const send = async (raw) => {
    const content = String(raw || '').trim().slice(0, MAX_CHARS);
    if (!content || busy) return;
    const next = [...messages, { role: 'user', content }];
    setMessages(next);
    setText('');
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const payload = next.slice(-MAX_SEND).map((m) => ({ role: m.role, content: m.content.slice(0, 2400) }));
      const r = await api.chat({ messages: payload, lang }, { signal: controller.signal });
      setMessages((cur) => [...cur, { role: 'assistant', content: r.reply || t('chat.error'), products: Array.isArray(r.products) ? r.products : [] }]);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setMessages((cur) => [...cur, { role: 'assistant', content: err?.status === 429 ? t('chat.busy') : t('chat.error'), local: true }]);
    } finally {
      if (abortRef.current === controller) { abortRef.current = null; setBusy(false); }
    }
  };

  const pick = (key) => {
    // Hướng dẫn đặt hàng trả lời ngay trên máy, không cần hỏi máy chủ.
    if (key === 'chat.howto') {
      setMessages((cur) => [...cur, { role: 'user', content: t(key) }, { role: 'assistant', content: t('chat.howtoAnswer'), local: true }]);
      return;
    }
    send(t(key));
  };

  const addToCart = (product) => {
    if (!add(product, 1)) return;
    setAdded(product.id);
    window.setTimeout(() => setAdded((cur) => (cur === product.id ? null : cur)), 1500);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); }
  };
  const reset = () => { abortRef.current?.abort(); setBusy(false); setMessages([]); };
  const inCart = new Map(items.map((i) => [i.id, i.quantity]));

  return (
    <section className="chat-panel" role="dialog" aria-label={t('chat.title')}>
      <header className="chat-head">
        <img src="/mascot/head.webp" alt="" width="280" height="426" className="chat-avatar" />
        <div>
          <strong>{t('chat.title')}</strong>
          <small>{t('chat.subtitle')}</small>
        </div>
        {messages.length > 0 && <button type="button" className="chat-reset" onClick={reset}>{t('chat.reset')}</button>}
        <button type="button" className="chat-close" aria-label={t('chat.close')} onClick={onClose}>×</button>
      </header>

      <div className="chat-list" ref={listRef} aria-live="polite">
        <div className="chat-msg bot"><p>{t('chat.hello')}</p></div>
        {messages.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role === 'user' ? 'me' : 'bot'}`}>
            <p>{m.content}</p>
            {m.products?.length > 0 && (
              <div className="chat-products">
                {m.products.map((p) => {
                  const canBuy = p.price > 0 && p.stock > 0;
                  const qty = inCart.get(p.id) || 0;
                  return (
                    <article key={p.id} className="chat-product">
                      <ProductImage src={p.image_url} alt="" sizes="56px" />
                      <div>
                        <b>{p.name}</b>
                        <span>{p.price > 0 ? `${formatVND(p.price)} / ${unit(p.unit)}` : t('card.noPrice')}</span>
                        {!canBuy && p.price > 0 && <small>{t('card.soldOut')}</small>}
                      </div>
                      <button type="button" className="btn btn-primary" disabled={!canBuy} onClick={() => addToCart(p)}>
                        {added === p.id ? t('chat.added') : qty > 0 ? t('chat.addMore', { n: qty }) : t('chat.add')}
                      </button>
                    </article>
                  );
                })}
                {inCart.size > 0 && <Link to="/gio-hang" className="chat-cart-link" onClick={onClose}>{t('chat.toCart')}</Link>}
              </div>
            )}
          </div>
        ))}
        {busy && <div className="chat-msg bot typing" aria-label={t('chat.typing')}><span /><span /><span /></div>}
        {messages.length === 0 && (
          <div className="chat-chips">
            {SUGGESTIONS.map((key) => <button key={key} type="button" onClick={() => pick(key)}>{t(key)}</button>)}
          </div>
        )}
      </div>

      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea
          ref={inputRef} rows={1} value={text} maxLength={MAX_CHARS} placeholder={t('chat.placeholder')}
          aria-label={t('chat.placeholder')} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown}
        />
        <button type="submit" className="chat-send" disabled={busy || !text.trim()} aria-label={t('chat.send')}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 11.5 21 3l-8.5 18-2-7.5z" fill="currentColor" /></svg>
        </button>
      </form>
      <p className="chat-note">{t('chat.note')}</p>
    </section>
  );
}
