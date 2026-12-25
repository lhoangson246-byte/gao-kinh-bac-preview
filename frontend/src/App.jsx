import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import Mascot from './components/Mascot.jsx';
import Splash from './components/Splash.jsx';

// Không che form khi khách đang điền đặt hàng hoặc đăng nhập. Giỏ hàng và tra cứu đơn có lời hướng dẫn riêng.
const MASCOT_HIDDEN = ['/dat-hang', '/dat-nhanh', '/dang-nhap', '/dang-ky'];
const MASCOT_SCENE = { '/gio-hang': 'cart', '/tra-cuu-don': 'track' };
import Navbar from './components/Navbar.jsx';
import ShopNotices from './components/ShopNotices.jsx';
import Footer from './components/Footer.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import PageLoadBoundary from './components/PageLoadBoundary.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { useI18n } from './i18n/index.jsx';

import Home from './pages/Home.jsx';
const Login = lazy(() => import('./pages/Login.jsx'));
const Register = lazy(() => import('./pages/Register.jsx'));
const Cart = lazy(() => import('./pages/Cart.jsx'));
const Checkout = lazy(() => import('./pages/Checkout.jsx'));
const QuickCheckout = lazy(() => import('./pages/QuickCheckout.jsx'));
const Orders = lazy(() => import('./pages/Orders.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));
const Retail = lazy(() => import('./pages/Retail.jsx'));
const TrackOrder = lazy(() => import('./pages/TrackOrder.jsx'));
const About = lazy(() => import('./pages/About.jsx'));
const News = lazy(() => import('./pages/News.jsx'));
const Delivery = lazy(() => import('./pages/Delivery.jsx'));
const Debts = lazy(() => import('./pages/Debts.jsx'));
const DayClosing = lazy(() => import('./pages/DayClosing.jsx'));
const Attendance = lazy(() => import('./pages/Attendance.jsx'));
const Inventory = lazy(() => import('./pages/Inventory.jsx'));
const SupportDesk = lazy(() => import('./components/SupportDesk.jsx'));
const StaffTasks = lazy(() => import('./components/StaffTasks.jsx'));
const PriceList = lazy(() => import('./pages/PriceList.jsx'));
const Documents = lazy(() => import('./pages/Documents.jsx'));
const NewsBuilder = lazy(() => import('./pages/NewsBuilder.jsx'));
import NotFound from './pages/NotFound.jsx';

// Khoá dịch cho tiêu đề tab của từng trang khách; trang quản trị giữ tiếng Việt.
const PAGE_TITLES = {
  '/': 'title.home',
  '/gio-hang': 'title.cart',
  '/dat-hang': 'title.checkout',
  '/dat-nhanh': 'title.quick',
  '/don-hang': 'title.orders',
  '/tai-khoan': 'title.account',
  '/dang-nhap': 'title.login',
  '/dang-ky': 'title.register',
  '/tra-cuu-don': 'nav.track',
  '/ve-chung-toi': 'nav.about',
  '/ve-chung-toi/danh-gia': 'about.tabReviews',
};
const ADMIN_TITLES = {
  '/quan-tri': 'Quản trị cửa hàng',
  '/quan-tri/ban-hang': 'Bán hàng tại quầy',
  '/quan-tri/giao-hang': 'Giao hàng',
  '/quan-tri/cong-no': 'Theo dõi công nợ',
  '/quan-tri/dong-ngay': 'Đóng ngày',
  '/quan-tri/cham-cong': 'Chấm công',
  '/quan-tri/kho': 'Kho hàng',
  '/quan-tri/giay-to': 'Giấy tờ',
  '/quan-tri/bang-tin': 'Thiết kế Bảng tin',
};

// Tải sẵn trang Giỏ hàng / Đặt nhanh / Đặt hàng lúc trình duyệt rảnh (02/12/2026): chạm "Giỏ hàng" / "Xem giỏ" là mở ngay,
// không phải chờ tải thêm tệp qua mạng điện thoại.
function usePrefetchCheckout() {
  useEffect(() => {
    const load = () => { import('./pages/Cart.jsx'); import('./pages/QuickCheckout.jsx'); import('./pages/Checkout.jsx'); };
    const idle = window.requestIdleCallback ? window.requestIdleCallback(load, { timeout: 4000 }) : window.setTimeout(load, 2500);
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(idle) : window.clearTimeout(idle));
  }, []);
}

export default function App() {
  usePrefetchCheckout();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useI18n();
  const { can, user } = useAuth();
  const isStaff = user?.role === 'admin' || user?.role === 'staff';
  const isAdminArea = location.pathname.startsWith('/quan-tri');

  // Bấm vào thông báo đơn mới khi app đang mở: service worker nhờ app chuyển tới đúng đơn.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMessage = (event) => {
      const url = event.data?.type === 'gao:open' ? event.data.url : null;
      if (typeof url !== 'string' || !/^\/(?!\/)/.test(url)) return;
      // Tin nhắn của khách: đang ở trang quản trị thì chỉ bật cửa sổ chat, không rời trang đang làm dở.
      const chat = /^\/quan-tri\?chat=(\d+)$/.exec(url);
      if (chat && window.location.pathname.startsWith('/quan-tri')) window.dispatchEvent(new CustomEvent('gao:chat-open', { detail: Number(chat[1]) }));
      else navigate(url);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    navigator.serviceWorker.startMessages?.();
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);

  // Cuộn lên đầu khi chuyển trang — giống trải nghiệm ứng dụng.
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  // Tiêu đề tab đổi theo trang và theo ngôn ngữ đang chọn.
  useEffect(() => {
    // Bảng tin tự đặt tiêu đề / mô tả theo từng bài (pages/News.jsx).
    if (location.pathname.startsWith('/bang-tin')) return;
    const key = PAGE_TITLES[location.pathname];
    const page = ADMIN_TITLES[location.pathname] || (key && t(key));
    document.title = page ? `${page} · Gạo Kinh Bắc` : t('title.default');
  }, [location.pathname, t]);

  if (isAdminArea) {
    return (
      <main className="admin-main">
        <PageLoadBoundary key={location.pathname}>
        <Suspense fallback={<div className="loading-state" role="status"><span></span>{t('common.adminLoading')}</div>}>
        <Routes>
          <Route
            path="/quan-tri"
            element={<ProtectedRoute staffOnly><Admin /></ProtectedRoute>}
          />
          <Route
            path="/quan-tri/ban-hang"
            element={<ProtectedRoute permission="retail.sell"><Retail /></ProtectedRoute>}
          />
          <Route
            path="/quan-tri/giao-hang"
            element={<ProtectedRoute permission="delivery"><Delivery /></ProtectedRoute>}
          />
          <Route
            path="/quan-tri/cong-no"
            element={<ProtectedRoute permission="debt.view"><Debts /></ProtectedRoute>}
          />
          <Route
            path="/quan-tri/dong-ngay"
            element={<ProtectedRoute permission="revenue.view"><DayClosing /></ProtectedRoute>}
          />
          <Route
            path="/quan-tri/cham-cong"
            element={<ProtectedRoute staffOnly><Attendance /></ProtectedRoute>}
          />
          <Route
            path="/quan-tri/kho"
            element={<ProtectedRoute staffOnly><Inventory /></ProtectedRoute>}
          />
          <Route
            path="/quan-tri/bang-gia"
            element={<ProtectedRoute staffOnly><PriceList /></ProtectedRoute>}
          />
          <Route
            path="/quan-tri/giay-to"
            element={<ProtectedRoute permission="documents.manage"><Documents /></ProtectedRoute>}
          />
          <Route
            path="/quan-tri/bang-tin/:page?"
            element={<ProtectedRoute permission="news.edit"><NewsBuilder /></ProtectedRoute>}
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </PageLoadBoundary>
        {/* Cửa sổ chat với khách: có ở mọi trang quản trị, chỉ với tài khoản được cấp quyền "Chat với khách". */}
        {can('support.chat') && <Suspense fallback={null}><SupportDesk /></Suspense>}
        {/* Ghi chú, hạn chót, việc cần làm (25/12/2026): góc trái dưới, mọi tài khoản nhân viên. */}
        {isStaff && <Suspense fallback={null}><StaffTasks /></Suspense>}
      </main>
    );
  }

  return (
    <>
      {/* Màn hình chào khi khách mở link (02/12/2026): logo → shipper + "Giao hàng tại thành phố Bắc Ninh". */}
      <Splash />
      <a className="skip-link" href="#noi-dung">{t('nav.skip')}</a>
      <Navbar />
      <ShopNotices />
      <main className="container" id="noi-dung">
        <PageLoadBoundary key={location.pathname}>
        <Suspense fallback={<div className="loading-state" role="status"><span></span>{t('common.loading')}</div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/dang-nhap" element={<Login />} />
          <Route path="/dang-ky" element={<Register />} />
          <Route path="/gio-hang" element={<Cart />} />
          <Route path="/dat-nhanh" element={<QuickCheckout />} />
          <Route path="/tra-cuu-don" element={<TrackOrder />} />
          <Route path="/ve-chung-toi" element={<About />} />
          <Route path="/ve-chung-toi/danh-gia" element={<About />} />
          <Route path="/bang-tin" element={<News />} />
          <Route path="/bang-tin/chuyen-muc/:category" element={<News />} />
          <Route path="/bang-tin/:slug" element={<News />} />
          <Route
            path="/dat-hang"
            element={<ProtectedRoute><Checkout /></ProtectedRoute>}
          />
          <Route
            path="/don-hang"
            element={<ProtectedRoute><Orders /></ProtectedRoute>}
          />
          <Route
            path="/tai-khoan"
            element={<ProtectedRoute><Profile /></ProtectedRoute>}
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </PageLoadBoundary>
      </main>
      {/* Giỏ hàng và tra cứu đơn: bỏ chân trang cho ngắn, khách không phải cuộn. */}
      {!['/gio-hang', '/tra-cuu-don'].includes(location.pathname) && <Footer />}
      {!MASCOT_HIDDEN.includes(location.pathname) && (
        <Mascot key={MASCOT_SCENE[location.pathname] || 'greet'} scene={MASCOT_SCENE[location.pathname] || 'greet'} />
      )}
    </>
  );
}
