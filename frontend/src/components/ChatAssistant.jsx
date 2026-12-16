import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatVND } from '../api';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import ProductImage from './ProductImage.jsx';
import SupportChat from './SupportChat.jsx';
import { Photo, PhotoButton, PhotoPreview, base64Of, usePhoto } from './ChatPhoto.jsx';

const STORE_KEY = 'gao_chat';
const MAX_KEEP = 30;          // số tin giữ lại trong phiên
const MAX_SEND = 16;          // số tin gửi lên máy chủ mỗi lượt
const MAX_CHARS = 600;
const SUGGESTIONS = ['chat.s4', 'chat.s1', 'chat.s2', 'chat.s5', 'chat.s3', 'chat.howto'];

const readHistory = () => {
  try {
    const list = JSON.parse(sessionStorage.getItem(STORE_KEY) || '[]');
    return Array.isArray(list) ? list.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').slice(-MAX_KEEP) : [];
  } catch { return []; }
};

/** Lưu trong phiên: chỉ giữ hai ảnh mới nhất, hết chỗ thì bỏ hẳn ảnh. */
function saveHistory(messages) {
  const list = messages.slice(-MAX_KEEP);
  const photos = list.filter((m) => m.image).slice(-2);
  const keep = (some) => JSON.stringify(list.map((m) => (m.image && !some.includes(m) ? { ...m, image: undefined, hadImage: true } : m)));
  try { sessionStorage.setItem(STORE_KEY, keep(photos)); } catch { try { sessionStorage.setItem(STORE_KEY, keep([])); } catch { /* chặn lưu thì thôi */ } }
}

/** Món nằm trong đơn nháp trợ lý vừa lên (khách đã nói rõ loại và số lượng). */
const draftItems = (products) => products.filter((p) => p.suggested_quantity > 0);

/**
 * Khung chat tư vấn mở từ cô bé mascot (12/12/2026). Lời trợ lý hiện dạng chữ thường (không HTML); gợi ý sản phẩm
 * là thẻ có nút "Thêm vào giỏ" — giá trên thẻ lấy từ máy chủ, đơn hàng vẫn do máy chủ tính lại.
 * `view` = 'bot' (trợ lý) hoặc 'staff' (chat với nhân viên, 14/12/2026).
 */
export default function ChatAssistant({ onClose, view = 'bot', onView, ask = null, onAsked }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, lang, unit } = useI18n();
  const { add, items } = useCart();
  const [messages, setMessages] = useState(readHistory);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(null);
  const [amounts, setAmounts] = useState({});      // số lượng khách chỉnh trên thẻ, theo "lượt-mã hàng"
  const photo = usePhoto(t('chat.photoBad'));
  const staffView = view === 'staff';
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    saveHistory(messages);
    const list = listRef.current;
    if (!list) return;
    // Câu trả lời kèm nhiều thẻ hàng dài hơn khung: cuộn tới đầu câu để khách đọc lời tư vấn trước, không nhảy xuống cuối.
    const answer = !busy && messages[messages.length - 1]?.role === 'assistant' ? [...list.querySelectorAll(':scope > .chat-msg')].pop() : null;
    list.scrollTo({ top: answer ? answer.offsetTop - list.offsetTop - 8 : list.scrollHeight, behavior: 'smooth' });
  }, [messages, busy, staffView]);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); abortRef.current?.abort(); };
  }, [onClose]);

  const send = async (raw, image = '') => {
    const content = String(raw || '').trim().slice(0, MAX_CHARS);
    if ((!content && !image) || busy) return;
    const next = [...messages, { role: 'user', content, ...(image ? { image } : {}) }];
    setMessages(next);
    setText('');
    if (image) photo.clear();
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const recent = next.slice(-MAX_SEND);
      const photos = recent.filter((m) => m.image).slice(-2);
      const payload = recent.map((m) => ({ role: m.role, content: (m.content || (photos.includes(m) ? '' : `[${t('chat.photoAlt')}]`)).slice(0, 2400), ...(photos.includes(m) ? { image: base64Of(m.image) } : {}) }));
      const r = await api.chat({ messages: payload, lang }, { signal: controller.signal });
      setMessages((cur) => [...cur, { role: 'assistant', content: r.reply || t('chat.error'), products: Array.isArray(r.products) ? r.products : [], draft: !!r.draft, handoff: !!r.handoff }]);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setMessages((cur) => [...cur, { role: 'assistant', content: err?.status === 429 ? t('chat.busy') : t('chat.error'), local: true }]);
    } finally {
      if (abortRef.current === controller) { abortRef.current = null; setBusy(false); }
    }
  };

  // Câu hỏi khách bấm từ trang (nút "Hỏi Bé Gạo"): gửi một lần; trợ lý đang bận thì để sẵn trong ô nhập.
  useEffect(() => {
    if (!ask?.text) return;
    if (busy) setText(ask.text); else send(ask.text);
    onAsked?.();
  }, [ask]);

  const pick = (key) => {
    // Hướng dẫn đặt hàng trả lời ngay trên máy, không cần hỏi máy chủ.
    if (key === 'chat.howto') {
      setMessages((cur) => [...cur, { role: 'user', content: t(key) }, { role: 'assistant', content: t('chat.howtoAnswer'), local: true }]);
      return;
    }
    send(t(key));
  };

  const quantityOf = (index, p) => Math.max(1, Math.min(amounts[`${index}-${p.id}`] ?? p.suggested_quantity ?? p.hint_quantity ?? 1, p.stock));
  /** Đơn nháp: đưa hết vào giỏ rồi mở trang đặt hàng; khách tự điền địa chỉ và bấm đặt. */
  const orderDraft = (index, products) => {
    const ok = draftItems(products).filter((p) => add(p, quantityOf(index, p)));
    if (!ok.length) return;
    onClose();
    navigate(user ? '/dat-hang' : '/dat-nhanh');
  };

  const addToCart = (product, quantity) => {
    if (!add(product, quantity)) return;
    setAdded(product.id);
    window.setTimeout(() => setAdded((cur) => (cur === product.id ? null : cur)), 1500);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text, photo.url); }
  };
  const reset = () => { abortRef.current?.abort(); setBusy(false); setMessages([]); setAmounts({}); photo.clear(); };
  const inCart = new Map(items.map((i) => [i.id, i.quantity]));

  return (
    <section className="chat-panel" role="dialog" aria-label={staffView ? t('support.title') : t('chat.title')}>
      <header className="chat-head">
        <img src="/mascot/head.webp" alt="" width="280" height="426" className="chat-avatar" />
        <div>
          <strong>{staffView ? t('support.title') : t('chat.title')}</strong>
          <small>{staffView ? t('support.subtitle') : t('chat.subtitle')}</small>
        </div>
        {!staffView && messages.length > 0 && <button type="button" className="chat-reset" onClick={reset}>{t('chat.reset')}</button>}
        <button type="button" className="chat-close" aria-label={t('chat.close')} onClick={onClose}>×</button>
      </header>
      <button type="button" className="chat-switch" onClick={() => onView(staffView ? 'bot' : 'staff')}>
        {staffView ? `‹ ${t('chat.backToBot')}` : <>💬 {t('chat.staff')} ›</>}
      </button>

      {staffView ? <SupportChat transcript={messages} firstPhoto={photo.url || messages.slice(-6).findLast((m) => m.image)?.image || ''} /> : <>
      <div className="chat-list" ref={listRef} aria-live="polite">
        <div className="chat-msg bot"><p>{t('chat.hello')}</p></div>
        {messages.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role === 'user' ? 'me' : 'bot'}`}>
            {m.image && <Photo src={m.image} />}
            {(m.content || m.hadImage) && <p>{m.content || `[${t('chat.photoAlt')}]`}</p>}
            {m.products?.length > 0 && (
              <div className="chat-products">
                {m.products.map((p) => {
                  const canBuy = p.price > 0 && p.stock > 0;
                  const qty = inCart.get(p.id) || 0;
                  const key = `${i}-${p.id}`;
                  const chosen = quantityOf(i, p);
                  return (
                    <article key={p.id} className="chat-product">
                      <ProductImage src={p.image_url} alt="" sizes="56px" />
                      <div>
                        <b>{p.name}</b>
                        <span>{p.price > 0 ? `${formatVND(p.price)} / ${unit(p.pack || p.unit)}` : t('card.noPrice')}</span>
                        {!canBuy && p.price > 0 && <small>{t('card.soldOut')}</small>}
                      </div>
                      {canBuy && (
                        <div className="chat-qty">
                          <button type="button" aria-label={t('chat.less', { name: p.name })} disabled={chosen <= 1} onClick={() => setAmounts((cur) => ({ ...cur, [key]: chosen - 1 }))}>−</button>
                          <output>{chosen}</output>
                          <button type="button" aria-label={t('chat.more', { name: p.name })} disabled={chosen >= p.stock} onClick={() => setAmounts((cur) => ({ ...cur, [key]: chosen + 1 }))}>+</button>
                        </div>
                      )}
                      {!(m.draft && p.suggested_quantity) && (
                        <button type="button" className="btn btn-primary" disabled={!canBuy} onClick={() => addToCart(p, chosen)}>
                          {added === p.id ? t('chat.added') : qty > 0 ? t('chat.addMore', { n: qty }) : t('chat.add')}
                        </button>
                      )}
                    </article>
                  );
                })}
                {m.draft && (
                  <button type="button" className="btn btn-primary btn-block chat-draft" onClick={() => orderDraft(i, m.products)}>
                    {t('chat.draftAll')}
                    <small>{t('chat.draftTotal', { total: formatVND(draftItems(m.products).reduce((sum, p) => sum + p.price * quantityOf(i, p), 0)) })}</small>
                  </button>
                )}
                {inCart.size > 0 && <Link to="/gio-hang" className="chat-cart-link" onClick={onClose}>{t('chat.toCart')}</Link>}
              </div>
            )}
            {m.handoff && <button type="button" className="btn btn-secondary chat-handoff" onClick={() => onView('staff')}>💬 {t('chat.staff')}</button>}
          </div>
        ))}
        {busy && <div className="chat-msg bot typing" aria-label={t('chat.typing')}><span /><span /><span /></div>}
        {messages.length === 0 && (
          <div className="chat-chips">
            {SUGGESTIONS.map((key) => <button key={key} type="button" onClick={() => pick(key)}>{t(key)}</button>)}
          </div>
        )}
      </div>

      <PhotoPreview photo={photo} />
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(text, photo.url); }} onPaste={photo.onPaste}>
        <PhotoButton photo={photo} />
        <textarea
          ref={inputRef} rows={1} value={text} maxLength={MAX_CHARS} placeholder={t('chat.placeholder')}
          aria-label={t('chat.placeholder')} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown}
        />
        <button type="submit" className="chat-send" disabled={busy || photo.busy || (!text.trim() && !photo.url)} aria-label={t('chat.send')}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 11.5 21 3l-8.5 18-2-7.5z" fill="currentColor" /></svg>
        </button>
      </form>
      <p className="chat-note">{t('chat.note')}</p>
      </>}
    </section>
  );
}
