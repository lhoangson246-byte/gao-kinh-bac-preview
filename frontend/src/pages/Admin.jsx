import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
const ImagePicker = lazy(() => import('../components/ImagePicker.jsx'));
const GroupManager = lazy(() => import('../components/GroupManager.jsx'));
const UpsellManager = lazy(() => import('../components/UpsellManager.jsx'));
const CustomerProfiles = lazy(() => import('../components/CustomerProfiles.jsx'));
const ProductsByGroup = lazy(() => import('../components/ProductsByGroup.jsx'));
import OrderAlerts from '../components/OrderAlerts.jsx';
import PushSettings from '../components/PushSettings.jsx';
import { api, salePercent, PRODUCT_CATEGORIES, formatDateTime, formatVND, pointsForLines, mapLink, STATUS_LABEL, DELIVERY_SLOT_LABEL, deliveryDateLabel, vietnamDate, webStock, webPlace } from '../api';
import { useAuth } from '../context/AuthContext.jsx';
const RevenueReport = lazy(() => import('../components/RevenueReport.jsx'));
const CustomerManager = lazy(() => import('../components/CustomerManager.jsx'));
const ActivityLog = lazy(() => import('../components/ActivityLog.jsx'));
const AboutManager = lazy(() => import('../components/AboutManager.jsx'));
const NewsManager = lazy(() => import('../components/NewsManager.jsx'));
const DiscountCodeManager = lazy(() => import('../components/DiscountCodeManager.jsx'));
const StaffManager = lazy(() => import('../components/StaffManager.jsx'));
const WholesaleManager = lazy(() => import('../components/WholesaleManager.jsx'));
import ProductImage from '../components/ProductImage.jsx';
import OrdersExportButton from '../components/OrdersExportButton.jsx';
import OrdersTable from '../components/OrdersTable.jsx';
import OrderReturnForm from '../components/OrderReturnForm.jsx';
import BusinessUpdate from '../components/BusinessUpdate.jsx';
import DispatchPanel from '../components/DispatchPanel.jsx';
import OrderLocation from '../components/OrderLocation.jsx';
import { OrderPickups, PickupForm } from '../components/StorePickup.jsx';
import ProofHover from '../components/ProofHover.jsx';
import { PRICE_VIEW_PERMISSIONS } from '../priceAccess.js';
import OrderPrint from '../components/OrderPrint.jsx';
import { ListSkeleton } from '../components/Skeleton.jsx';
import useScrollTabs from '../components/useScrollTabs.js';
const ManualOrderForm = lazy(() => import('../components/ManualOrderForm.jsx'));
import PageLoadBoundary from '../components/PageLoadBoundary.jsx';

/**
 * Cảnh báo khi khối lượng nhập lệch với số kg ghi trong tên hoặc đơn vị (ví dụ tên "25KG" mà
 * khối lượng 50). Khối lượng sai làm sai quà khuyến mãi và mốc giảm giá tại quầy.
 */
/**
 * Tồn của một sản phẩm ở hai nơi, quy ra kg (30/11/2026). Ô tồn ở trang Sản phẩm chỉ để XEM — số lấy từ trang Kho
 * hàng (nhập kho, điều chuyển, kiểm kê, bán hàng đều đi qua nhật ký kho).
 */
function stockParts(product) {
  const weight = Number(product?.weight_kg) || 0;
  const nc = Number(product?.stock) || 0;
  const bs = Number(product?.stock_bs) || 0;
  const show = (n) => (weight > 0
    ? `${(Math.round(n * weight * 10) / 10).toLocaleString('vi-VN')} kg`
    : `${n.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} ${product?.unit || ''}`.trim());
  return { nc: show(nc), bs: show(bs), total: show(nc + bs), totalUnits: nc + bs };
}

function weightMismatch(form) {
  const weight = Number(String(form.weight_kg).replace(',', '.'));
  if (!(weight > 0)) return '';
  const said = [...`${form.name} ${form.unit}`.matchAll(/(\d+(?:[.,]\d+)?)\s*kg/gi)]
    .map((m) => Number(m[1].replace(',', '.')))
    .filter((kg) => kg > 0);
  const other = said.find((kg) => Math.abs(kg - weight) > 1e-9);
  return other !== undefined && !said.includes(weight)
    ? `Tên/đơn vị ghi ${other}kg nhưng khối lượng đang nhập ${weight}kg. Kiểm tra lại: khối lượng sai làm sai quà khuyến mãi và giảm giá tại quầy.`
    : '';
}

const EMPTY = {
  name: '', origin: '', price: '', original_price: '', cost_price: '', category: 'gao', unit: 'kg', weight_kg: '',
  stock: '', description: '', image_url: '',
  // Tích điểm: tắt điểm riêng = theo tiền (1.000đ = 1 điểm); bật = số điểm cố định mỗi túi/bao.
  points_custom: false, points_per_unit: '', is_reward: false,
  group_ids: [],
};
const FILTERS = [
  ['all', 'Tất cả'], ['pending', 'Chờ xác nhận'], ['confirmed', 'Đã xác nhận'],
  ['shipping', 'Đang giao'], ['completed', 'Hoàn thành'], ['cancelled', 'Đã huỷ'],
];
const ACTIVE_STATUSES = ['pending', 'confirmed', 'shipping'];
const NEXT_STEP = {
  pending: ['confirmed', 'Xác nhận đơn'],
  confirmed: ['shipping', 'Bắt đầu giao'],
  shipping: ['completed', 'Đánh dấu hoàn thành'],
};

/** Các mục của trang quản trị và quyền cần có. null = chỉ chủ cửa hàng. */
const TAB_ACCESS = {
  orders: 'orders.view', products: 'products.manage', customers: 'customers.manage', revenue: 'revenue.view',
  wholesale: 'wholesale.manage', activity: null, codes: null, about: null, news: 'news.edit', staff: null, update: null,
};

export default function Admin() {
  const { user, logout, can, isAdmin } = useAuth();
  const allowed = (key) => (TAB_ACCESS[key] ? can(TAB_ACCESS[key]) : isAdmin);
  const firstTab = Object.keys(TAB_ACCESS).find(allowed) || null;
  const canOrders = can('orders.view');
  const canProducts = can('products.manage');
  const canManageOrders = can('orders.manage');
  const [tab, setTab] = useState(firstTab || 'orders');
  const tabsRef = useScrollTabs(tab);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  // Mở đơn từ thông báo: tạm xem dạng thẻ ở mục "Tất cả" để thấy đúng đơn đó.
  const [focusCards, setFocusCards] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [debtSummary, setDebtSummary] = useState(null);   // cảnh báo công nợ quá hạn
  const [filter, setFilter] = useState('pending');
  // Cách xem cố định theo trạng thái (02/11/2026): Chờ xác nhận / Đã xác nhận / Đang giao là thẻ để xử lý
  // từng đơn; Hoàn thành / Đã huỷ / Tất cả là bảng theo ngày.
  // Lọc riêng các đơn khách đã gửi ảnh chuyển khoản, chờ cửa hàng xác nhận nhận tiền.
  const [transferOnly, setTransferOnly] = useState(false);
  const [transferPending, setTransferPending] = useState(0);
  const view = focusCards || transferOnly || ACTIVE_STATUSES.includes(filter) ? 'cards' : 'table';
  const [stats, setStats] = useState(null);
  const [orders, setOrders] = useState([]);
  const [printing, setPrinting] = useState(null);   // các đơn đang in
  const [offset, setOffset] = useState(0);
  const [orderTotal, setOrderTotal] = useState(0);
  const [counts, setCounts] = useState({});
  const requestId = useRef(0);
  const loadedRequest = useRef(0);   // lượt tải gần nhất đã hiện lên màn hình
  const [reloadTick, setReloadTick] = useState(0);
  const productsLoaded = useRef(false);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [groups, setGroups] = useState([]);   // nhóm gạo (bộ lọc trang chủ)
  const [editingId, setEditingId] = useState(null);
  const [formErrors, setFormErrors] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  // Hàng nút lọc chỉ có sau khi tải xong và ở mục Đơn hàng, nên canh lại khi các trạng thái này đổi.
  const filterRef = useScrollTabs(`${filter}|${tab}|${loading}`);
  const [busyId, setBusyId] = useState(null);
  const [returning, setReturning] = useState(null);   // id đơn đang lập phiếu trả / đổi hàng
  const [pickupFor, setPickupFor] = useState(null);   // đơn đang mở form lấy hàng ở cửa hàng (25/11/2026)
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [shippers, setShippers] = useState([]);   // nhân viên giao hàng (để phân công)
  const focusOrder = useRef(null);                 // { id, action } — mở từ thông báo đẩy
  const [highlightId, setHighlightId] = useState(null);

  const reload = useCallback(async ({ refreshProducts = true } = {}) => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      // Chỉ tải phần nhân viên được xem — máy chủ cũng chặn phần còn lại.
      const [statsResult, ordersResult, productsResult] = await Promise.all([
        canOrders || canProducts ? api.adminStats() : Promise.resolve({ stats: null }),
        canOrders
          ? api.adminOrders(transferOnly ? 'all' : filter, transferOnly
            ? { offset: 0, limit: 100, transfer: 'pending' }
            : view === 'table'
              ? { offset: 0, limit: 300, from: dateFrom, to: dateTo || dateFrom }
              : { offset, from: dateFrom, to: dateTo || dateFrom })
          : Promise.resolve({ orders: [], counts: {}, total: 0 }),
        canProducts && (refreshProducts || !productsLoaded.current)
          ? Promise.all([api.adminProducts(), api.adminGroups()])
            .then(([productList, groupList]) => ({ ...productList, groups: groupList.groups }))
          : Promise.resolve(null),
      ]);
      if (id !== requestId.current) return;
      if (!ordersResult.orders.length && offset > 0) {
        setOffset(Math.max(0, offset - 30));
        return;
      }
      loadedRequest.current = id;
      setStats(statsResult.stats);
      setOrders(ordersResult.orders);
      setCounts(ordersResult.counts);
      setOrderTotal(ordersResult.total);
      setTransferPending(ordersResult.transfer_pending || 0);
      if (productsResult) {
        setProducts(productsResult.products);
        setGroups(productsResult.groups || []);
        productsLoaded.current = true;
      }
    } catch (err) {
      if (id === requestId.current) setError(err.message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [filter, offset, canOrders, canProducts, view, dateFrom, dateTo, transferOnly]);

  useEffect(() => {
    if (can('debt.view')) api.debts().then((d) => setDebtSummary(d.summary)).catch(() => {});
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (canManageOrders || can('orders.create')) api.adminShippers().then((d) => setShippers(d.shippers)).catch(() => {});
  }, [canManageOrders]);   // eslint-disable-line react-hooks/exhaustive-deps

  const today = vietnamDate();
  const yesterday = vietnamDate(new Date(Date.now() - 86400000));
  const pickDay = (day) => { setDateFrom(day); setDateTo(day); setOffset(0); };
  const pickFilter = (value) => {
    setFilter(value);
    setOffset(0);
    setFocusCards(false);
    // Đơn đang xử lý (thẻ) luôn hiện mọi ngày để không sót đơn cũ; bảng đơn đã kết thúc mở ra là hôm
    // nay — chọn "Mọi ngày" hoặc khoảng ngày khác nếu cần.
    if (ACTIVE_STATUSES.includes(value)) { setDateFrom(''); setDateTo(''); }
    else if (!dateFrom) pickDay(today);
  };
  // Xuất Excel đúng mục đang xem: trạng thái đang lọc + khoảng ngày (chưa chọn ngày thì hôm nay).
  const exportFrom = dateFrom || today;
  const exportFilters = {
    period: 'range', from: exportFrom, to: dateTo || exportFrom,
    ...(filter !== 'all' ? { status: filter } : {}),
  };

  const assignShipper = async (order, shipperId) => {
    setBusyId(order.id);
    setError('');
    try {
      const { order: updated } = await api.adminAssignShipper(order.id, shipperId ? Number(shipperId) : null);
      setOrders((current) => current.map((o) => (o.id === order.id ? { ...o, ...updated } : o)));
      notify(updated.shipper_name ? `Đã giao đơn ${order.code} cho ${updated.shipper_name}.` : `Đã bỏ người giao đơn ${order.code}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  useEffect(() => {
    reload({ refreshProducts: false });
    return () => { requestId.current++; };
  }, [reload, reloadTick]);

  // Tự tìm định vị NGẦM cho các đơn chưa có (sau khi danh sách đã hiện), cập nhật khoảng cách trên thẻ đơn.
  const locating = useRef(false);
  const locateTried = useRef(new Set());   // đơn đã nhờ máy chủ tìm trong lần mở trang này
  useEffect(() => {
    if (!canOrders || locating.current) return;
    const need = orders.filter((o) => o.fulfillment !== 'pickup' && ['pending', 'confirmed', 'shipping'].includes(o.status)
      && o.distance_km == null && !o.geo_checked_at && !locateTried.current.has(o.id));
    if (!need.length) return;
    need.forEach((o) => locateTried.current.add(o.id));
    locating.current = true;
    api.adminLocateOrders().then(({ orders: found }) => {
      if (!found.length) return;
      const byId = new Map(found.map((o) => [o.id, o]));
      setOrders((cur) => cur.map((o) => (byId.has(o.id) ? { ...o, ...byId.get(o.id), geo_checked_at: 'now' } : o)));
    }).catch(() => {}).finally(() => { locating.current = false; });
  }, [orders, canOrders]);

  /*
   * Bấm thông báo đơn mới → /quan-tri?orderId=123[&action=confirm|call]: mở tab Đơn hàng ở mục
   * "Tất cả" (đơn mới nhất nằm đầu), cuộn tới đơn đó và đặt sẵn con trỏ vào nút Xác nhận / số gọi.
   */
  useEffect(() => {
    const id = Number(searchParams.get('orderId'));
    if (!Number.isSafeInteger(id) || id < 1) return;
    // Chờ đúng lượt tải mới (chứa đơn vừa đặt) xong mới cuộn và đặt con trỏ: cleanup của lượt
    // tải trước tăng requestId thêm 1, rồi lượt tải mới tăng thêm 1 nữa.
    focusOrder.current = { id, action: searchParams.get('action'), request: requestId.current + 2 };
    setSearchParams({}, { replace: true });
    setTab('orders');
    setFocusCards(true);
    setDateFrom('');
    setDateTo('');
    setFilter('all');
    setOffset(0);
    setReloadTick((tick) => tick + 1);
  }, [searchParams]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const target = focusOrder.current;
    if (!target || loading || tab !== 'orders' || loadedRequest.current < target.request) return;
    focusOrder.current = null;
    const card = document.getElementById(`admin-order-${target.id}`);
    if (!card) { notify('Không thấy đơn này ở trang đầu — có thể đã có nhiều đơn mới hơn.'); return; }
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const focusTarget = target.action === 'call' ? card.querySelector('.phone-link') : card.querySelector('footer .btn-primary');
    focusTarget?.focus({ preventScroll: true });
    setHighlightId(target.id);
  }, [orders, loading, tab]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!highlightId) return undefined;
    const timer = window.setTimeout(() => setHighlightId(null), 8000);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  const visibleOrders = orders;

  const pendingCount = counts.pending || 0;

  const notify = (message) => {
    setMsg(message);
    window.setTimeout(() => setMsg(''), 2400);
  };

  const confirmTransfer = async (order) => {
    if (!window.confirm(`Đã kiểm tra tài khoản và nhận đủ ${formatVND(order.total)} cho đơn ${order.code}?`)) return;
    setBusyId(order.id);
    try {
      const result = await api.adminConfirmTransfer(order.id);
      setOrders((list) => list.map((o) => (o.id === order.id ? { ...o, ...result.order } : o)));
      if (order.transfer_reported_at) setTransferPending((n) => Math.max(0, n - 1));
      notify(`Đã xác nhận nhận tiền chuyển khoản đơn ${order.code}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const changeStatus = async (id, status) => {
    setBusyId(id);
    setError('');
    try {
      await api.adminSetOrderStatus(id, status);
      setOrders((current) => current.map((order) => order.id === id ? { ...order, status } : order));
      notify(`Đã chuyển đơn #${id} sang “${STATUS_LABEL[status]}”.`);
      // Huỷ đơn làm thay đổi tồn kho và doanh thu — lấy lại số liệu mới.
      await reload();
    } catch (err) {
      setError(err.message);
      await reload();   // đơn có thể vừa đổi ở nơi khác
    } finally {
      setBusyId(null);
    }
  };

  const cancelOrder = (order) => {
    if (window.confirm(`Bạn chắc chắn muốn huỷ đơn ${order.code || `#${order.id}`}?`)) changeStatus(order.id, 'cancelled');
  };

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const resetProductForm = () => {
    setForm(EMPTY);
    setFormErrors({});
    setEditingId(null);
    setShowForm(false);
  };

  // 30/11/2026: ô tồn ở trang Sản phẩm chỉ để xem (Cửa hàng Nguyễn Cao + Kho Bồ Sơn), sửa tồn ở trang Kho hàng.
  const editingProduct = editingId ? products.find((p) => p.id === editingId) : null;

  /** Kiểm tra ngay tại trình duyệt; máy chủ vẫn kiểm tra lại lần nữa. */
  const validateProduct = () => {
    const errors = {};
    const price = Number(form.price);

    if (form.name.trim().length < 2) errors.name = 'Nhập tên loại gạo.';
    if (!Number.isFinite(price) || !Number.isInteger(price) || price <= 0) {
      errors.price = 'Giá bán phải là số nguyên dương, đơn vị đồng (ví dụ 32000).';
    }
    const original = form.original_price === '' ? 0 : Number(form.original_price);
    if (!Number.isInteger(original) || original < 0) {
      errors.original_price = 'Giá gốc phải là số nguyên, đơn vị đồng.';
    } else if (original > 0 && original <= Number(form.price)) {
      errors.original_price = 'Giá gốc phải cao hơn giá bán. Để trống nếu không giảm giá.';
    }
    if (form.points_custom) {
      const points = Number(form.points_per_unit);
      if (form.points_per_unit === '' || !Number.isInteger(points) || points < 0 || points > 10000) {
        errors.points_per_unit = 'Nhập số điểm nguyên từ 0 đến 10.000 (0 = không cộng điểm).';
      }
    }
    // Cho phép cả ảnh có sẵn trong ứng dụng ("/products/....jpg") lẫn ảnh trên mạng.
    const image = form.image_url.trim();
    const isInternal = image.startsWith('/') && !image.startsWith('//');
    if (image && !isInternal && !/^https?:\/\//i.test(image)) {
      errors.image_url = 'Đường dẫn ảnh phải bắt đầu bằng http://, https:// hoặc / (ảnh có sẵn trong ứng dụng).';
    }
    return errors;
  };

  const submitProduct = async (e) => {
    e.preventDefault();
    setError('');

    const errors = validateProduct();
    if (Object.keys(errors).length) {
      setFormErrors(errors);
      return;
    }
    setFormErrors({});
    setBusyId(editingId || 'new-product');
    try {
      const { points_custom: pointsCustom, stock: _stock, ...fields } = form;   // tồn không gửi lên: sửa ở trang Kho hàng
      const payload = {
        ...fields,
        points_per_unit: pointsCustom ? Number(form.points_per_unit) : null,
        is_reward: !!form.is_reward,
        price: Number(form.price),
        cost_price: form.cost_price === '' ? 0 : Number(form.cost_price),
        original_price: form.original_price === '' ? 0 : Number(form.original_price),
      };
      if (editingId) {
        await api.adminUpdateProduct(editingId, payload);
        notify('Đã lưu thay đổi sản phẩm.');
      } else {
        await api.adminCreateProduct(payload);
        notify('Đã thêm loại gạo mới.');
      }
      resetProductForm();
      await reload();
    } catch (err) {
      setError(err.message);
      setFormErrors(err.errors || {});
    } finally {
      setBusyId(null);
    }
  };

  const editProduct = (product) => {
    setEditingId(product.id);
    setFormErrors({});
    setForm({
      name: product.name, origin: product.origin || '', price: product.price,
      cost_price: product.cost_price || '', unit: product.unit,
      original_price: product.original_price || '', category: product.category || 'gao',
      weight_kg: product.weight_kg || '',
      stock: webStock(product), description: product.description || '', image_url: product.image_url || '',
      points_custom: product.points_per_unit != null,
      points_per_unit: product.points_per_unit ?? '',
      is_reward: !!product.is_reward,
      group_ids: product.group_ids || [],
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const hideProduct = async (product) => {
    if (!window.confirm(`Ẩn “${product.name}” khỏi cửa hàng? Các đơn cũ vẫn được giữ nguyên.`)) return;
    setBusyId(product.id);
    try {
      await api.adminDeleteProduct(product.id);
      notify('Đã ẩn sản phẩm khỏi cửa hàng.');
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const destroyProduct = async (product) => {
    const warning = [
      `XOÁ HẲN “${product.name}” khỏi hệ thống?`,
      '',
      'Loại gạo này sẽ biến mất, không khôi phục lại được.',
      'Đơn hàng và hoá đơn cũ vẫn giữ nguyên tên và giá lúc bán.',
      '',
      'Chỉ muốn tạm ngừng bán thì bấm “Ẩn” thay vì xoá.',
    ].join('\n');
    if (!window.confirm(warning)) return;
    setBusyId(product.id);
    try {
      const r = await api.adminDestroyProduct(product.id);
      notify(r.message || 'Đã xoá hẳn loại gạo.');
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const restoreProduct = async (product) => {
    setBusyId(product.id);
    try {
      await api.adminUpdateProduct(product.id, { is_active: 1 });
      notify('Sản phẩm đã được bán trở lại.');
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  /** Một dòng sản phẩm trong tab Sản phẩm (dùng cho cả xem theo nhóm và danh sách tất cả). */
  const renderProduct = (product) => (
    <article className={`admin-product ${product.is_active ? '' : 'inactive'}`}>
      <div className="admin-product-icon">
        <ProductImage src={product.image_url} sizes="64px" />
      </div>
      <div className="admin-product-info">
        <h2>{product.name}</h2>
        <p>
          {product.origin || 'Chưa có xuất xứ'} ·{' '}
          {product.price > 0
            ? `${formatVND(product.price)}/${product.unit}`
            : <span className="price-pending">Chưa có giá</span>}
          {product.cost_price > 0 && product.price > 0 && (
            <span className="margin-tag"> · lãi {formatVND(product.price - product.cost_price)}</span>
          )}
        </p>
        {(salePercent(product) > 0 || product.category === 'do-kho' || product.points_per_unit != null || !!product.is_reward || product.group_ids?.length > 0 || product.upsell_rank != null) && (
          <p className="product-tags">
            {product.upsell_rank != null && <span className="admin-hot-tag">HOT · mua kèm ở giỏ hàng</span>}
            {groups.filter((g) => product.group_ids?.includes(g.id)).map((g) => (
              <span key={g.id} className="admin-group-tag">{g.name}</span>
            ))}
            {product.points_per_unit != null && (
              <span className="admin-points-tag">
                {product.points_per_unit > 0 ? `★ ${product.points_per_unit} điểm/${product.unit}` : 'Không cộng điểm'}
              </span>
            )}
            {!!product.is_reward && <span className="admin-reward-tag">Quà đổi điểm</span>}
            {salePercent(product) > 0 && (
              <span className="admin-sale-tag">Giảm {salePercent(product)}% · giá gốc {formatVND(product.original_price)}</span>
            )}
            {product.category === 'do-kho' && <span className="admin-category-tag">Thực phẩm khô</span>}
          </p>
        )}
      </div>
      <div className="inventory">
        <span>Còn (cửa hàng + kho)</span>
        <strong className={product.is_active && webStock(product) <= 10 ? 'low-stock' : ''}>
          {stockParts(product).total}
          {product.is_active && webStock(product) <= 0 && ' · đã hết'}
        </strong>
        <small>Nguyễn Cao {stockParts(product).nc} · Bồ Sơn {stockParts(product).bs}</small>
      </div>
      <span className={`visibility ${product.is_active ? 'shown' : ''}`}>{product.is_active ? 'Đang bán' : 'Đang ẩn'}</span>
      <div className="product-actions">
        {INVENTORY_PERMS.some((p) => can(p)) && <Link to="/quan-tri/kho" className="btn btn-secondary">📦 Kho hàng</Link>}
        <button className="btn btn-secondary" onClick={() => editProduct(product)}>Sửa</button>
        {product.is_active
          ? <button className="btn btn-danger-ghost" disabled={busyId === product.id} onClick={() => hideProduct(product)}>Ẩn</button>
          : <button className="btn btn-primary" disabled={busyId === product.id} onClick={() => restoreProduct(product)}>Bán lại</button>}
        <button className="btn btn-danger" disabled={busyId === product.id}
                onClick={() => destroyProduct(product)}>Xoá hẳn</button>
      </div>
    </article>
  );

  if (!firstTab) {
    if (can('delivery')) return <Navigate to="/quan-tri/giao-hang" replace />;
    if (can('debt.view')) return <Navigate to="/quan-tri/cong-no" replace />;
    if (can('retail.sell')) return <Navigate to="/quan-tri/ban-hang" replace />;
  }

  return (
    <div className="admin-app">
      <header className="admin-topbar">
        <div className="admin-brand"><img src="/logo-mark.png" alt="" width="38" height="38" /><div><strong>Gạo Kinh Bắc</strong><small>Khu vực quản trị</small></div></div>
        <div className="admin-account">
          {canManageOrders ? <OrderAlerts
            onNewOrder={() => reload({ refreshProducts: false })}
            onView={() => { setTab('orders'); setFilter('pending'); setOffset(0); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          /> : (can('debt.final') || can('debt.accounting') || canOrders) && <PushSettings />}
          <span>Xin chào, <strong>{user?.full_name}</strong>{user?.staff_title ? ` · ${user.staff_title}` : ''}</span>
          <Link to="/" className="btn btn-secondary">Xem cửa hàng</Link>
          <button className="btn btn-ghost" onClick={() => { logout(); navigate('/'); }}>Đăng xuất</button>
        </div>
      </header>

      <div className="admin-layout">
        <aside className="admin-sidebar" ref={tabsRef}>
          <p className="admin-nav-label">Công việc</p>
          {allowed('orders') && <button className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}>
            <span aria-hidden="true">▤</span><span>Đơn hàng<small>Xác nhận và giao hàng</small></span>
            {pendingCount > 0 && <b>{pendingCount}</b>}
          </button>}
          {allowed('products') && <button className={tab === 'products' ? 'active' : ''} onClick={() => setTab('products')}>
            <span aria-hidden="true">◇</span><span>Sản phẩm<small>Giá bán và tồn kho</small></span>
          </button>}
          {allowed('customers') && <button className={tab === 'customers' ? 'active' : ''} onClick={() => setTab('customers')}>
            <span aria-hidden="true">☺</span><span>Khách hàng<small>Tài khoản đăng nhập</small></span>
          </button>}
          {allowed('revenue') && <button className={tab === 'revenue' ? 'active' : ''} onClick={() => setTab('revenue')}>
            <span aria-hidden="true">◱</span><span>Doanh thu<small>Lọc theo ngày, tháng</small></span>
          </button>}
          {allowed('wholesale') && <button className={tab === 'wholesale' ? 'active' : ''} onClick={() => setTab('wholesale')}>
            <span aria-hidden="true">🏢</span><span>Khách buôn<small>Mã khách và bảng giá riêng</small></span>
          </button>}
          {allowed('activity') && <button className={tab === 'activity' ? 'active' : ''} onClick={() => setTab('activity')}>
            <span aria-hidden="true">⌁</span><span>Nhật ký<small>Thay đổi và đăng nhập</small></span>
          </button>}
          {allowed('codes') && <button className={tab === 'codes' ? 'active' : ''} onClick={() => setTab('codes')}>
            <span aria-hidden="true">%</span><span>Mã giảm giá<small>Khuyến mãi theo mã</small></span>
          </button>}
          {allowed('about') && <button className={tab === 'about' ? 'active' : ''} onClick={() => setTab('about')}>
            <span aria-hidden="true">✦</span><span>Về chúng tôi<small>Giấy chứng nhận, đánh giá (khách xem)</small></span>
          </button>}
          {allowed('news') && <button className={tab === 'news' ? 'active' : ''} onClick={() => setTab('news')}>
            <span aria-hidden="true">✎</span><span>Bảng tin<small>Giá gạo, bài viết SEO</small></span>
          </button>}
          {allowed('staff') && <button className={tab === 'staff' ? 'active' : ''} onClick={() => setTab('staff')}>
            <span aria-hidden="true">☷</span><span>Nhân viên<small>Tài khoản và quyền</small></span>
          </button>}
          {allowed('update') && <button className={tab === 'update' ? 'active' : ''} onClick={() => setTab('update')}>
            <span aria-hidden="true">⟳</span><span>CẬP NHẬT<small>Banner, liên hệ, hoá đơn, thông báo</small></span>
          </button>}
          {['inventory.view', 'inventory.receive', 'inventory.transfer', 'inventory.count'].some((p) => can(p)) && <Link to="/quan-tri/kho" className="admin-sidebar-link">
            <span aria-hidden="true">📦</span>
            <span>Kho hàng<small>Tồn Nguyễn Cao, Bồ Sơn, nhập và điều chuyển</small></span>
          </Link>}
          {PRICE_VIEW_PERMISSIONS.some((p) => can(p)) && <Link to="/quan-tri/bang-gia" className="admin-sidebar-link">
            <span aria-hidden="true">💰</span>
            <span>Bảng giá<small>Giá lẻ, giá buôn theo bậc, nhật ký, in</small></span>
          </Link>}
          {can('documents.manage') && <Link to="/quan-tri/giay-to" className="admin-sidebar-link">
            <span aria-hidden="true">🗂</span>
            <span>Giấy tờ<small>Phiếu xuất kho, hợp đồng, in</small></span>
          </Link>}
          {can('retail.sell') && <Link to="/quan-tri/ban-hang" className="admin-sidebar-link">
            <span aria-hidden="true">◧</span>
            <span>Bán hàng tại quầy<small>Hoá đơn và tích điểm</small></span>
          </Link>}
          {!isAdmin && can('delivery') && <Link to="/quan-tri/giao-hang" className="admin-sidebar-link">
            <span aria-hidden="true">🛵</span>
            <span>Giao hàng<small>Đơn được giao cho tôi</small></span>
          </Link>}
          <Link to="/quan-tri/cham-cong" className="admin-sidebar-link">
            <span aria-hidden="true">⏱</span>
            <span>Chấm công<small>{can('attendance.manage') ? 'Tích công, bảng công tháng' : 'Xem công của tôi'}</small></span>
          </Link>
          {canManageOrders && <div className="admin-help"><strong>Cần làm gì trước?</strong><p>Ưu tiên các đơn “Chờ xác nhận”, gọi khách rồi bấm “Xác nhận đơn”.</p></div>}
        </aside>

        <main className="admin-content">
          {loading ? <ListSkeleton rows={5} label="Đang mở trang quản trị…" /> : (
            <PageLoadBoundary key={tab}>
            <Suspense fallback={<div className="loading-state" role="status"><span></span>Đang mở chức năng…</div>}>
            <>
              {!['revenue', 'customers', 'activity', 'about', 'news', 'codes', 'staff', 'wholesale', 'update'].includes(tab) && (
              <div className="admin-page-heading">
                <div>
                  <p className="eyebrow dark"><span></span>{tab === 'orders' ? 'Công việc hôm nay' : 'Quản lý gian hàng'}</p>
                  <h1>{tab === 'orders' ? 'Đơn hàng' : 'Sản phẩm'}</h1>
                  <p>{tab === 'orders' ? 'Xem đơn mới và cập nhật từng bước giao hàng.' : 'Thêm loại gạo, sửa giá và thông tin. Số lượng còn lại chỉ xem ở đây — nhập, điều chuyển, kiểm kê ở trang Kho hàng.'}</p>
                </div>
                {tab === 'products' && (
                  <button className="btn btn-primary btn-large" onClick={() => { setEditingId(null); setForm(EMPTY); setShowForm(true); }}>
                    + Thêm loại gạo
                  </button>
                )}
              </div>
              )}

              {tab === 'wholesale' && (
              <div className="admin-page-heading">
                <div>
                  <p className="eyebrow dark"><span></span>Công ty, nhà hàng, bếp ăn</p>
                  <h1>Khách buôn</h1>
                  <p>Mỗi khách buôn có mã cố định và bảng giá riêng. Giá riêng chỉ dùng khi nhân viên tạo đơn; khách tự đặt trên web vẫn trả giá web.</p>
                </div>
              </div>
              )}
              {tab === 'staff' && (
              <div className="admin-page-heading">
                <div>
                  <p className="eyebrow dark"><span></span>Chỉ chủ cửa hàng</p>
                  <h1>Nhân viên</h1>
                  <p>Tạo tài khoản cho kế toán, nhân viên giao hàng, bán hàng và cấp đúng quyền cần dùng.</p>
                </div>
              </div>
              )}
              {tab === 'codes' && (
              <div className="admin-page-heading">
                <div>
                  <p className="eyebrow dark"><span></span>Khuyến mãi</p>
                  <h1>Mã giảm giá</h1>
                  <p>Tạo mã cho khách nhập khi đặt hàng, đặt hạn dùng và theo dõi số lượt đã dùng.</p>
                </div>
              </div>
              )}
              {tab === 'update' && (
              <div className="admin-page-heading">
                <div>
                  <p className="eyebrow dark"><span></span>Thông tin cửa hàng</p>
                  <h1>Cập nhật</h1>
                  <p>Banner và liên hệ trên trang khách, thông tin in trên hoá đơn (mã QR, địa chỉ, số tài khoản), thông báo nghỉ lễ và cập nhật trang web.</p>
                </div>
              </div>
              )}
              {tab === 'news' && (
              <div className="admin-page-heading">
                <div>
                  <p className="eyebrow dark"><span></span>Về chúng tôi</p>
                  <h1>Bảng tin</h1>
                  <p>Bài cập nhật giá gạo, kiến thức chọn gạo, tin cửa hàng — mỗi bài có trang riêng chuẩn SEO để khách tìm thấy trên Google.</p>
                </div>
              </div>
              )}
              {tab === 'about' && (
              <div className="admin-page-heading">
                <div>
                  <p className="eyebrow dark"><span></span>Trang giới thiệu</p>
                  <h1>Về chúng tôi</h1>
                  <p>Giấy tờ an toàn thực phẩm, công bố sản phẩm và đánh giá giao hàng của khách.</p>
                </div>
              </div>
              )}
              {!['revenue', 'customers', 'activity', 'about', 'news', 'codes', 'staff', 'wholesale', 'update'].includes(tab) && stats && (
                <section className="stats" aria-label="Thống kê cửa hàng">
                  <div className="stat urgent"><span>Đơn cần xác nhận</span><strong>{pendingCount}</strong><small>Nên xử lý trước</small></div>
                  <div className="stat"><span>Tổng đơn hàng</span><strong>{stats.orders}</strong><small>Tất cả thời gian</small></div>
                  <div className="stat"><span>Sản phẩm đang bán</span><strong>{stats.products}</strong><small>{stats.lowStock > 0 ? `${stats.lowStock} loại sắp hết hàng` : 'Loại gạo'}</small></div>
                  {stats.revenue != null && <div className="stat"><span>Doanh thu hoàn thành</span><strong>{formatVND(stats.revenue)}</strong><small>Chỉ tính đơn đã giao xong</small></div>}
                </section>
              )}

              {canProducts && !['revenue', 'customers', 'activity', 'about', 'news', 'codes', 'staff', 'wholesale', 'update'].includes(tab) && stats?.missingPrice > 0 && (
                <div className="alert warning" role="status">
                  <strong>{stats.missingPrice} loại gạo chưa có giá bán.</strong>{' '}
                  Khách nhìn thấy sản phẩm nhưng chưa đặt mua được.{' '}
                  <button type="button" className="link-button" onClick={() => setTab('products')}>
                    Nhập giá ngay
                  </button>
                </div>
              )}

              {error && (
                <div className="alert error" role="alert">
                  {error}{' '}
                  <button type="button" className="link-button" onClick={reload}>Tải lại</button>
                </div>
              )}
              {msg && <div className="toast success" role="status"><span>✓</span>{msg}</div>}

              {tab === 'activity' ? <ActivityLog />
                : tab === 'about' ? <AboutManager />
                : tab === 'news' ? <NewsManager />
                : tab === 'update' ? <BusinessUpdate notify={notify} />
                : tab === 'codes' ? <DiscountCodeManager />
                : tab === 'staff' ? <StaffManager />
                : tab === 'wholesale' ? <WholesaleManager />
                : tab === 'revenue' ? <RevenueReport />
                : tab === 'customers' ? <><CustomerProfiles /><CustomerManager /></>
                : tab === 'orders' ? (
                <section>
                  <div className="orders-toolbar">
                    <div className="orders-dates">
                      <label>Từ ngày<input className="input" type="date" value={dateFrom} max={dateTo || undefined}
                                           onChange={(e) => { setDateFrom(e.target.value); if (!dateTo || e.target.value > dateTo) setDateTo(e.target.value); setOffset(0); }} /></label>
                      <label>Đến ngày<input className="input" type="date" value={dateTo} min={dateFrom || undefined}
                                            onChange={(e) => { setDateTo(e.target.value); if (!dateFrom) setDateFrom(e.target.value); setOffset(0); }} /></label>
                      <button type="button" className={`btn btn-secondary${dateFrom === today && dateTo === today ? ' active' : ''}`} onClick={() => pickDay(today)}>Hôm nay</button>
                      <button type="button" className={`btn btn-secondary${dateFrom === yesterday && dateTo === yesterday ? ' active' : ''}`} onClick={() => pickDay(yesterday)}>Hôm qua</button>
                      {dateFrom && <button type="button" className="link-button" onClick={() => { setDateFrom(''); setDateTo(''); setOffset(0); }}>Mọi ngày</button>}
                      {dateFrom && <small className="orders-date-rule">Hoàn thành tính theo ngày giao xong, Đã huỷ theo ngày huỷ, còn lại theo ngày đặt.</small>}
                    </div>
                    <div className="orders-actions">
                      {filter === 'confirmed' && !transferOnly && orders.some((o) => o.status === 'confirmed') && (
                        <button type="button" className="btn btn-secondary" onClick={() => setPrinting(orders.filter((o) => o.status === 'confirmed'))}>
                          🖨️ In {orders.filter((o) => o.status === 'confirmed').length} đơn đã xác nhận
                        </button>
                      )}
                      {can('orders.export') && (
                        <OrdersExportButton filters={exportFilters}
                                            title={`Xuất Excel các đơn đang xem: ${FILTERS.find(([v]) => v === filter)?.[1].toLowerCase()}`}>
                          📥 Xuất Excel
                        </OrdersExportButton>
                      )}
                      {can('revenue.view') && (
                        <Link to="/quan-tri/dong-ngay" className="btn btn-secondary">🧾 Đóng ngày</Link>
                      )}
                      {can('orders.create') && (
                        <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>+ Tạo đơn</button>
                      )}
                    </div>
                  </div>
                  {printing && <OrderPrint orders={printing} onDone={() => setPrinting(null)} />}
                  {pickupFor && <PickupForm order={pickupFor} warnings={pickupFor.stock_warnings || []} onClose={() => setPickupFor(null)}
                                            onDone={(message) => { setPickupFor(null); notify(message); reload({ refreshProducts: false }); }} />}
                  {showCreate && (
                    <ManualOrderForm shippers={shippers} onClose={() => setShowCreate(false)}
                                     onCreated={(order) => { setShowCreate(false); notify(`Đã tạo đơn ${order.code}.`); reload({ refreshProducts: false }); }} />
                  )}
                  {orders.some((o) => o.stock_warnings?.length) && (
                    <div className="alert warning stock-warn-banner" role="status">
                      ⚠️ Có <strong>{orders.filter((o) => o.stock_warnings?.length).length} đơn</strong> đang chờ hàng vì Kho Bồ Sơn đã hết (chưa trừ kho, chưa giao được).
                      Bấm <b>Tạo lệnh chuyển Cửa hàng → Kho Bồ Sơn</b> ngay trên thẻ đơn; Bồ Sơn nhận hàng xong máy tự trừ cho đơn. <Link to="/quan-tri/kho">Mở trang Kho</Link>
                    </div>
                  )}
                  {(transferPending > 0 || transferOnly) && (
                    <div className={`alert transfer-alert${transferOnly ? ' active' : ''}`} role="status">
                      💳 {transferOnly
                        ? <>Đang xem <strong>{transferPending} đơn khách báo đã chuyển khoản</strong>, chờ xác nhận.</>
                        : <>Có <strong>{transferPending} đơn khách báo đã chuyển khoản</strong>, kiểm tra tài khoản rồi xác nhận.</>}
                      <button type="button" className="btn btn-primary" onClick={() => { setTransferOnly((v) => !v); setOffset(0); }}>
                        {transferOnly ? 'Xem tất cả đơn' : 'Xem ngay'}
                      </button>
                    </div>
                  )}
                  {canManageOrders && !transferOnly && (
                    <DispatchPanel shippers={shippers} onChanged={(message) => { notify(message); reload({ refreshProducts: false }); }}
                                   onOrderChange={(id, patch) => setOrders((cur) => cur.map((o) => (o.id === id ? { ...o, ...patch } : o)))} />
                  )}
                  <div className="filter-bar" aria-label="Lọc đơn theo trạng thái" ref={filterRef}>
                    {FILTERS.map(([value, label]) => {
                      const count = counts[value] || 0;
                      return <button key={value} className={filter === value && !transferOnly ? 'active' : ''} onClick={() => { setTransferOnly(false); pickFilter(value); }}>{label} <span>{count}</span></button>;
                    })}
                    {can('debt.view') && (
                      <Link to="/quan-tri/cong-no" className={`debt-link${debtSummary?.overdue_count ? ' overdue' : ''}`}>
                        📒 Theo dõi công nợ{debtSummary?.overdue_count ? <span>{debtSummary.overdue_count} quá hạn</span> : null}
                      </Link>
                    )}
                  </div>
                  {(can('debt.final') && debtSummary?.pending_settle > 0) || (can('debt.accounting') && debtSummary?.pending_accounting > 0) ? (
                    <div className="alert debt-todo" role="status">
                      🔔 Có <strong>{(can('debt.final') ? debtSummary.pending_settle : 0) + (can('debt.accounting') ? debtSummary.pending_accounting : 0)} đơn nợ chờ bạn duyệt</strong>.{' '}
                      <Link to="/quan-tri/cong-no" className="btn btn-primary">Duyệt ngay</Link>
                    </div>
                  ) : null}
                  {debtSummary?.overdue_count > 0 && (
                    <div className="alert warning" role="status">
                      ⚠️ Có <strong>{debtSummary.overdue_count} khoản công nợ quá hạn</strong> ({formatVND(debtSummary.overdue)}) cần đòi tiền.{' '}
                      <Link to="/quan-tri/cong-no">Xem công nợ</Link>
                    </div>
                  )}

                  {visibleOrders.length === 0 ? (
                    <div className="admin-empty"><span>✓</span><h2>Không có đơn nào ở mục này</h2><p>{dateFrom ? 'Không có đơn trong ngày đã chọn.' : 'Bạn đã xử lý xong phần việc hiện tại.'}</p></div>
                  ) : view === 'table' ? (
                    <OrdersTable orders={visibleOrders} canReturn={canManageOrders}
                                 onReturned={(message) => { notify(message); reload({ refreshProducts: false }); }} />
                  ) : (
                    <div className="admin-orders">
                      {visibleOrders.map((order) => {
                        const next = NEXT_STEP[order.status];
                        return (
                          <article key={order.id} id={`admin-order-${order.id}`} className={`admin-order-card${highlightId === order.id ? ' highlight' : ''}`}>
                            <header>
                              <div><span className="order-number">Đơn {order.code || `#${order.id}`}</span><span className={`status ${order.status}`}>{STATUS_LABEL[order.status]}</span>{order.source === 'staff' ? <span className="guest-tag staff">Nhân viên tạo</span> : !!order.is_guest && <span className="guest-tag" title="Khách đặt không cần đăng nhập">Mua nhanh</span>}{order.fulfillment === 'pickup' && <span className="guest-tag pickup">Lấy tại cửa hàng</span>}{order.payment_status === 'debt' && <span className="guest-tag debt">Công nợ</span>}</div>
                              <time>{formatDateTime(order.created_at)}
                                {order.shipping_at && ['shipping', 'completed'].includes(order.status) && order.fulfillment !== 'pickup' && <small className="start-time">🛵 Bắt đầu giao {formatDateTime(order.shipping_at)}</small>}
                                {order.completed_at && order.status === 'completed' && (
                                  // Rê chuột vào giờ hoàn thành: ảnh gạo shipper chụp, giờ chụp, giờ bắt đầu / hoàn thành (25/11/2026).
                                  <ProofHover className="done-time" photo={order.delivery_photo} photoAt={order.delivery_photo_at} transferProof={order.transfer_proof}
                                              transferProofAt={order.transfer_proof_at} startedAt={order.fulfillment !== 'pickup' ? order.shipping_at : null}
                                              completedAt={order.completed_at} debt={order.payment_status === 'debt'}>
                                    ✓ Hoàn thành {formatDateTime(order.completed_at)}{order.delivery_photo ? ' 📷' : ''}
                                  </ProofHover>
                                )}</time>
                            </header>
                            <div className="admin-order-grid">
                              <section>
                                <p className="detail-label">Khách nhận hàng</p>
                                <h2>{order.receiver_name}</h2>
                                {order.wholesale_code && <p className="wholesale-tag">🏢 Khách buôn {order.wholesale_code} · {order.wholesale_company}</p>}
                                {order.warehouse === 'KH_BS' && <p className="warehouse-tag">📦 Xuất hàng từ Kho Bồ Sơn</p>}
                                <a href={`tel:${order.phone}`} className="phone-link">{order.phone}</a>
                                <p className="address-text">{order.address}</p>
                                {order.fulfillment !== 'pickup' && !['completed', 'cancelled'].includes(order.status) && (
                                  <OrderLocation order={order} canEdit={canManageOrders}
                                                 onSaved={(patch) => setOrders((cur) => cur.map((o) => (o.id === order.id ? { ...o, ...patch } : o)))} />
                                )}
                                {order.map_url && order.fulfillment !== 'pickup' && (
                                  <a className="map-link" href={order.map_url} target="_blank" rel="noopener noreferrer">
                                    📍 Mở định vị khách gửi trên Google Maps
                                  </a>
                                )}
                                {mapLink(order.delivery_lat, order.delivery_lng) && (
                                  <a className="map-link" href={mapLink(order.delivery_lat, order.delivery_lng)} target="_blank" rel="noopener noreferrer">
                                    📍 Mở vị trí khách ghim trên Google Maps
                                  </a>
                                )}
                                {order.delivery_slot && (
                                  <p className="slot-text"><strong>Khung giờ giao:</strong> {DELIVERY_SLOT_LABEL[order.delivery_slot]} · ngày {deliveryDateLabel(order.created_at, order.delivery_slot)}</p>
                                )}
                                {order.note && <p className="customer-note"><strong>Khách dặn:</strong> {order.note}</p>}
                              </section>
                              <section>
                                <p className="detail-label">Sản phẩm</p>
                                <ul className="admin-order-items">
                                  {order.items.map((item) => {
                                    // Kho xuất hết món này (25/11/2026): báo ngay ở dòng sản phẩm.
                                    const short = order.stock_warnings?.find((w) => w.product_name === item.product_name);
                                    return <li key={item.id} className={short ? 'item-short' : ''}><span>{item.product_name}{!!item.is_reward && <span className="gift-tag">Quà đổi điểm</span>}{item.promo && <span className="gift-tag promo">Quà khuyến mãi{item.product_id ? '' : ' · giao tay'}</span>}<small>{item.quantity} {item.unit}</small>
                                      {short && <small className="item-short-note">⚠️ {short.pending
  ? <>Kho Bồ Sơn hết — <b>chưa trừ kho {short.short_kg != null ? `${fmtKg(short.short_kg)} kg` : `${fmtKg(short.short)} ${short.unit}`}</b></>
  : <>{WH_NAME[short.warehouse]} {short.taken ? 'thiếu' : 'hết — thiếu'} {short.short_kg != null ? `${fmtKg(short.short_kg)} kg` : `${fmtKg(short.short)} ${short.unit}`}{short.taken ? ` — đã trừ ở ${WH_NAME[short.other_warehouse]}` : ''}</>}
  {' '}· cửa hàng còn {short.other_kg != null ? `${fmtKg(short.other_kg)} kg` : fmtKg(short.other_stock)}</small>}</span><strong>{formatVND(item.price * item.quantity)}</strong></li>;
                                  })}
                                </ul>
                                {order.stock_warnings?.length > 0 && <StockWarning order={order} canAct={canManageOrders} canTransfer={can('inventory.transfer')} onOpen={() => setPickupFor(order)}
                                                                                   onDone={(message) => { notify(message); reload({ refreshProducts: false }); }} />}
                                <OrderPickups pickups={order.pickups} />
                                {(order.discount > 0 || order.shipping_fee > 0) && (
                                  <>
                                    <div className="admin-order-line"><span>Tiền hàng</span><span>{formatVND(order.subtotal || order.total + order.discount)}</span></div>
                                    {order.shipping_fee > 0 && <div className="admin-order-line"><span>Phí giao hàng</span><span>{formatVND(order.shipping_fee)}</span></div>}
                                    {order.discount - (order.voucher_discount || 0) > 0 && (
                                      <div className="admin-order-line discount">
                                        <span>Giảm giá <small>{order.discount_code ? `mã ${order.discount_code}` : 'đơn đầu tiên của khách'}</small></span>
                                        <span>− {formatVND(order.discount - (order.voucher_discount || 0))}</span>
                                      </div>
                                    )}
                                    {order.voucher_discount > 0 && (
                                      <div className="admin-order-line discount">
                                        <span>Voucher đổi điểm</span>
                                        <span>− {formatVND(order.voucher_discount)}</span>
                                      </div>
                                    )}
                                  </>
                                )}
                                {order.points_used > 0 && (
                                  <small className="payment-label points">
                                    Đã trừ {order.points_used.toLocaleString('vi-VN')} điểm đổi quà/voucher{order.status === 'cancelled' ? ' · đã hoàn lại khi huỷ' : ''}
                                  </small>
                                )}
                                <div className="admin-order-total"><span>Khách trả</span><strong>{formatVND(order.total)}</strong></div>
                                <small className="payment-label"><span className={`pay-tag ${order.payment_status === 'debt' ? 'debt' : order.payment_method === 'bank' ? 'bank' : 'cod'}`}>{order.payment_status === 'debt' ? '📒 Công nợ' : order.payment_method === 'bank' ? '🏦 Khách chọn chuyển khoản' : '💵 Tiền mặt khi nhận hàng'}</span></small>
                                {order.payment_method === 'bank' && order.status !== 'cancelled' && (order.transfer_confirmed_at ? (
                                  <small className="transfer-tag ok">✓ Đã nhận tiền chuyển khoản · {formatDateTime(order.transfer_confirmed_at)}{order.transfer_confirmed_name ? ` · ${order.transfer_confirmed_name}` : ''}</small>
                                ) : (
                                  <div className={`transfer-tag${order.transfer_reported_at ? ' reported' : ''}`}>
                                    <span>
                                      {order.transfer_reported_at
                                        ? <>💳 Khách báo đã chuyển khoản · {formatDateTime(order.transfer_reported_at)}</>
                                        : 'Chưa có ảnh chuyển khoản'}
                                      {order.transfer_proof && <> · <a href={order.transfer_proof} target="_blank" rel="noopener noreferrer">Xem ảnh</a></>}
                                    </span>
                                    {canManageOrders && (
                                      <button type="button" className="btn btn-secondary" disabled={busyId === order.id} onClick={() => confirmTransfer(order)}>
                                        Xác nhận đã nhận tiền
                                      </button>
                                    )}
                                  </div>
                                ))}
                                {order.status === 'completed'
                                  ? <small className="payment-label points">Đã cộng {order.points_earned || 0} điểm cho {order.phone}</small>
                                  : order.status === 'cancelled'
                                    ? <small className="payment-label points muted">Đơn huỷ không được cộng điểm tích luỹ</small>
                                    : (
                                    <small className="payment-label points muted">Sẽ cộng {pointsForLines(order.items.filter((item) => !item.is_reward), order.total - (order.shipping_fee || 0))} điểm khi bấm Hoàn thành</small>
                                  )}
                              </section>
                            </div>
                            {order.returns?.length > 0 && (
                              <ul className="order-returns-list">
                                {order.returns.map((r) => (
                                  <li key={r.code}>
                                    <strong>↩️ {r.code}</strong> · {r.return_type === 'return' ? `Trả hàng, hoàn ${formatVND(r.refund_amount)} ${r.refund_method === 'cash' ? 'tiền mặt' : 'chuyển khoản'}` : 'Đổi hàng'}
                                    {' · '}{r.restock ? `nhập lại ${r.warehouse === 'KH_NC' ? 'Nguyễn Cao' : 'Bồ Sơn'}` : 'không nhập lại kho'} · {formatDateTime(r.created_at)}{r.actor_name ? ` · ${r.actor_name}` : ''}
                                    <small>Lý do: {r.reason}</small>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {returning === order.id && (
                              <OrderReturnForm order={order} onCancel={() => setReturning(null)}
                                               onDone={(message) => { setReturning(null); notify(message); reload({ refreshProducts: false }); }} />
                            )}
                            <footer>
                              <span>{next ? (canManageOrders ? 'Bước tiếp theo:' : `Trạng thái: ${STATUS_LABEL[order.status]}`) : `Đơn đã ${order.status === 'cancelled' ? 'huỷ' : 'kết thúc'}`}</span>
                              <div>
                                {canManageOrders && !['completed', 'cancelled'].includes(order.status) && (
                                  <label className="shipper-select">
                                    <span>Người giao</span>
                                    <select className="input" value={order.shipper_id || ''} disabled={busyId === order.id}
                                            onChange={(e) => assignShipper(order, e.target.value)}>
                                      <option value="">— Chưa giao cho ai —</option>
                                      {shippers.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                                    </select>
                                  </label>
                                )}
                                {['confirmed', 'shipping', 'completed'].includes(order.status) && (
                                  <button type="button" className="btn btn-secondary" onClick={() => setPrinting([order])}>🖨️ In đơn</button>
                                )}
                                {order.delivery_photo && (
                                  <a className="shipper-tag photo" href={order.delivery_photo} target="_blank" rel="noopener noreferrer">📷 Ảnh giao hàng</a>
                                )}
                                {canManageOrders && order.status === 'completed' && order.payment_status !== 'debt' && returning !== order.id
                                  && order.items.some((i) => i.quantity - (i.returned || 0) > 0) && (
                                  <button type="button" className="btn btn-secondary" onClick={() => setReturning(order.id)}>↩️ Trả / đổi hàng</button>
                                )}
                                {(!canManageOrders || ['completed', 'cancelled'].includes(order.status)) && order.shipper_name && (
                                  <span className="shipper-tag">🛵 {order.shipper_name}</span>
                                )}
                                {canManageOrders && next && (next[0] !== 'completed' || order.fulfillment === 'pickup') && (
                                  <button className="btn btn-primary" disabled={busyId === order.id} onClick={() => changeStatus(order.id, next[0])}>
                                    {busyId === order.id ? 'Đang lưu…' : next[0] === 'completed' ? 'Khách đã nhận hàng' : next[1]}
                                  </button>
                                )}
                                {next?.[0] === 'completed' && order.fulfillment !== 'pickup' && (
                                  <span className="await-shipper">⏳ Chờ nhân viên giao bấm hoàn thành (kèm ảnh)</span>
                                )}
                                {isAdmin && next?.[0] === 'completed' && order.fulfillment !== 'pickup' && (
                                  <button type="button" className="link-button" disabled={busyId === order.id}
                                          onClick={() => window.confirm(`Hoàn thành thay đơn ${order.code}? Nên để nhân viên giao bấm kèm ảnh.`) && changeStatus(order.id, 'completed')}>
                                    Hoàn thành thay
                                  </button>
                                )}
                                {canManageOrders && !['completed', 'cancelled'].includes(order.status) && <button className="btn btn-danger-ghost" disabled={busyId === order.id} onClick={() => cancelOrder(order)}>Huỷ đơn</button>}
                              </div>
                            </footer>
                          </article>
                        );
                      })}
                    </div>
                  )}
                  {view === 'cards' && orderTotal > 30 && <nav className="filter-bar" aria-label="Phân trang đơn hàng">
                    <button disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - 30))}>Trang trước</button>
                    <span>{offset + 1}–{Math.min(offset + 30, orderTotal)} / {orderTotal} đơn</span>
                    <button disabled={offset + 30 >= orderTotal || loading} onClick={() => setOffset(offset + 30)}>Trang sau</button>
                  </nav>}
                </section>
              ) : (
                <section>
                  <GroupManager groups={groups} products={products} notify={notify}
                                onChanged={() => reload({ refreshProducts: true })} onReordered={setGroups} />
                  <UpsellManager products={products} notify={notify} onSaved={setProducts} />
                  {showForm && (
                    <div className="product-form-wrap">
                      <form className="form-card flat product-form" onSubmit={submitProduct}>
                        <div className="form-header"><div><h2>{editingId ? 'Sửa thông tin gạo' : 'Thêm loại gạo mới'}</h2><p>Điền các thông tin khách hàng sẽ nhìn thấy.</p></div><button type="button" className="icon-close" onClick={resetProductForm} aria-label="Đóng">×</button></div>
                        <div className="row">
                          <label>Tên loại gạo <b>*</b>
                            <input className="input" name="name" value={form.name} onChange={onChange} required placeholder="Ví dụ: Gạo ST25" aria-invalid={!!formErrors.name} />
                            {formErrors.name && <small className="err">{formErrors.name}</small>}
                          </label>
                          <label>Xuất xứ<input className="input" name="origin" value={form.origin} onChange={onChange} placeholder="Ví dụ: Sóc Trăng" /></label>
                          <label>Nhóm hàng
                            <select className="input" name="category" value={form.category} onChange={onChange} aria-invalid={!!formErrors.category}>
                              {PRODUCT_CATEGORIES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                            </select>
                            {formErrors.category
                              ? <small className="err">{formErrors.category}</small>
                              : <small className="field-help">Chọn "Thực phẩm khô" để hiện trong bộ lọc đồ khô.</small>}
                          </label>
                        </div>
                        <div className="row">
                          <label>Giá bán (đồng) <b>*</b>
                            <input className="input" type="number" name="price" value={form.price} onChange={onChange} required min="1" step="1" inputMode="numeric" aria-invalid={!!formErrors.price} />
                            {formErrors.price && <small className="err">{formErrors.price}</small>}
                          </label>
                          <label>Giá gốc (đồng) <span className="optional">Khi giảm giá</span>
                            <input className="input" type="number" name="original_price" value={form.original_price} onChange={onChange} min="0" step="1" inputMode="numeric" placeholder="Để trống nếu không giảm" aria-invalid={!!formErrors.original_price} />
                            {formErrors.original_price
                              ? <small className="err">{formErrors.original_price}</small>
                              : salePercent({ price: form.price, original_price: form.original_price }) > 0
                                ? <small className="field-help sale-help">Khách thấy nhãn −{salePercent({ price: form.price, original_price: form.original_price })}% và giá gốc bị gạch.</small>
                                : <small className="field-help">Nhập cao hơn giá bán để hiện nhãn giảm giá. Khách vẫn trả đúng giá bán.</small>}
                          </label>
                          <label>Giá nhập (đồng) <span className="optional">Chỉ cửa hàng thấy</span>
                            <input className="input" type="number" name="cost_price" value={form.cost_price} onChange={onChange} min="0" step="1" inputMode="numeric" placeholder="Ví dụ: 120000" aria-invalid={!!formErrors.cost_price} />
                            {formErrors.cost_price
                              ? <small className="err">{formErrors.cost_price}</small>
                              : <small className="field-help">Dùng để tính lãi và giá trị hàng trong kho.</small>}
                          </label>
                          <label>Đơn vị<input className="input" name="unit" value={form.unit} onChange={onChange} placeholder="kg hoặc bao 10kg" /></label>
                          <label>Khối lượng (kg)
                            <input className="input" type="number" name="weight_kg" value={form.weight_kg} onChange={onChange} min="0" step="0.5" inputMode="decimal" placeholder="Tự suy từ đơn vị" aria-invalid={!!formErrors.weight_kg} />
                            {formErrors.weight_kg
                              ? <small className="err">{formErrors.weight_kg}</small>
                              : weightMismatch(form)
                                ? <small className="err" role="alert">{weightMismatch(form)}</small>
                                : <small className="field-help">Dùng để tính mốc 50kg giảm giá tại quầy và quà khuyến mãi theo kg.</small>}
                          </label>
                          {/* Số lượng còn lại: chỉ xem, liên kết số liệu từ Kho hàng (30/11/2026). */}
                          <div className="stock-readonly" aria-label="Số lượng còn lại (chỉ xem)">
                            <span className="stock-readonly-title">Số lượng còn lại <small>(chỉ xem)</small></span>
                            {editingProduct ? (
                              <>
                                <p><span>Cửa hàng Nguyễn Cao</span><b>{stockParts(editingProduct).nc}</b></p>
                                <p><span>Kho Bồ Sơn</span><b>{stockParts(editingProduct).bs}</b></p>
                                <p className="total"><span>Tổng</span><b>{stockParts(editingProduct).total}</b></p>
                              </>
                            ) : <p className="muted">Hàng mới: tồn 0.</p>}
                            <small className="field-help">Số lấy từ trang Kho hàng. Nhập hàng, điều chuyển, kiểm kê ở <Link to="/quan-tri/kho">Kho hàng</Link>.</small>
                          </div>
                        </div>
                        {groups.length > 0 && (
                          <fieldset className="points-settings group-settings">
                            <legend>Thuộc nhóm gạo (chọn được nhiều nhóm)</legend>
                            <div className="group-checks">
                              {groups.map((g) => (
                                <label key={g.id} className="checkbox-label">
                                  <input type="checkbox" checked={form.group_ids.includes(g.id)}
                                         onChange={(e) => setForm((current) => ({
                                           ...current,
                                           group_ids: e.target.checked
                                             ? [...current.group_ids, g.id]
                                             : current.group_ids.filter((x) => x !== g.id),
                                         }))} />
                                  {g.name}{g.is_active ? '' : <small className="muted"> (đang ẩn)</small>}
                                </label>
                              ))}
                            </div>
                          </fieldset>
                        )}
                        <fieldset className="points-settings">
                          <legend>Tích điểm cho loại này</legend>
                          <div className="points-toggle" role="group" aria-label="Cách cộng điểm">
                            <button type="button" className={form.points_custom ? '' : 'active'} aria-pressed={!form.points_custom}
                                    onClick={() => setForm((current) => ({ ...current, points_custom: false }))}>
                              Theo tiền <small>1.000₫ = 1 điểm</small>
                            </button>
                            <button type="button" className={form.points_custom ? 'active' : ''} aria-pressed={form.points_custom}
                                    onClick={() => setForm((current) => ({ ...current, points_custom: true }))}>
                              Điểm riêng <small>tự nhập số điểm mỗi {form.unit || 'đơn vị'}</small>
                            </button>
                          </div>
                          {form.points_custom && (
                            <label>Số điểm mỗi {form.unit || 'đơn vị'}
                              <input className="input" type="number" name="points_per_unit" value={form.points_per_unit} onChange={onChange}
                                     min="0" max="10000" step="1" inputMode="numeric" placeholder="Ví dụ: 150" aria-invalid={!!formErrors.points_per_unit} />
                              {formErrors.points_per_unit
                                ? <small className="err">{formErrors.points_per_unit}</small>
                                : <small className="field-help">
                                    Khách mua 1 {form.unit || 'đơn vị'} được cộng đúng số điểm này, không phụ thuộc giảm giá. Đặt 0 nếu loại này không cộng điểm.
                                  </small>}
                            </label>
                          )}
                          <label className="checkbox-label">
                            <input type="checkbox" checked={!!form.is_reward}
                                   onChange={(e) => setForm((current) => ({ ...current, is_reward: e.target.checked }))} />
                            Làm quà đổi 1.000 điểm <small className="muted">(khách đổi lấy 1 {form.unit || 'đơn vị'} miễn phí, online hoặc tại quầy)</small>
                          </label>
                        </fieldset>
                        <label>Mô tả ngắn<textarea className="input" name="description" rows={3} value={form.description} onChange={onChange} placeholder="Đặc điểm hạt gạo, độ dẻo, mùi thơm…" /></label>
                        <ImagePicker
                          value={form.image_url}
                          error={formErrors.image_url}
                          onChange={(url) => {
                            setForm((current) => ({ ...current, image_url: url }));
                            setFormErrors((current) => ({ ...current, image_url: undefined }));
                          }}
                        />
                        <div className="form-actions"><button className="btn btn-primary btn-large" disabled={busyId === (editingId || 'new-product')}>{busyId === (editingId || 'new-product') ? 'Đang lưu…' : editingId ? 'Lưu thay đổi' : 'Thêm vào cửa hàng'}</button><button type="button" className="btn btn-secondary" onClick={resetProductForm}>Bỏ qua</button></div>
                      </form>
                    </div>
                  )}


                  {products.length === 0 && (
                    <div className="admin-empty">
                      <span>+</span>
                      <h2>Chưa có loại gạo nào</h2>
                      <p>Bấm “Thêm loại gạo” để khách hàng bắt đầu nhìn thấy sản phẩm.</p>
                    </div>
                  )}

                  {products.length > 0 && (
                    <ProductsByGroup groups={groups} products={products} renderProduct={renderProduct} onReordered={setGroups} onProductsReordered={setProducts} />
                  )}
                </section>
              )}
            </>
            </Suspense>
            </PageLoadBoundary>
          )}
        </main>
      </div>
    </div>
  );
}

const INVENTORY_PERMS = ['inventory.view', 'inventory.receive', 'inventory.transfer', 'inventory.count'];
const WH_NAME = { KH_BS: 'Kho Bồ Sơn', KH_NC: 'Cửa hàng Nguyễn Cao' };
const fmtKg = (v) => String(v).replace('.', ',');
/**
 * Kho xuất của đơn đang thiếu hàng (24/11/2026): web bán theo tổng hai nơi nên đơn vẫn được nhận. Báo kế toán
 * điều chuyển từ nơi kia sang, hoặc để shipper qua cửa hàng lấy sau khi điều chuyển đúng số lượng.
 */
/**
 * Cảnh báo thiếu hàng trên thẻ đơn. 01/12/2026 (tối): Kho Bồ Sơn hết thì phần thiếu "chưa trừ kho" — kế toán bấm tạo lệnh
 * chuyển Cửa hàng Nguyễn Cao → Kho Bồ Sơn ngay tại đây; Bồ Sơn xác nhận nhận hàng thì máy tự trừ cho đơn, rồi mới giao.
 */
function StockWarning({ order, canAct, canTransfer, onOpen, onDone }) {
  const [busy, setBusy] = useState(false);
  const warnings = order.stock_warnings;
  const pending = warnings.filter((w) => w.pending);
  const moving = (order.stock_transfers || []).filter((t) => t.status === 'in_transit');
  const run = async (fn) => {
    setBusy(true);
    try { onDone((await fn()).message); } catch (err) { onDone(`⚠️ ${err.message}`); } finally { setBusy(false); }
  };
  if (pending.length) {
    const amount = (w) => (w.short_kg != null ? `${fmtKg(w.short_kg)} kg` : `${fmtKg(w.short)} ${w.unit}`);
    const storeShort = pending.filter((w) => w.other_stock < w.short);
    const createTransfer = () => {
      if (!window.confirm(`Tạo lệnh chuyển từ Cửa hàng Nguyễn Cao sang Kho Bồ Sơn cho đơn ${order.code}:\n${pending.map((w) => `• ${w.product_name}: ${amount(w)}`).join('\n')}\n\nCửa hàng bị trừ ngay khi tạo lệnh; Kho Bồ Sơn bấm "Xác nhận đã nhận đủ" thì máy tự trừ cho đơn.`)) return;
      run(() => api.inventoryTransfer({ from: 'KH_NC', to: 'KH_BS', order_id: order.id, note: `Chuyển cho đơn ${order.code}`,
        items: pending.map((w) => ({ product_id: w.product_id, quantity: w.short })) }));
    };
    return (
      <div className="stock-warn" role="alert">
        <b>⚠️ Kho Bồ Sơn đã hết {pending.length} món của đơn này — chưa trừ kho, chưa giao được</b>
        <small>
          {moving.length
            ? <>🚚 Đã tạo lệnh chuyển {moving.map((t) => t.code).join(', ')} từ Cửa hàng Nguyễn Cao — chờ Kho Bồ Sơn bấm <b>Xác nhận đã nhận đủ</b> ở trang Kho; nhận xong máy tự trừ cho đơn rồi giao.</>
            : storeShort.length
              ? <>Cửa hàng Nguyễn Cao cũng không đủ ({storeShort.map((w) => w.product_name).join(', ')}). Nhập hàng về Kho Bồ Sơn — nhập xong máy tự trừ cho đơn.</>
              : <>Cửa hàng Nguyễn Cao còn hàng: tạo lệnh chuyển sang Kho Bồ Sơn, Bồ Sơn nhận xong máy tự trừ cho đơn rồi ship đi.</>}
        </small>
        <div className="stock-warn-actions">
          {canTransfer && !moving.length && !storeShort.length && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={createTransfer}>🚚 Tạo lệnh chuyển Cửa hàng → Kho Bồ Sơn</button>
          )}
          {(canAct || canTransfer) && pending.some((w) => w.bs_stock > 0) && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run(() => api.inventoryFulfillOrder(order.id))}>✅ Kho Bồ Sơn đã có hàng — trừ kho cho đơn</button>
          )}
        </div>
      </div>
    );
  }
  const where = WH_NAME[warnings[0].warehouse];
  const waiting = order.pickups?.some((p) => p.status === 'requested');
  return (
    <div className="stock-warn" role="alert">
      <b>⚠️ {where} thiếu {warnings.length} món của đơn này{warnings.every((w) => w.taken) ? ' — phần thiếu đã trừ ở Cửa hàng Nguyễn Cao' : ''}</b>
      <small>{waiting ? 'Đã gửi lệnh lấy hàng tới cửa hàng — chờ cửa hàng nhận lệnh.'
        : warnings.every((w) => w.taken)
          ? 'Tồn không âm: phần thiếu đã trừ sẵn ở cửa hàng khi nhận đơn. Gửi lệnh để cửa hàng chuẩn bị hàng, shipper qua cửa hàng lấy đi giao.'
          : 'Gửi lệnh lấy hàng từ Cửa hàng Nguyễn Cao: cửa hàng nhận lệnh thì bị trừ đúng số đó, shipper qua cửa hàng lấy hàng đi giao.'}</small>
      {canAct && !waiting && <button type="button" className="btn btn-primary" onClick={onOpen}>📦 Lấy từ Cửa hàng Nguyễn Cao</button>}
    </div>
  );
}
