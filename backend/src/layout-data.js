/**
 * Dữ liệu tự cập nhật đi kèm một trang thiết kế bằng kéo thả (18/12/2026): giá hôm nay, bài viết, giấy tờ, đánh giá.
 * Chỉ gửi phần mà trang thật sự dùng, để trang tải nhanh.
 */
import { listDocuments, listReviews, reviewSummary } from './about.js';
import { currentPrices, listPublished } from './news.js';
import { ctaOf, priceCount, readLayout, walk } from './news-layout.js';
import { todayVN } from './shop-info.js';

export const aboutDocuments = () => listDocuments().map(({ sort_order, is_visible, ...doc }) => doc);
export function aboutReviews() {
  const reviews = listReviews().map(({ is_visible, created_at, ...review }) => review);
  return { reviews, summary: reviewSummary(reviews) };
}

/** Giấy tờ, đánh giá cho các phần tử docs / reviews có trên trang (all = trình thiết kế cần đủ cả hai). */
export function layoutExtras(layout, all = false) {
  const types = new Set([...walk(layout.nodes)].map((node) => node.t));
  return { ...(all || types.has('docs') ? { documents: aboutDocuments() } : {}), ...(all || types.has('reviews') ? aboutReviews() : {}) };
}

/** Cả trang cho khách: cây phần tử và dữ liệu đi kèm. */
export function pagePayload(page) {
  const layout = readLayout(page);
  const types = new Set([...walk(layout.nodes)].map((node) => node.t));
  return {
    layout, day: todayVN(),
    prices: types.has('prices') ? currentPrices().slice(0, priceCount(layout)) : [],
    posts: types.has('posts') ? listPublished({}) : [],
    cta: ctaOf(),
    ...layoutExtras(layout),
  };
}
