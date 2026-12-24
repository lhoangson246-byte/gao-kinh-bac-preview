import { ListSkeleton } from '../components/Skeleton.jsx';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import LayoutView from '../components/news/Elements.jsx';
import { Card } from './News.jsx';

/**
 * /ve-chung-toi — giới thiệu cửa hàng và giấy tờ (an toàn thực phẩm, công bố sản phẩm…).
 * /ve-chung-toi/danh-gia — đánh giá dịch vụ giao hàng cửa hàng gom từ nhóm Zalo.
 * Từ 18/12/2026 phần dưới thanh tab là cây phần tử chủ cửa hàng sắp xếp bằng kéo thả (/quan-tri/bang-tin/gioi-thieu,
 * /quan-tri/bang-tin/danh-gia). Ảnh giấy tờ và đánh giá vẫn nhập ở Quản trị → Về chúng tôi; chưa có thì báo đang cập nhật.
 */
export default function About() {
  const { t } = useI18n();
  const { can } = useAuth();
  const reviewsTab = useLocation().pathname.startsWith('/ve-chung-toi/danh-gia');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setData(null);
    (reviewsTab ? api.aboutReviews() : api.about()).then((next) => active && setData(next)).catch((err) => active && setError(err.message));
    return () => { active = false; };
  }, [reviewsTab]);

  return (
    <div className="about-page">
      <header className="about-hero">
        <p className="eyebrow"><span></span>{t('about.eyebrow')}</p>
        <h1>{t('about.title')}</h1>
        <nav className="about-tabs" aria-label={t('about.title')}>
          <NavLink to="/bang-tin">{t('news.tab')}</NavLink>
          <NavLink to="/ve-chung-toi" end>{t('about.tabInfo')}</NavLink>
          <NavLink to="/ve-chung-toi/danh-gia">{t('about.tabReviews')}</NavLink>
        </nav>
      </header>

      {error && <p className="alert error" role="alert">{error}</p>}
      {!data && !error && <ListSkeleton rows={3} label={t('common.loading')} />}
      {data?.layout && <LayoutView layout={data.layout} data={data} renderPost={(p) => <Card key={p.id} post={p} />} />}
      {can('news.edit') && <Link className="btn btn-primary nl-edit-link" to={`/quan-tri/bang-tin/${reviewsTab ? 'danh-gia' : 'gioi-thieu'}`}>✏️ Sửa trang này</Link>}
    </div>
  );
}
