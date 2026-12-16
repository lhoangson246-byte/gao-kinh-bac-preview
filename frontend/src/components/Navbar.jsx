import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import InstallButton from './InstallButton.jsx';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import { toast } from './Toasts.jsx';
import { AboutIcon, AccountIcon, AdminIcon, CartIcon, HomeIcon, OrdersIcon } from './Icons.jsx';

export default function Navbar() {
  const { user, isStaff, logout } = useAuth();
  const { count } = useCart();
  const { t } = useI18n();
  const navigate = useNavigate();
  // Trang đặt hàng nhanh có thanh "Đặt hàng ngay" riêng ở đáy màn hình.
  const { pathname } = useLocation();
  const quickCheckout = pathname === '/dat-nhanh';
  // Mục "Về chúng tôi" mở thẳng Bảng tin (16/12/2026); giới thiệu và đánh giá là hai tab bên cạnh.
  const aboutActive = pathname.startsWith('/bang-tin') || pathname.startsWith('/ve-chung-toi') ? 'active' : '';

  return (
    <>
      <header className="navbar">
        <div className="container nav-inner">
          <Link to="/" className="brand" aria-label="Gạo Kinh Bắc">
            <img src="/logo-mark.png" alt={t('brand.logoAlt')} className="brand-logo"
                 width="40" height="40" />
            <span>Gạo Kinh Bắc<small>{t('brand.tagline')}</small></span>
          </Link>

          <div className="nav-panel">
            <nav className="nav-links" aria-label={t('nav.main')}>
              <NavLink to="/">{t('nav.shop')}</NavLink>
              <NavLink to="/gio-hang">
                {t('nav.cart')} {count > 0 && <span className="badge">{count}</span>}
              </NavLink>
              {user ? <NavLink to="/don-hang">{t('nav.orders')}</NavLink> : <NavLink to="/tra-cuu-don">{t('nav.track')}</NavLink>}
              <NavLink to="/bang-tin" className={() => aboutActive}>{t('nav.about')}</NavLink>
            </nav>

            <div className="nav-auth">
              {user ? (
                <>
                  {isStaff && <Link className="btn btn-admin" to="/quan-tri">{t('nav.admin')}</Link>}
                  <Link to="/tai-khoan" className="hello">
                    {user.full_name.split(' ').pop()}
                  </Link>
                  <button className="btn btn-ghost" onClick={async () => { try { await logout(); navigate('/'); } catch (err) { toast(err.message, { tone: 'error' }); } }}>
                    {t('nav.logout')}
                  </button>
                </>
              ) : (
                <>
                  <Link className="btn btn-ghost" to="/dang-nhap">{t('nav.login')}</Link>
                  <Link className="btn btn-primary" to="/dang-ky">{t('nav.register')}</Link>
                </>
              )}
            </div>
          </div>

          {/* Nằm NGOÀI .nav-panel (bị ẩn trên điện thoại) để nút cài app luôn hiện. */}
          <div className="nav-tools">
            <InstallButton />
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      {/* Phải nằm NGOÀI .navbar: .navbar có backdrop-filter, mà thuộc tính đó biến nó
          thành khối chứa cho mọi con position:fixed — khiến thanh điều hướng dưới
          bị neo vào header thay vì đáy màn hình điện thoại. */}
      {!quickCheckout && <nav className="mobile-nav" aria-label={t('nav.app')}>
        <NavLink to="/" end><HomeIcon /><small>{t('nav.tabStore')}</small></NavLink>
        <NavLink to="/gio-hang"><CartIcon /><small>{t('nav.tabCart')}</small>{count > 0 && <b>{count}</b>}</NavLink>
        {/* Chưa đăng nhập thì "Đơn hàng" mở trang tra cứu đơn bằng số điện thoại. */}
        <NavLink to={user ? '/don-hang' : '/tra-cuu-don'}><OrdersIcon /><small>{t('nav.tabOrders')}</small></NavLink>
        <NavLink to="/bang-tin" className={() => aboutActive}><AboutIcon /><small>{t('nav.tabAbout')}</small></NavLink>
        {isStaff ? (
          <NavLink to="/quan-tri"><AdminIcon /><small>{t('nav.tabAdmin')}</small></NavLink>
        ) : (
          <NavLink to={user ? '/tai-khoan' : '/dang-nhap'}><AccountIcon /><small>{t('nav.tabAccount')}</small></NavLink>
        )}
      </nav>}
    </>
  );
}
