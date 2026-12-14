import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n/index.jsx';
import { isQuiet, readSupport } from '../support-session.js';

// Khung chat chỉ tải khi khách bấm vào cô bé (12/12/2026).
const ChatAssistant = lazy(() => import('./ChatAssistant.jsx'));
const CHAT_OPEN_KEY = 'gao_chat_open';
const CHAT_VIEW_KEY = 'gao_chat_view';
const readChatView = () => { try { return sessionStorage.getItem(CHAT_VIEW_KEY) === 'staff' ? 'staff' : 'bot'; } catch { return 'bot'; } };
const STAFF_POLL_MS = 30_000;
const readChatOpen = () => { try { return sessionStorage.getItem(CHAT_OPEN_KEY) === '1'; } catch { return false; } };

const SHOW_AFTER_MS = 1200;
const HIDE_AFTER_MS = 12000;

/**
 * Lời của cô bé theo từng trang:
 *  - greet: chào khách (trang chủ và các trang khác)
 *  - cart: giỏ hàng — mỗi lần bấm là một bước đặt hàng, theo thứ tự
 *  - track: tra cứu đơn — nhắc nhập số điện thoại
 */
export const MASCOT_SCRIPTS = {
  greet: ['mascot.greeting'],
  cart: ['mascot.cart1', 'mascot.cart2', 'mascot.cart3', 'mascot.cart4'],
  track: ['mascot.track'],
};

const seenKey = (scene) => (scene === 'greet' ? 'gao_mascot_greeted' : `gao_mascot_seen_${scene}`);
const alreadySeen = (scene) => {
  try { return sessionStorage.getItem(seenKey(scene)) === '1'; } catch { return false; }
};
const rememberSeen = (scene) => {
  try { sessionStorage.setItem(seenKey(scene), '1'); } catch { /* trình duyệt chặn lưu thì chỉ nói lại */ }
};

/**
 * Cô bé ở góc màn hình. Mỗi trang tự nói câu đầu tiên một lần mỗi lượt vào (trang có nhiều bước thì bấm
 * "Tiếp" trong bong bóng). Bấm vào cô bé thì mở khung chat tư vấn (12/12/2026); chuyển trang khung chat vẫn mở.
 */
export default function Mascot({ scene = 'greet' }) {
  const { t } = useI18n();
  const lines = MASCOT_SCRIPTS[scene] || MASCOT_SCRIPTS.greet;
  const steps = lines.length > 1;
  const [step, setStep] = useState(-1);          // -1 = đang im

  useEffect(() => {
    // Giỏ hàng đã có nút "Đặt hàng" cố định ngay trước mắt: cô bé không tự bật lời nhắc lên che tổng tiền,
    // khách bấm vào cô mới nói.
    if (scene === 'cart' || alreadySeen(scene)) return undefined;
    const timer = setTimeout(() => { rememberSeen(scene); setStep(0); }, SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [scene]);

  useEffect(() => {
    if (step < 0) return undefined;
    const timer = setTimeout(() => setStep(-1), HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [step]);

  // Khách cuộn xuống đọc hàng / điền form thì cô bé thu nhỏ vào góc cho khỏi che nội dung và nút mua;
  // cuộn lên đầu trang hoặc bấm vào cô thì hiện lại.
  const [scrolled, setScrolled] = useState(false);
  const [peek, setPeek] = useState(false);       // khách vừa bấm vào cô lúc đang thu nhỏ
  useEffect(() => {
    const onScroll = () => { setScrolled(window.scrollY > 140); setPeek(false); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const next = () => setStep((cur) => (steps ? (cur + 1) % lines.length : cur < 0 ? 0 : -1));
  const [chatOpen, setChatOpen] = useState(readChatOpen);
  useEffect(() => {
    try { sessionStorage.setItem(CHAT_OPEN_KEY, chatOpen ? '1' : '0'); } catch { /* chặn lưu thì thôi */ }
  }, [chatOpen]);
  const [chatView, setChatView] = useState(readChatView);
  useEffect(() => {
    try { sessionStorage.setItem(CHAT_VIEW_KEY, chatView); } catch { /* chặn lưu thì thôi */ }
  }, [chatView]);

  // Khách đã nhắn cho nhân viên rồi đóng khung chat: thỉnh thoảng hỏi xem có trả lời chưa để gắn số lên cô bé.
  const [staffNews, setStaffNews] = useState(0);
  const watching = chatOpen && chatView === 'staff';
  useEffect(() => {
    if (watching) { setStaffNews(0); return undefined; }
    let stopped = false;
    const check = async () => {
      const saved = readSupport();
      if (document.hidden || isQuiet(saved)) return;
      try {
        const r = await api.supportSync({ id: saved.id, token: saved.token, after: saved.seen || 0 });
        if (!stopped) setStaffNews(r.messages.filter((m) => m.sender === 'staff').length);
      } catch { /* mất mạng hoặc cuộc chat không còn: thử lại lượt sau */ }
    };
    check();
    const timer = window.setInterval(check, STAFF_POLL_MS);
    document.addEventListener('visibilitychange', check);
    return () => { stopped = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [watching]);

  const openChat = () => {
    setPeek(true); setStep(-1);
    if (!chatOpen && staffNews > 0) setChatView('staff');
    setChatOpen((cur) => !cur);
  };
  const closeChat = useCallback(() => setChatOpen(false), []);

  // Nút "Hỏi Bé Gạo" / "Nhận báo giá buôn" trong trang (14/12/2026): mở khung chat và gửi luôn câu hỏi của khách.
  const [ask, setAsk] = useState(null);
  const clearAsk = useCallback(() => setAsk(null), []);
  useEffect(() => {
    const onAsk = (e) => {
      const { text = '', view = 'bot' } = e.detail || {};
      setPeek(true); setStep(-1);
      setChatView(view === 'staff' ? 'staff' : 'bot');
      setAsk(text ? { text: String(text) } : null);
      setChatOpen(true);
    };
    window.addEventListener('gao:ask', onAsk);
    return () => window.removeEventListener('gao:ask', onAsk);
  }, []);
  const open = step >= 0 && !chatOpen;

  return (
    <>
    <aside className={`mascot${scrolled && !peek && !chatOpen && !staffNews ? ' tucked' : ''}${chatOpen ? ' chatting' : ''}`} aria-label={t('mascot.aria')}>
      {open && (
        <div className="mascot-bubble" role="status">
          {steps && <small className="mascot-step">{t('mascot.step', { n: step + 1, total: lines.length })}</small>}
          <p>{t(lines[step])}</p>
          {steps && (
            <button type="button" className="mascot-next" onClick={next}>
              {step === lines.length - 1 ? t('mascot.restart') : t('mascot.next')}
            </button>
          )}
          <button type="button" className="mascot-ask" onClick={openChat}>{t('chat.open')}</button>
          <button type="button" className="mascot-close" aria-label={t('mascot.close')} onClick={() => setStep(-1)}>×</button>
        </div>
      )}
      <button type="button" className="mascot-figure" aria-label={staffNews > 0 ? t('support.unread', { n: staffNews }) : t('chat.openAria')} aria-expanded={chatOpen} aria-haspopup="dialog" onClick={openChat}>
        <img src="/mascot/body.webp" alt="" width="280" height="426" decoding="async" />
        <span className="mascot-head">
          <img src="/mascot/head.webp" alt="" width="280" height="426" decoding="async" />
          <img src="/mascot/blink.webp" alt="" className="mascot-blink" width="280" height="426" decoding="async" />
        </span>
        <span className="mascot-chat-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 5h16v10H9l-5 4z" fill="currentColor" /></svg>
        </span>
        {staffNews > 0 && <span className="mascot-unread" aria-hidden="true">{staffNews}</span>}
      </button>
    </aside>
    {chatOpen && <Suspense fallback={null}><ChatAssistant onClose={closeChat} view={chatView} onView={setChatView} ask={ask} onAsked={clearAsk} /></Suspense>}
    </>
  );
}
