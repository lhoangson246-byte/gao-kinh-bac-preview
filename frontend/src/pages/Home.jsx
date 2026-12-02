import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatNumber, formatVND, salePercent } from '../api';
import { useCart } from '../context/CartContext.jsx';
import ProductImage from '../components/ProductImage.jsx';
import { ProductGridSkeleton } from '../components/Skeleton.jsx';
import HeroSlider from '../components/HeroSlider.jsx';
import { PromoBanner } from '../components/Promotion.jsx';
import { useI18n } from '../i18n/index.jsx';

// Ảnh dự phòng nằm trong thư mục public, không phụ thuộc dịch vụ bên ngoài.
const FALLBACK_IMAGE = '/logo-mark.png';
// Từ khoá tìm luôn là tiếng Việt vì khớp với tên sản phẩm; chỉ nhãn nút được dịch.
const QUICK_FILTERS = [
  ['', 'filter.all'], ['ST25', 'filter.st25'], ['nếp', 'filter.nep'], ['lứt', 'filter.lut'],
  ['G9', 'filter.g9'], ['Cỏ May', 'filter.comay'],
];

/** Bộ lọc tự tính ở máy chủ; các nhóm còn lại do cửa hàng tự tạo trong trang quản trị. */
const SALE_GROUP = 'giam-gia';
// Ô Đi Chợ Hộ có nhãn HOT. Nhận theo tên (bỏ dấu) vì cửa hàng hay đổi tên hiển thị của nhóm.
const isHotGroup = (name) => /di\s*cho\s*ho/i.test(name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd'));

/**
 * Điểm khách được cộng cho mỗi túi/bao khi đơn giao xong: điểm riêng cửa hàng đặt cho loại
 * đó, hoặc theo giá (1.000đ = 1 điểm). Giống cách máy chủ tính, chưa trừ ưu đãi đơn đầu.
 */
function pointsPerUnit(product) {
  if (!(product.price > 0)) return 0;
  if (product.points_per_unit !== null && product.points_per_unit !== undefined) return product.points_per_unit;
  return Math.floor(product.price / 1000);
}

/**
 * Số còn lại quy ra kg (30/11/2026): "Còn 480 kg" thay cho "Còn 96 túi 5kg". Hàng không có khối lượng (đồ khô…)
 * vẫn hiện theo đơn vị của nó.
 */
function stockLabel(product, t, unit) {
  const weight = Number(product.weight_kg) || 0;
  if (weight > 0) return t('card.leftKg', { n: formatNumber(Math.round(product.stock * weight * 10) / 10) });
  return t('card.left', { n: product.stock, unit: unit(product.unit) });
}

/** Hàng lướt ngang (Đi chợ hộ): nút ‹ › cuộn từng khung trên máy tính; điện thoại vuốt ngang. */
function ScrollRow({ children, label, prevLabel, nextLabel }) {
  const ref = useRef(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  // Chỉ đổi state khi mép trái / phải thật sự đổi. (02/12/2026: trước đây mỗi lần vẽ lại đều tạo object mới trong một
  // useEffect không có danh sách phụ thuộc → vẽ lại vô tận, điện thoại "đơ", bấm sang Giỏ hàng không chuyển trang.)
  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft <= 4;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setEdge((cur) => (cur.start === start && cur.end === end ? cur : { start, end }));
  }, []);
  const count = Array.isArray(children) ? children.length : 1;
  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [update, count]);
  const go = (dir) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <div className="hscroll">
      <button type="button" className="hscroll-nav prev" onClick={() => go(-1)} disabled={edge.start} aria-label={prevLabel}>‹</button>
      <div className="hscroll-row" ref={ref} onScroll={update} role="list" aria-label={label}>{children}</div>
      <button type="button" className="hscroll-nav next" onClick={() => go(1)} disabled={edge.end} aria-label={nextLabel}>›</button>
    </div>
  );
}

/** 0912345678 → 0912 345 678 cho dễ đọc. */
const formatPhone = (phone) => phone.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3');

/** Chèn số in đậm vào câu đã dịch, đúng vị trí {n} của từng ngôn ngữ. */
function splitCount(template, count) {
  const [before, after = ''] = template.split('{n}');
  return <>{before}<b>{count}</b>{after}</>;
}

export default function Home() {
  const [products, setProducts] = useState([]);
  const [q, setQ] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [group, setGroup] = useState('');
  const [groups, setGroups] = useState([]);   // nhóm gạo cửa hàng tạo: [{ slug, name, count }]
  const [hotProducts, setHotProducts] = useState([]);   // hàng lướt ngang "Đi chợ hộ" ở đầu danh mục (30/11/2026)
  const [banners, setBanners] = useState([]);
  const [contactPhone, setContactPhone] = useState('');
  const [zaloPhone, setZaloPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(null);
  const [retry, setRetry] = useState(0);
  const previousQuery = useRef('');
  const addedTimer = useRef(null);
  const { items, add, setQuantity, remove, count, total, syncWithProducts } = useCart();
  const inCart = new Map(items.map((item) => [item.id, item.quantity]));
  const { t, unit } = useI18n();

  // Ảnh banner và số tư vấn do cửa hàng tự đổi trong trang quản trị.
  // Lỗi thì chỉ còn slide lời chào và ẩn khung liên hệ.
  useEffect(() => {
    let cancelled = false;
    api.storefront()
      .then(({ settings }) => {
        if (cancelled) return;
        const list = Array.isArray(settings?.banner_images) ? settings.banner_images
          : settings?.banner_image_url ? [settings.banner_image_url] : [];
        setBanners(list);
        setContactPhone(settings?.contact_phone || '');
        // Chưa nhập số Zalo riêng thì dùng số tư vấn.
        setZaloPhone(settings?.zalo_phone || settings?.contact_phone || '');
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    // Chỉ chờ khi gõ từ khoá; mở trang, đổi nhóm và thử lại gọi ngay.
    const delay = previousQuery.current === q ? 0 : 200;
    previousQuery.current = q;
    setLoading(true);
    setError('');
    const timer = window.setTimeout(() => {
      api.products(q, { inStockOnly, group, signal: controller.signal })
        .then(({ products }) => {
          if (cancelled) return;
          setProducts(products);
          // Cập nhật giá và tồn kho cho những gì đã nằm trong giỏ.
          syncWithProducts(products);
        })
        .catch((err) => { if (!cancelled) setError(err.message); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, inStockOnly, group, retry, syncWithProducts]);

  useEffect(() => () => window.clearTimeout(addedTimer.current), []);

  // Nhóm gạo cửa hàng tự tạo (Gạo nhà hàng, Gạo Cỏ May…). Lỗi thì chỉ còn "Tất cả" và "Đang giảm giá".
  useEffect(() => {
    let cancelled = false;
    api.productGroups()
      .then(({ groups: list }) => { if (!cancelled) setGroups((list || []).filter((g) => g.count > 0)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Nhóm "Đi chợ hộ": hiện thành một hàng lướt ngang ở đầu danh mục; bấm vào nhóm thì cả nhóm cũng xếp ngang.
  const hotGroup = groups.find((g) => isHotGroup(g.name));
  const showHotRow = !!hotGroup && !q && !inStockOnly && group === '';
  const hotLayout = !!hotGroup && group === hotGroup.slug && !q;
  useEffect(() => {
    if (!hotGroup) return undefined;
    let cancelled = false;
    api.products('', { group: hotGroup.slug })
      .then(({ products: list }) => { if (!cancelled) setHotProducts(list || []); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [hotGroup?.slug]);   // eslint-disable-line react-hooks/exhaustive-deps

  const currentGroup = groups.find((g) => g.slug === group);
  const heading = group === SALE_GROUP ? t('group.sale.heading') : currentGroup ? currentGroup.name : t('group.all.heading');
  const emptyText = group === SALE_GROUP ? t('group.sale.empty') : currentGroup ? t('group.custom.empty') : t('group.all.empty');
  const pickGroup = (slug) => { setGroup(slug); setQ(''); };

  const handleAdd = (product) => {
    if (!add(product, 1)) return;
    setAdded(product.id);
    window.clearTimeout(addedTimer.current);
    addedTimer.current = window.setTimeout(() => setAdded(null), 1400);
  };

  const renderCard = (product, index, extraClass = '') => {
    const unpriced = product.price <= 0;          // cửa hàng chưa nhập giá
    const soldOut = product.stock <= 0;
    const canBuy = !unpriced && !soldOut;
    const sale = unpriced ? 0 : salePercent(product);
    const hot = product.upsell_rank != null;
    const low = canBuy && product.stock <= 10;
    // Ảnh nhỏ trên điện thoại chỉ giữ MỘT nhãn: hết hàng / chưa có giá > giảm giá > HOT > sắp hết.
    const badge = !canBuy ? 'stock' : sale > 0 ? 'sale' : hot ? 'hot' : low ? 'stock' : '';
    const quantity = inCart.get(product.id) || 0;
    return (
      <article key={product.id} className={`product-card${quantity > 0 ? ' in-cart' : ''}${extraClass}`} role={extraClass ? 'listitem' : undefined}>
        <div className="product-image">
          <ProductImage src={product.image_url || FALLBACK_IMAGE} alt={product.name} first={index === 0} eager={index < 3} />
          {sale > 0 && <span className={`sale-tag${badge === 'sale' ? ' badge-main' : ''}`} aria-label={t('card.saleAria', { n: sale })}>−{sale}%</span>}
          {hot && <span className={`product-hot${sale > 0 ? ' below' : ''}${badge === 'hot' ? ' badge-main' : ''}`}>HOT</span>}
          {unpriced
            ? <span className="stock-tag pending badge-main">{t('card.pricePending')}</span>
            : soldOut
              ? <span className="stock-tag sold-out badge-main">{t('card.soldOut')}</span>
              : low && <span className={`stock-tag${badge === 'stock' ? ' badge-main' : ''}`}>{t('card.lowStock')}</span>}
        </div>
        <div className="product-body">
          <div className="product-meta">
            <span>{product.origin || t('card.originFallback')}</span>
            <span>
              {unpriced ? t('card.contact')
                : soldOut ? t('card.outOfStock')
                : stockLabel(product, t, unit)}
            </span>
          </div>
          <h3>{product.name}</h3>
          {pointsPerUnit(product) > 0 && (
            <p className="points-tag">{t('card.points', { n: pointsPerUnit(product), unit: unit(product.unit) })}</p>
          )}
          <p className="desc">{product.description || t('card.descFallback')}</p>
          <div className="product-bottom">
            <div className="product-price">
              {unpriced
                ? <strong className="price-pending">{t('card.noPrice')}</strong>
                : <strong className={sale > 0 ? 'on-sale' : ''}>{formatVND(product.price)}</strong>}
              {sale > 0 && <s className="was-price" aria-label={t('card.wasAria', { price: formatVND(product.original_price) })}>{formatVND(product.original_price)}</s>}
              <span>/ {unit(product.unit)}</span>
            </div>
            {quantity > 0 && canBuy ? (
              // Đã có trong giỏ: bộ đếm − / + ngay trên thẻ, khỏi phải mở giỏ hàng.
              <div className="card-stepper" role="group" aria-label={t('card.inCart', { n: quantity })}>
                <button type="button" onClick={() => (quantity <= 1 ? remove(product.id) : setQuantity(product.id, quantity - 1))}
                        aria-label={t('cart.decrease', { name: product.name })}>−</button>
                <span aria-live="polite"><b>{quantity}</b><small>{t('card.inCartShort')}</small></span>
                <button type="button" onClick={() => handleAdd(product)} disabled={quantity >= product.stock}
                        aria-label={t('cart.increase', { name: product.name })}>+</button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-primary add-button"
                disabled={!canBuy}
                onClick={() => handleAdd(product)}
                aria-label={
                  unpriced ? t('card.noPriceAria', { name: product.name })
                    : soldOut ? t('card.soldOutAria', { name: product.name })
                    : t('card.addAria', { name: product.name })
                }
              >
                {unpriced ? t('card.notSelling') : soldOut ? t('card.soldOut') : added === product.id ? t('card.added') : t('card.add')}
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="store-app">
      <HeroSlider images={banners}
                  onImageError={(url) => setBanners((list) => list.filter((item) => item !== url))}>
        <header className="store-toolbar">
          <div className="store-toolbar-copy">
            {/* Điều khách cần biết đầu tiên: có giao tới chỗ mình không, và gạo cho ai. */}
            <h1 className="hero-delivery">{t('home.deliveryIn')} <span>{t('home.deliveryCity')}</span></h1>
            <ul className="hero-audiences">
              <li><span aria-hidden="true">🏠</span> {t('home.forFamily')}</li>
              <li><span aria-hidden="true">🏭</span> {t('home.forKitchens')}</li>
            </ul>
            <p className="toolbar-note">{t('home.note')}</p>
          </div>
          <div className="toolbar-art" aria-hidden="true"><span>🌾</span></div>
        </header>
      </HeroSlider>

      {/* Chỉ hiện khi cửa hàng đã nhập số trong trang quản trị — không dùng số giả. */}
      <PromoBanner />

      {(contactPhone || zaloPhone) && (
      <div className={`contact-strips${contactPhone && zaloPhone ? ' two' : ''}`}>
        <p className="contact-strips-title">{t('contact.compact')}</p>
      {contactPhone && (
        <aside className="contact-strip" aria-label={t('contact.label')}>
          <span className="contact-icon" aria-hidden="true">☏</span>
          <div className="contact-copy">
            <strong>{t('contact.title')}</strong>
            <span>{t('contact.body')}</span>
          </div>
          <a className="btn btn-primary contact-call" href={`tel:${contactPhone}`}>
            {t('contact.call', { phone: formatPhone(contactPhone) })}
          </a>
        </aside>
      )}

      {/* Chốt đơn số lượng lớn qua Zalo: bếp ăn, khu công nghiệp, nhà hàng. */}
      {zaloPhone && (
        <aside className="zalo-strip" aria-label={t('zalo.label')}>
          <span className="zalo-badge" aria-hidden="true">Zalo</span>
          <div className="contact-copy">
            <strong>{t('zalo.title')}</strong>
            <span>{t('zalo.body')}</span>
          </div>
          <a className="btn zalo-button" href={`https://zalo.me/${zaloPhone}`} target="_blank" rel="noopener noreferrer">
            {t('zalo.button', { phone: formatPhone(zaloPhone) })}
          </a>
        </aside>
      )}
      </div>
      )}

      {/* Nhóm gạo: hàng riêng, đặt trước ô tìm kiếm và các bộ lọc khác để khách thấy ngay. */}
      <nav className="group-strip" aria-label={t('home.groupsAria')}>
        <p className="group-strip-title">{t('home.groupsTitle')}</p>
        <div className="group-chips">
          <button type="button" className={group === '' ? 'active' : ''} aria-pressed={group === ''}
                  onClick={() => pickGroup('')}>{t('group.all')}</button>
          {groups.map((g) => (
            <button key={g.slug} type="button" className={`${group === g.slug ? 'active' : ''}${isHotGroup(g.name) ? ' hot-chip' : ''}`}
                    aria-pressed={group === g.slug} onClick={() => pickGroup(g.slug)}>
              {g.name} <span>{g.count}</span>
              {isHotGroup(g.name) && <i className="hot-badge">HOT</i>}
            </button>
          ))}
          <button type="button" className={`sale-chip${group === SALE_GROUP ? ' active' : ''}`}
                  aria-pressed={group === SALE_GROUP} onClick={() => pickGroup(SALE_GROUP)}>{t('group.sale')}</button>
        </div>
      </nav>

      <section className="catalog-controls" aria-label={t('home.controls')}>
        <label className="search-box">
          <span aria-hidden="true">⌕</span>
          <span className="sr-only">{t('home.searchLabel')}</span>
          <input
            className="input search"
            type="search"
            placeholder={t('home.searchPlaceholder')}
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
          {q && <button type="button" onClick={() => setQ('')} aria-label={t('home.clearSearch')}>×</button>}
        </label>
        <div className="filter-rows">
        <div className="quick-filters" role="group" aria-label={t('home.typesAria')}>
          {QUICK_FILTERS.map(([value, label]) => (
            <button
              key={label}
              type="button"
              className={q === value ? 'active' : ''}
              aria-pressed={q === value}
              // Chọn loại gạo thì quay về "Tất cả mặt hàng" để luôn thấy đúng loại đó.
              onClick={() => { setQ(value); setGroup(''); }}
            >{t(label)}</button>
          ))}
          <button
            type="button"
            className={inStockOnly ? 'active' : ''}
            aria-pressed={inStockOnly}
            onClick={() => setInStockOnly((value) => !value)}
          >{t('filter.inStock')}</button>
        </div>
        </div>
      </section>

      {showHotRow && hotProducts.length > 0 && (
        <section className="catalog-section hot-row-section" aria-label={hotGroup.name}>
          <div className="catalog-heading">
            {/* Tên nhóm đã có biểu tượng (vd. "🛒 Đi Chợ Hộ - FREESHIP🔥") thì không thêm 🛒 lần nữa. */}
            <h2>{/^\p{Extended_Pictographic}/u.test(hotGroup.name.trim()) ? '' : '🛒 '}{hotGroup.name} <i className="hot-badge">HOT</i></h2>
            <button type="button" className="link-button" onClick={() => pickGroup(hotGroup.slug)}>{t('home.seeGroup', { n: hotProducts.length })}</button>
          </div>
          <p className="hscroll-hint">{t('home.swipeHint')}</p>
          <ScrollRow label={hotGroup.name} prevLabel={t('home.scrollPrev')} nextLabel={t('home.scrollNext')}>
            {hotProducts.map((product, index) => renderCard(product, index, ' hscroll-card'))}
          </ScrollRow>
        </section>
      )}

      <section className="catalog-section" aria-busy={loading}>
        <div className="catalog-heading">
          <h2>{heading}</h2>
          {!loading && !error && <span>{t('home.count', { n: products.length })}</span>}
        </div>
        <p className="points-info">★ {t('home.pointsInfo')}</p>

        {error && (
          <div className="alert error" role="alert">
            {error}{' '}
            <button className="link-button" onClick={() => setRetry((value) => value + 1)}>{t('common.retry')}</button>
          </div>
        )}
        {loading && products.length === 0 && <ProductGridSkeleton label={t('home.loading')} />}
        {!loading && !error && products.length === 0 && (
          <div className="empty compact">
            <p>{q || inStockOnly ? t('home.noMatch') : emptyText}</p>
            <button className="link-button" onClick={() => { setQ(''); setInStockOnly(false); setGroup(''); }}>
              {t('home.seeAll')}
            </button>
          </div>
        )}

        {hotLayout && products.length > 0 && (
          <ScrollRow label={heading} prevLabel={t('home.scrollPrev')} nextLabel={t('home.scrollNext')}>
            {products.map((product, index) => renderCard(product, index, ' hscroll-card'))}
          </ScrollRow>
        )}
        <div className="product-grid">
          {hotLayout
            ? null
            : products.map((product, index) => renderCard(product, index))}
        </div>
      </section>

      {count > 0 && (
        <Link className="floating-cart" to="/gio-hang">
          <span>{splitCount(t('home.floatingItems'), count)}</span>
          <strong>{t('home.floatingCart', { total: formatVND(total) })}</strong>
        </Link>
      )}
    </div>
  );
}
