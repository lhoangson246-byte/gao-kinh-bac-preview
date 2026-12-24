import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { HrefField } from './Inspector.jsx';
import {
  CALLOUT_ICONS, GLYPHS, HIGHLIGHTS, IMAGE_SIZES, LABELS, STYLES_FOR, STYLE_FIELDS, TURN_INTO, isContainer, isText, kindOf, plain, searchInsert,
} from './layout.js';

/*
 * Menu của trình thiết kế, cách dùng giống Lark Docs (18/12/2026):
 *  - InsertMenu: nút "+" bên trái mỗi phần tử, hoặc gõ "/" ở đầu dòng. Tìm được cả khi gõ không dấu.
 *  - BlockMenu: bấm nút ⋮⋮ (kéo nút này để dời chỗ). Chuyển thành, màu, căn lề, ảnh, chèn trên / dưới, nhân đôi, xoá.
 *  - FloatBar: bôi đen chữ thì hiện ngay trên chữ: đậm, nghiêng, gạch chân, gạch ngang, màu, tô nền, link.
 *  - LinkChooser: dán link vào chữ thì hỏi hiện dạng Link, Tiêu đề hay Thẻ.
 * Toạ độ `at` là toạ độ trên màn hình ({ left, top, bottom }); menu tự lật lên trên khi gần đáy.
 */

/** Đặt khung nổi vào màn hình: dưới điểm neo, hết chỗ thì lên trên, không tràn hai bên. */
function usePlace(ref, at, gap = 6) {
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !at) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.max(8, Math.min(at.left, window.innerWidth - w - 8));
    const below = (at.bottom ?? at.top) + gap;
    const top = below + h > window.innerHeight - 8 && at.top - h - gap > 8 ? at.top - h - gap : Math.max(8, Math.min(below, window.innerHeight - h - 8));
    setPos((cur) => (cur.left === left && cur.top === top ? cur : { left, top }));
  });
  return pos;
}
/** Bấm ra ngoài hoặc Esc thì đóng. */
function useDismiss(ref, onClose, keys = true) {
  useEffect(() => {
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const key = (e) => { if (keys && e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  }, [ref, onClose, keys]);
}
const keepFocus = (e) => { if (!e.target.closest('input,select,textarea')) e.preventDefault(); };

/** Menu chèn. `query` có thì do ô chữ điều khiển (lệnh "/"), không thì menu có ô tìm riêng. */
/** extra: nhóm thêm vào đầu danh sách, ví dụ [['Khối đã lưu', [[mã, tên, dấu, mô tả]]]]. */
export const InsertMenu = forwardRef(function InsertMenu({ at, query = null, title = 'Chèn', extra = [], onPick, onClose }, ref) {
  const box = useRef(null);
  const list = useRef(null);
  const [own, setOwn] = useState('');
  const [active, setActive] = useState(0);
  const typed = query ?? own;
  const q = plain(typed).trim();
  const groups = [...extra.map(([group, items]) => [group, items.filter(([, name, , desc]) => !q || plain(`${name} ${desc} khoi da luu mau`).includes(q))]).filter(([, items]) => items.length), ...searchInsert(typed)];
  const flat = groups.flatMap(([, items]) => items);
  const pos = usePlace(box, at);
  useDismiss(box, onClose, query == null);
  useEffect(() => setActive(0), [typed]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);
  const key = (k) => {
    if (k === 'ArrowDown') { setActive((i) => (flat.length ? (i + 1) % flat.length : 0)); return true; }
    if (k === 'ArrowUp') { setActive((i) => (flat.length ? (i - 1 + flat.length) % flat.length : 0)); return true; }
    if (k === 'Enter' || k === 'Tab') { if (flat[active]) { onPick(flat[active][0]); return true; } return false; }
    if (k === 'Escape') { onClose(); return true; }
    return false;
  };
  useImperativeHandle(ref, () => ({ key }));
  let n = -1;
  return (
    <div ref={box} className="nb-pop nb-insert" style={pos} role="dialog" aria-label={title} onPointerDown={keepFocus}>
      {query == null && (
        <input className="nb-search" autoFocus value={own} placeholder="Tìm: ảnh, tiêu đề, cột, link…" aria-label="Tìm phần tử"
               onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (key(e.key)) e.preventDefault(); }} />
      )}
      <div className="nb-pop-list" ref={list} role="listbox" aria-label={title}>
        {groups.length === 0 && <p className="nb-pop-empty">Không thấy “{typed}”. Thử gõ: ảnh, cột, link, tiêu đề.</p>}
        {groups.map(([group, items]) => (
          <section key={group}>
            <h4>{group}</h4>
            {items.map(([code, name, sign, desc]) => {
              n += 1;
              const i = n;
              return (
                <button key={code} type="button" role="option" aria-selected={i === active} onPointerEnter={() => setActive(i)} onClick={() => onPick(code)}>
                  <span className="nb-pop-icon" aria-hidden="true">{sign}</span><span><b>{name}</b>{desc && <small>{desc}</small>}</span>
                </button>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
});

const SWATCH_TEXT = STYLE_FIELDS.color[1];
const SWATCH_BG = STYLE_FIELDS.bg[1];
function Swatches({ label, items, value, onPick, prefix }) {
  return (
    <div className="nb-pop-swatches" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" title="Mặc định" aria-label={`${label}: mặc định`} aria-pressed={!value} onClick={() => onPick('')}><i className="nb-none" /></button>
      {items.map(([code, name]) => <button key={code} type="button" title={name} aria-label={`${label}: ${name}`} aria-pressed={value === code} onClick={() => onPick(code)}><i className={`${prefix}${code}`} /></button>)}
    </div>
  );
}

/**
 * Menu ⋮⋮ của một phần tử. `act(việc, giá trị)`: turn, mark (chữ cả ô), style, insert-above, insert-below, add-image,
 * backdrop, drop-backdrop, change-image, parent, props, duplicate, cut, copy, paste, delete, icon.
 */
/** locked: khung đã khoá bố cục và người sửa không phải chủ cửa hàng → chỉ còn việc sửa chữ, ảnh. owner: hiện nút khoá / mở khoá. */
export function BlockMenu({ at, node, marks, hasParent, canPaste, onClose, act, locked = false, owner = false, ownLock = false }) {
  const box = useRef(null);
  const pos = usePlace(box, at);
  useDismiss(box, onClose);
  const styles = STYLES_FOR[node.t] || [];
  const text = isText(node) && node.t !== 'button';
  const kind = kindOf(node);
  const run = (name, value) => { act(name, value); onClose(); };
  const Item = ({ name, value, sign, children, danger, keys, stay }) => (
    <button type="button" className={danger ? 'danger' : ''} onClick={() => (stay ? act(name, value) : run(name, value))}>
      <span className="nb-pop-icon" aria-hidden="true">{sign}</span><span>{children}</span>{keys && <kbd>{keys}</kbd>}
    </button>
  );
  return (
    <div ref={box} className="nb-pop nb-block" style={pos} role="menu" aria-label={`Thao tác với ${LABELS[node.t]}`} onPointerDown={keepFocus}>
      <p className="nb-pop-head"><span aria-hidden="true">{GLYPHS[node.t]}</span> {LABELS[node.t]}</p>
      {locked && <p className="nb-pop-lock">🔒 Khung này đã khoá bố cục: sửa được chữ, ảnh, link; không dời, xoá hay đổi kiểu.</p>}
      {!locked && (kind || node.t === 'text') && (
        <div className="nb-pop-turn" role="group" aria-label="Chuyển thành">
          {TURN_INTO.map(([code, name, sign]) => <button key={code} type="button" title={name} aria-label={`Chuyển thành ${name}`} aria-pressed={kind === code} onClick={() => run('turn', code)}>{sign}</button>)}
        </div>
      )}
      {text && <Swatches label="Màu chữ" items={SWATCH_TEXT} value={marks.c} prefix="sw-" onPick={(code) => act('mark', { c: code })} />}
      {text && node.t !== 'tag' && <Swatches label="Tô nền" items={HIGHLIGHTS} value={marks.g} prefix="hl-" onPick={(code) => act('mark', { g: code })} />}
      {!locked && !text && styles.includes('color') && <Swatches label="Màu chữ" items={SWATCH_TEXT} value={node.s?.color} prefix="sw-" onPick={(code) => act('style', ['color', code])} />}
      {!locked && styles.includes('bg') && <Swatches label="Màu nền" items={SWATCH_BG} value={node.s?.bg} prefix="sw-" onPick={(code) => act('style', ['bg', code])} />}
      {!locked && styles.includes('align') && (
        <div className="nb-pop-turn" role="group" aria-label="Căn lề">
          {[['l', 'Căn trái', '⇤'], ['c', 'Căn giữa', '↔'], ['r', 'Căn phải', '⇥']].map(([code, name, sign]) => <button key={code} type="button" title={name} aria-label={name} aria-pressed={node.s?.align === code} onClick={() => act('style', ['align', node.s?.align === code ? '' : code])}>{sign}</button>)}
        </div>
      )}
      {node.t === 'callout' && (
        <div className="nb-pop-turn" role="group" aria-label="Biểu tượng">
          {['', ...CALLOUT_ICONS].map((icon) => <button key={icon || 'none'} type="button" aria-label={icon || 'Không biểu tượng'} aria-pressed={(node.p?.icon || '') === icon} onClick={() => act('props', { icon })}>{icon || '∅'}</button>)}
        </div>
      )}
      {node.t === 'image' && (
        <>
          <div className="nb-pop-turn wide" role="group" aria-label="Kiểu ảnh">
            <button type="button" aria-pressed={node.p?.view !== 'card'} onClick={() => act('props', { view: '' })}>Chèn</button>
            <button type="button" aria-pressed={node.p?.view === 'card'} onClick={() => act('props', { view: 'card' })}>Dạng thẻ</button>
          </div>
          {!locked && <div className="nb-pop-turn wide" role="group" aria-label="Cỡ ảnh">
            {IMAGE_SIZES.map((size) => <button key={size} type="button" aria-pressed={node.s?.iw === String(size)} onClick={() => act('style', ['iw', String(size)])}>{size === 100 ? 'Đầy' : `${size}%`}</button>)}
          </div>}
          <Item name="change-image" sign="🔄">{node.p?.src ? 'Đổi ảnh khác' : 'Chọn ảnh từ máy'}</Item>
        </>
      )}
      <hr />
      {owner && <Item name="lock" sign={ownLock ? '🔓' : '🔒'}>{ownLock ? 'Mở khoá bố cục' : 'Khoá bố cục (nhân viên chỉ sửa chữ, ảnh)'}</Item>}
      {!locked && <Item name="save-block" sign="💾">Lưu thành khối để dùng lại…</Item>}
      {!locked && isContainer(node) && node.t !== 'row' && <Item name="add-image" sign="🖼">Thêm ảnh vào {LABELS[node.t].toLowerCase()}</Item>}
      {(node.t === 'section' || node.t === 'card') && <Item name="backdrop" sign="🌄">{node.p?.bg_image ? 'Đổi ảnh nền' : 'Đặt ảnh nền'}</Item>}
      {node.p?.bg_image && <Item name="drop-backdrop" sign="✕">Bỏ ảnh nền</Item>}
      {!locked && <Item name="insert-above" sign="↥" stay>Chèn phía trên…</Item>}
      {!locked && <Item name="insert-below" sign="↧" stay>Chèn phía dưới…</Item>}
      {hasParent && <Item name="parent" sign="⤴" keys="Esc">Chọn khung bên ngoài</Item>}
      <Item name="props" sign="🎨">Thuộc tính khác…</Item>
      <hr />
      {!locked && <Item name="duplicate" sign="⧉" keys="Ctrl+D">Nhân đôi</Item>}
      {!locked && <Item name="cut" sign="✂" keys="Ctrl+X">Cắt</Item>}
      <Item name="copy" sign="⎘" keys="Ctrl+C">Sao chép</Item>
      {!locked && canPaste && <Item name="paste" sign="📋" keys="Ctrl+V">Dán bên dưới</Item>}
      {!locked && <Item name="delete" sign="🗑" danger keys="Delete">Xoá</Item>}
    </div>
  );
}

/** Thanh định dạng nổi trên chữ đang bôi đen. */
export function FloatBar({ at, node, marks, onMark, onTurn, onClear, linkOpen, setLinkOpen }) {
  const box = useRef(null);
  const [colors, setColors] = useState(false);
  const pos = usePlace(box, at ? { left: at.left, top: at.top, bottom: at.top - 44 } : null, 8);
  useEffect(() => { setColors(false); }, [node.id]);
  const kind = kindOf(node);
  const canLink = node.t !== 'button' && node.t !== 'tag';
  const B = ({ on, label, children, ...rest }) => <button type="button" aria-pressed={!!on} aria-label={label} title={label} {...rest}>{children}</button>;
  return (
    <div ref={box} className="nb-pop nb-float" style={pos} role="toolbar" aria-label="Định dạng chữ đang chọn" onPointerDown={keepFocus}>
      {kind && (
        <select aria-label="Chuyển thành" value={kind} onChange={(e) => onTurn(e.target.value)}>
          {TURN_INTO.filter(([code]) => code !== 'callout').map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      )}
      <B on={marks.b} label="Đậm (Ctrl+B)" onClick={() => onMark('b')}><b>B</b></B>
      <B on={marks.i} label="Nghiêng (Ctrl+I)" onClick={() => onMark('i')}><i>I</i></B>
      <B on={marks.u} label="Gạch chân (Ctrl+U)" onClick={() => onMark('u')}><u>U</u></B>
      <B on={marks.k} label="Gạch ngang (Ctrl+Shift+X)" onClick={() => onMark('k')}><s>S</s></B>
      <B on={colors} label="Màu chữ và tô nền" onClick={() => setColors((x) => !x)}><span className={`nb-ink ${marks.c ? `c-${marks.c}` : ''} ${marks.g ? `hl-${marks.g}` : ''}`}>A</span>▾</B>
      {canLink && <B on={marks.h || linkOpen} label="Gắn link (Ctrl+K)" onClick={() => setLinkOpen(!linkOpen)}>🔗</B>}
      <B label="Bỏ định dạng" onClick={onClear}>⌫</B>
      {colors && (
        <div className="nb-float-more">
          <Swatches label="Màu chữ" items={SWATCH_TEXT} value={marks.c} prefix="sw-" onPick={(code) => onMark('c', code)} />
          <Swatches label="Tô nền" items={HIGHLIGHTS} value={marks.g} prefix="hl-" onPick={(code) => onMark('g', code)} />
        </div>
      )}
      {linkOpen && canLink && (
        <div className="nb-float-more"><HrefField label="Link cho chữ đang bôi đen" value={marks.h} onChange={(href) => { onMark('h', href); setLinkOpen(false); }} /></div>
      )}
    </div>
  );
}

/** Sau khi dán link: chọn cách hiện, giống Lark (Link / Tiêu đề / Thẻ). */
export function LinkChooser({ at, onPick, onClose }) {
  const box = useRef(null);
  const pos = usePlace(box, at);
  useDismiss(box, onClose);
  return (
    <div ref={box} className="nb-pop nb-linkpick" style={pos} role="dialog" aria-label="Hiện link dạng" onPointerDown={keepFocus}>
      <span>Hiện link dạng</span>
      <button type="button" onClick={() => onPick('link')}>🔗 Link</button>
      <button type="button" onClick={() => onPick('title')}>📝 Tiêu đề</button>
      <button type="button" onClick={() => onPick('card')}>🪪 Thẻ</button>
    </div>
  );
}
