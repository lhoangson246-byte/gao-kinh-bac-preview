import { useEffect, useMemo, useRef, useState } from 'react';
import { loadPlaces } from '../dispatch/places.js';

/**
 * Ô tìm đường, số nhà, chợ, trường, công ty… trên bản đồ đường phố (02/01/2027), gõ tới đâu gợi ý tới đó. Chọn một kết
 * quả thì gọi onChoose({ label, detail, lat, lng }). `initial`: chữ điền sẵn (địa chỉ của đơn đang đặt vị trí), gợi ý
 * luôn cho chữ đó.
 */
export default function PlaceSearch({ initial = '', onChoose }) {
  const form = useRef(null);
  const [text, setText] = useState(initial);
  const [open, setOpen] = useState(!!initial);   // đang hiện gợi ý
  const [places, setPlaces] = useState(null);    // bộ tìm; null: chưa tải xong
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    loadPlaces().then(setPlaces, () => setError('Không tải được danh sách địa điểm. Kiểm tra mạng rồi gõ lại.'));
  };
  useEffect(() => { if (initial) load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  // Bấm ra ngoài thì cất gợi ý đi.
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!form.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [open]);

  const asked = open && text.trim().length > 1;
  const found = useMemo(() => (asked && places ? places.search(text) : []), [asked, places, text]);
  const choose = (place) => { setOpen(false); setText(place.label); onChoose(place); };
  const note = !asked ? '' : error || (!places ? 'Đang tải danh sách địa điểm…' : found.length ? '' : 'Không thấy. Thử chỉ gõ tên đường, hoặc tên phường, xã.');

  return (
    <form className="map-search" role="search" ref={form} onSubmit={(e) => { e.preventDefault(); if (found.length) choose(found[0]); else setOpen(true); }}
          onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <div className="map-search-box">
        <input type="search" value={text} maxLength={160} placeholder="Tìm đường, số nhà, chợ, công ty…" aria-label="Tìm địa điểm trên bản đồ" autoComplete="off" enterKeyHint="search"
               onFocus={() => { if (!places) load(); setOpen(true); }} onClick={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true); if (error) load(); }} />
        <button type="submit" aria-label="Tìm">🔍</button>
      </div>
      {note && <p className="map-search-note" role="status">{note}</p>}
      {found.length > 0 && (
        <ul>
          {found.map((place) => (
            <li key={`${place.label}|${place.detail}`}><button type="button" onClick={() => choose(place)}><b>{place.label}</b><small>{place.detail}</small></button></li>
          ))}
        </ul>
      )}
    </form>
  );
}
