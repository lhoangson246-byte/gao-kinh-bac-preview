import { Router } from 'express';
import { readIntro } from '../about.js';
import { aboutDocuments, aboutReviews, pagePayload } from '../layout-data.js';

/**
 * /api/about — trang "Về chúng tôi" cho khách (chỉ đọc, chỉ nội dung đang hiện).
 * Từ 18/12/2026 kèm `layout`: các phần trên trang do chủ cửa hàng sắp xếp trong trình thiết kế kéo thả.
 */
const router = Router();
const CACHE = 'public, s-maxage=30, stale-while-revalidate=300';

router.get('/', (req, res) => {
  res.set('Cache-Control', CACHE);
  res.json({ intro: readIntro(), documents: aboutDocuments(), ...pagePayload('about') });
});

router.get('/reviews', (req, res) => {
  res.set('Cache-Control', CACHE);
  res.json({ ...aboutReviews(), ...pagePayload('reviews') });
});

export default router;
