/**
 * Tải dữ liệu thô của OpenStreetMap từ máy chủ Overpass, dùng chung cho build-roads.mjs và build-places.mjs (02/01/2027).
 * MAP_CACHE=<thư mục>: giữ dữ liệu thô ở đó để chạy lại không phải tải.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const URL = 'https://overpass-api.de/api/interpreter';

export async function overpass(name, query) {
  const dir = process.env.MAP_CACHE;
  const file = dir && path.join(dir, `${name}.json`);
  if (file) { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { /* chưa có thì tải */ } }
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(URL, { method: 'POST', body: new URLSearchParams({ data: `[out:json][timeout:90];${query}` }), headers: { 'User-Agent': 'map-data-build/1.0' } });
      if (!res.ok) throw new Error(`mã ${res.status}`);
      const text = await res.text();
      const data = JSON.parse(text);   // tải đứt giữa chừng thì báo lỗi ở đây
      if (data.remark) throw new Error(data.remark);
      if (file) await fs.writeFile(file, text);
      return data;
    } catch (err) {
      if (attempt >= 4) throw new Error(`Overpass, phần "${name}": ${err.message}`);
      await new Promise((r) => setTimeout(r, attempt * 10_000));   // máy chủ dùng chung: bận thì chờ rồi thử lại
    }
  }
}
