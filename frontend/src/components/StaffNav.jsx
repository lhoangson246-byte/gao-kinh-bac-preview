import { NavLink, useLocation } from 'react-router-dom';
import useScrollTabs from './useScrollTabs.js';
import { useAuth } from '../context/AuthContext.jsx';
import { PRICE_VIEW_PERMISSIONS } from '../priceAccess.js';

const ADMIN_TAB_PERMISSIONS = ['orders.view', 'products.manage', 'customers.manage', 'revenue.view', 'news.edit'];
const INVENTORY_PERMISSIONS = ['inventory.view', 'inventory.receive', 'inventory.transfer', 'inventory.count'];

/**
 * Hàng tab dưới thanh trên cùng ở các trang của nhân viên (giao hàng, công nợ, chấm công). Luôn hiện
 * cả trên điện thoại, vì ở đó thanh trên cùng ẩn các nút phụ cho đủ chỗ.
 */
export default function StaffNav() {
  const { user, can } = useAuth();
  const tabsRef = useScrollTabs(useLocation().pathname);
  const isAdmin = user?.role === 'admin';
  const links = [
    !isAdmin && can('delivery') && ['/quan-tri/giao-hang', '🛵 Giao hàng'],
    INVENTORY_PERMISSIONS.some((p) => can(p)) && ['/quan-tri/kho', '📦 Kho hàng'],
    PRICE_VIEW_PERMISSIONS.some((p) => can(p)) && ['/quan-tri/bang-gia', '💰 Bảng giá'],
    can('debt.view') && ['/quan-tri/cong-no', '📒 Công nợ'],
    can('documents.manage') && ['/quan-tri/giay-to', '🗂 Giấy tờ'],
    ['/quan-tri/cham-cong', '⏱ Chấm công'],
    (isAdmin || ADMIN_TAB_PERMISSIONS.some((p) => can(p))) && ['/quan-tri', '▤ Quản trị'],
  ].filter(Boolean);
  if (links.length < 2) return null;
  return (
    <nav className="staff-nav" aria-label="Trang làm việc" ref={tabsRef}>
      {links.map(([to, label]) => <NavLink key={to} to={to} end>{label}</NavLink>)}
    </nav>
  );
}
