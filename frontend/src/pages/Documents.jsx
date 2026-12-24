import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, documentFileUrl, formatDateTime, formatVND } from '../api';
import { useAuth } from '../context/AuthContext.jsx';
import StaffNav from '../components/StaffNav.jsx';
import { ListSkeleton } from '../components/Skeleton.jsx';
import { shrink } from '../components/ImagePicker.jsx';
import DocPrint from '../components/docs/DocPrint.jsx';
import PaperSheet, { withIds, withoutIds } from '../components/docs/PaperSheet.jsx';
import SlipSheet, { EMPTY_ROW } from '../components/docs/SlipSheet.jsx';
import { importFile } from '../components/docs/docImport.js';

/*
 * /quan-tri/giay-to — Giấy tờ nội bộ (14/12/2026), cho chủ cửa hàng và kế toán được giao quyền "Giấy tờ nội bộ".
 *  - Biểu mẫu: lập phiếu xuất kho, hợp đồng… sửa thẳng trên tờ rồi in ngay từ trình duyệt; phiếu đã lưu mở lại, sửa, in, nhân bản.
 *  - Giấy tờ đã tải lên: Word, Excel, PDF, ảnh dưới 50 MB (16/12/2026). PDF / ảnh xem và in ngay; Word / Excel đưa thành biểu mẫu
 *    để sửa, in trên web. Chỉ chủ cửa hàng tải lên, sửa, xoá tệp và sửa biểu mẫu.
 */
const PAGE = 20;
const MAX_FILE = 50 * 1024 * 1024;
const OPENABLE = /\.(docx|xlsx)$/i;       // Word / Excel mở được để sửa trên web
const KIND = (mime) => (mime === 'application/pdf' ? 'PDF' : /word/.test(mime) ? 'Word' : /excel|spreadsheet/.test(mime) ? 'Excel' : '');
const dmy = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const sizeText = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const toEditor = (layout, data) => (layout === 'paper' ? withIds(data) : { ...data, rows: data.rows.length ? data.rows : [{ ...EMPTY_ROW }] });
const fromEditor = (layout, data) => (layout === 'paper' ? withoutIds(data) : data);

const startOf = (detail) => ({ templateId: detail.template.id, layout: detail.template.layout, name: detail.template.name, customized: detail.template.customized && detail.template.builtin, numberHint: detail.number_hint, date: detail.today });
const nameOf = (file) => file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Đọc tệp Word / Excel ngay trên máy → lưu thành biểu mẫu mới → thông tin để mở trình soạn. */
async function templateFromFile(file, name) {
  const { blocks, notes } = await importFile(file);
  const detail = await api.documentTemplateCreate({ name: (name || nameOf(file)).slice(0, 120), data: { fields: {}, blocks } });
  return { ...startOf(detail), mode: 'template', data: detail.data, notice: [`Đã lấy nội dung từ ${file.name} và lưu thành biểu mẫu. Xem lại cách trình bày rồi bấm Lưu mẫu nếu có sửa.`, ...notes].join(' ') };
}

function Sheet({ layout, ...props }) {
  return layout === 'paper' ? <PaperSheet {...props} /> : props.readOnly ? <SlipSheet {...props} /> : <div className="doc-desk"><SlipSheet {...props} /></div>;
}

/* ---------- Soạn phiếu / hợp đồng, hoặc sửa biểu mẫu ---------- */
function Editor({ start, onClose, onSaved }) {
  const { layout, mode } = start;
  const isTemplate = mode === 'template';
  const [data, setDataState] = useState(() => toEditor(layout, start.data));
  const [number, setNumber] = useState(start.number || '');
  const [date, setDate] = useState(start.date);
  const [name, setName] = useState(start.name);
  const [form, setForm] = useState(start.form || null);   // phiếu đã lưu (có id, version)
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(start.notice || '');
  const [printing, setPrinting] = useState(false);
  const [source, setSource] = useState('');
  const touch = (setter) => (value) => { setter(value); setDirty(true); setMessage(''); };
  const setData = touch(setDataState);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const close = () => { if (!dirty || window.confirm('Nội dung vừa sửa chưa lưu. Thoát và bỏ phần chưa lưu?')) onClose(); };
  const save = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = fromEditor(layout, data);
      if (isTemplate) {
        await api.documentTemplateSave(start.templateId, { name, data: payload });
        setMessage('Đã lưu mẫu. Từ giờ lập phiếu mới sẽ theo mẫu này; phiếu đã lập trước đó không đổi.');
      } else {
        const body = { number, doc_date: date, data: payload };
        const { form: saved } = form ? await api.documentFormUpdate(form.id, { ...body, version: form.version }) : await api.documentFormCreate({ ...body, template_id: start.templateId });
        setForm(saved);
        setNumber(saved.number);
        setMessage(`Đã lưu ${saved.template_name.toLowerCase()} số ${saved.number}.`);
      }
      setDirty(false);
      onSaved();
    } catch (err) {
      setError(err.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };
  const restore = async () => {
    if (!window.confirm(`Đưa "${name}" về mẫu gốc? Các sửa đổi trên mẫu sẽ mất (phiếu đã lập không đổi).`)) return;
    setBusy(true);
    setError('');
    try {
      const r = await api.documentTemplateDelete(start.templateId);
      setDataState(toEditor(layout, r.data));
      setName(r.template.name);
      setDirty(false);
      setMessage('Đã đưa về mẫu gốc.');
      onSaved();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const fill = async (e) => {
    e.preventDefault();
    if (data.rows.some((row) => row.name) && !window.confirm('Thay người nhận và các dòng hàng trên phiếu bằng thông tin của đơn này?')) return;
    setError('');
    try {
      const order = await api.documentSource(source.trim());
      setData({ ...data, receiver: order.party, receiver_address: order.address, rows: order.items.length ? order.items.map(({ name: item, unit, quantity, price }) => ({ name: item, unit, quantity, price })) : [{ ...EMPTY_ROW }] });
      setMessage(`Đã lấy ${order.items.length} dòng hàng từ ${order.code}. Kiểm tra lại rồi lưu hoặc in.`);
      setSource('');
    } catch (err) { setError(err.message); }
  };

  const sheetProps = { layout, data, number: isTemplate ? '' : number, date };
  return (
    <section className="doc-editor">
      <div className="doc-bar">
        <button type="button" className="btn btn-ghost" onClick={close}>← Danh sách</button>
        <div className="doc-bar-title">
          <strong>{isTemplate ? 'Sửa biểu mẫu' : form ? form.template_name : `${start.name} mới`}</strong>
          <small>{isTemplate ? 'Điền sẵn thông tin dùng mãi (người ký, tài khoản…). Ô nền xanh để trống, điền khi lập phiếu.' : dirty ? 'Chưa lưu' : form ? `Đã lưu · ${form.updated_name || form.created_name || ''} ${formatDateTime(form.updated_at || form.created_at)}` : 'Bấm vào chữ trên tờ để sửa'}</small>
        </div>
        <div className="doc-bar-actions">
          {isTemplate && start.customized && <button type="button" className="btn btn-ghost" disabled={busy} onClick={restore}>Về mẫu gốc</button>}
          <button type="button" className="btn btn-secondary" onClick={() => setPrinting(true)}>🖨️ {isTemplate ? 'In thử' : 'In ngay'}</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : isTemplate ? 'Lưu mẫu' : 'Lưu'}</button>
        </div>
      </div>
      {error && <p className="alert error" role="alert">{error}</p>}
      {message && <p className="alert success" role="status">{message}</p>}
      <div className="doc-fields">
        {isTemplate ? (
          <label className="doc-name">Tên biểu mẫu<input className="input" value={name} maxLength={120} onChange={(e) => touch(setName)(e.target.value)} /></label>
        ) : (
          <>
            <label>{layout === 'slip' ? 'Số phiếu' : 'Số văn bản'}<input className="input" value={number} maxLength={60} placeholder={start.numberHint} onChange={(e) => touch(setNumber)(e.target.value)} /></label>
            <label>Ngày<input className="input" type="date" value={date} onChange={(e) => { if (e.target.value) touch(setDate)(e.target.value); }} /></label>
          </>
        )}
        {!isTemplate && layout === 'slip' && (
          <form onSubmit={fill}>
            <label>Lấy từ đơn hàng (không bắt buộc)<input className="input" value={source} placeholder="DH000123 hoặc HD000123" maxLength={20} onChange={(e) => setSource(e.target.value)} /></label>
            <button type="submit" className="btn btn-secondary" disabled={!source.trim()}>Điền vào phiếu</button>
          </form>
        )}
      </div>
      <Sheet {...sheetProps} numberHint={start.numberHint} editLabels={isTemplate} onData={setData} onNumber={isTemplate ? undefined : touch(setNumber)} onDate={isTemplate ? undefined : touch(setDate)} />
      {!isTemplate && layout === 'slip' && <p className="doc-note">Phiếu lập ở đây chỉ để in và lưu, không trừ tồn kho. Tồn kho vẫn trừ theo đơn hàng, hoá đơn tại quầy và lệnh chuyển kho.</p>}
      {printing && <DocPrint onDone={() => setPrinting(false)}><Sheet {...sheetProps} readOnly /></DocPrint>}
    </section>
  );
}

/* ---------- Biểu mẫu và các phiếu đã lập ---------- */
function Forms({ onOpen, refresh }) {
  const [templates, setTemplates] = useState(null);
  const [canEdit, setCanEdit] = useState(false);
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({ q: '', template: '', offset: 0 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(null);
  const [adding, setAdding] = useState(null);

  const loadTemplates = useCallback(() => api.documentTemplates().then((r) => { setTemplates(r.templates); setCanEdit(r.can_edit); }).catch((err) => setError(err.message)), []);
  const loadList = useCallback(() => api.documentForms({ ...filters, limit: PAGE }).then(setList).catch((err) => setError(err.message)), [filters]);
  useEffect(() => { loadTemplates(); }, [loadTemplates, refresh]);
  useEffect(() => { loadList(); }, [loadList, refresh]);

  const run = async (action) => {
    setBusy(true);
    setError('');
    try { await action(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const start = startOf;
  const create = (template) => run(async () => {
    const detail = await api.documentTemplate(template.id);
    onOpen({ ...start(detail), mode: 'form', data: detail.data, number: detail.next_number });
  });
  const editTemplate = (template) => run(async () => {
    const detail = await api.documentTemplate(template.id);
    onOpen({ ...start(detail), mode: 'template', data: detail.data });
  });
  const open = (row) => run(async () => {
    const { form } = await api.documentForm(row.id);
    onOpen({ mode: 'form', templateId: form.template_id, layout: form.layout, name: form.template_name, data: form.data, number: form.number, date: form.doc_date, form });
  });
  const copy = (row) => run(async () => {
    const [{ form }, detail] = await Promise.all([api.documentForm(row.id), api.documentTemplate(row.template_id)]);
    // Phiếu mới cho cùng khách: giữ nội dung, lấy số và ngày mới; số hoá đơn cũ bỏ trống để khỏi nhầm.
    const data = form.layout === 'slip' ? { ...form.data, invoice_no: '', invoice_date: '' } : form.data;
    onOpen({ ...start(detail), mode: 'form', data, number: detail.next_number });
  });
  const print = (row) => run(async () => { const { form } = await api.documentForm(row.id); setPrinting(form); });
  const remove = (row) => window.confirm(`Xoá hẳn ${row.template_name.toLowerCase()} số ${row.number}${row.party ? ` (${row.party})` : ''}?`) && run(async () => { await api.documentFormDelete(row.id); await loadList(); });
  const removeTemplate = (template) => window.confirm(`Xoá biểu mẫu "${template.name}"? Các phiếu đã lập theo mẫu này vẫn còn.`) && run(async () => { await api.documentTemplateDelete(template.id); await loadTemplates(); });
  const addTemplate = (e) => {
    e.preventDefault();
    run(async () => {
      if (adding.file) {
        const next = await templateFromFile(adding.file, adding.name);
        setAdding(null);
        onOpen(next);
        return;
      }
      const detail = await api.documentTemplateCreate({ name: adding.name, from: adding.from ? Number(adding.from) : null });
      setAdding(null);
      onOpen({ ...start(detail), mode: 'template', data: detail.data });
    });
  };

  if (!templates || !list) return error ? <p className="alert error" role="alert">{error}</p> : <ListSkeleton rows={4} label="Đang tải giấy tờ…" />;
  return (
    <>
      {error && <p className="alert error" role="alert">{error}</p>}
      <section className="doc-templates" aria-label="Biểu mẫu">
        {templates.map((template) => (
          <article key={template.id} className={`doc-template ${template.layout}`}>
            <span className="doc-thumb" aria-hidden="true"><i /><i /><i /><i /></span>
            <div>
              <h2>{template.name}</h2>
              <small>{template.layout === 'slip' ? 'Khổ A5 ngang, tự tính tiền' : 'Khổ A4, có bảng và công thức'}</small>
              <div className="doc-template-actions">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => create(template)}>Lập mới</button>
                {canEdit && <button type="button" className="link-button" disabled={busy} onClick={() => editTemplate(template)}>Sửa mẫu</button>}
                {canEdit && !template.builtin && <button type="button" className="link-button danger" disabled={busy} onClick={() => removeTemplate(template)}>Xoá mẫu</button>}
              </div>
            </div>
          </article>
        ))}
        {canEdit && !adding && <button type="button" className="doc-template add" onClick={() => setAdding({ name: '', from: '' })}>+ Thêm biểu mẫu khác</button>}
        {canEdit && adding && (
          <form className="doc-template form" onSubmit={addTemplate}>
            <label>Tên biểu mẫu<input className="input" autoFocus required maxLength={120} value={adding.name} placeholder="VD: Biên bản giao nhận" onChange={(e) => setAdding({ ...adding, name: e.target.value })} /></label>
            <label>Lấy từ tệp Word (.docx), Excel (.xlsx) dưới 50 MB
              <input className="input" type="file" accept=".docx,.xlsx,.doc,.xls" onChange={(e) => { const file = e.target.files[0] || null; setError(''); setAdding({ ...adding, file, from: '', name: adding.name || (file ? nameOf(file).slice(0, 120) : '') }); }} />
            </label>
            <label>{adding.file ? 'Hoặc bỏ tệp, bắt đầu từ' : 'Hoặc bắt đầu từ'}
              <select className="input" disabled={!!adding.file} value={adding.from} onChange={(e) => setAdding({ ...adding, from: e.target.value })}>
                <option value="">Trang A4 trắng</option>
                {templates.map((x) => <option key={x.id} value={x.id}>Chép từ {x.name}</option>)}
              </select>
            </label>
            <div className="form-actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo mẫu'}</button><button type="button" className="btn btn-ghost" onClick={() => setAdding(null)}>Thôi</button></div>
          </form>
        )}
      </section>

      <section className="doc-saved">
        <header>
          <h2>Đã lập <small>{list.total}</small></h2>
          <form onSubmit={(e) => { e.preventDefault(); setFilters({ ...filters, q, offset: 0 }); }}>
            <input className="input" type="search" value={q} placeholder="Tìm theo số hoặc tên khách" aria-label="Tìm theo số hoặc tên khách" onChange={(e) => { setQ(e.target.value); if (!e.target.value) setFilters({ ...filters, q: '', offset: 0 }); }} />
            <select className="input" aria-label="Lọc theo biểu mẫu" value={filters.template} onChange={(e) => setFilters({ ...filters, template: e.target.value, offset: 0 })}>
              <option value="">Mọi biểu mẫu</option>
              {templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <button className="btn btn-secondary">Tìm</button>
          </form>
        </header>
        {list.forms.length === 0 ? <p className="doc-empty">{filters.q || filters.template ? 'Không có phiếu nào khớp.' : 'Chưa lập phiếu nào. Chọn "Lập mới" ở biểu mẫu phía trên.'}</p> : (
          <ul className="doc-list">
            {list.forms.map((row) => (
              <li key={row.id}>
                <button type="button" className="doc-row" onClick={() => open(row)} disabled={busy}>
                  <strong>{row.number}</strong><span>{row.party || 'Chưa ghi tên khách'}<small>{row.template_name} · {dmy(row.doc_date)} · {row.updated_name || row.created_name}</small></span>
                  {row.total != null && <b>{formatVND(row.total)}</b>}
                </button>
                <div>
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => print(row)}>🖨️ In</button>
                  {row.template_id && <button type="button" className="link-button" disabled={busy} onClick={() => copy(row)} title="Lập phiếu mới với nội dung giống phiếu này">Nhân bản</button>}
                  {row.can_delete && <button type="button" className="link-button danger" disabled={busy} onClick={() => remove(row)}>Xoá</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {list.total > PAGE && (
          <div className="pos-pager">
            <button type="button" className="btn btn-secondary" disabled={!filters.offset} onClick={() => setFilters({ ...filters, offset: Math.max(0, filters.offset - PAGE) })}>← Trang trước</button>
            <button type="button" className="btn btn-secondary" disabled={filters.offset + PAGE >= list.total} onClick={() => setFilters({ ...filters, offset: filters.offset + PAGE })}>Trang sau →</button>
          </div>
        )}
      </section>
      {printing && <DocPrint onDone={() => setPrinting(null)}><Sheet layout={printing.layout} data={printing.data} number={printing.number} date={printing.doc_date} readOnly /></DocPrint>}
    </>
  );
}

/* ---------- Giấy tờ tải lên ---------- */
/** PDF / ảnh nhỏ mở thẳng trên trình duyệt; Word, Excel và tệp lớn gửi từng phần thì lưu về máy. */
const inline = (row) => !row.parts && !['Word', 'Excel'].includes(KIND(row.mime));
function FileLink({ row, onSave, children }) {
  return inline(row) ? <a className="doc-file" href={documentFileUrl(row.id)} target="_blank" rel="noopener">{children}</a>
    : <button type="button" className="doc-file" title="Tải về máy" onClick={onSave}>{children}</button>;
}
function Files({ onOpen }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [file, setFile] = useState(null);
  const [meta, setMeta] = useState({ title: '', category: 'khac', note: '' });
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(null);
  const [category, setCategory] = useState('');
  const [progress, setProgress] = useState('');
  const input = useRef(null);
  const load = useCallback(() => api.documentFiles().then(setData).catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load]);

  const run = async (action) => {
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); } catch (err) { setError(err.message); } finally { setBusy(false); setProgress(''); }
  };
  const percent = (word) => (ratio) => setProgress(`${word} ${Math.round(ratio * 100)}%`);
  const choose = (picked) => {
    setError('');
    setMessage('');
    if (!picked) return;
    if (!/\.(docx?|xlsx?|pdf|jpe?g|png|webp)$/i.test(picked.name)) { setError('Chỉ nhận tệp Word (.doc, .docx), Excel (.xls, .xlsx), PDF hoặc ảnh JPG, PNG, WEBP.'); return; }
    if (picked.size > MAX_FILE) { setError(`Tệp nặng ${sizeText(picked.size)}, tối đa 50 MB.`); return; }
    setFile(picked);
    setMeta((cur) => ({ ...cur, title: nameOf(picked).slice(0, 200) }));
  };
  const upload = (e) => {
    e.preventDefault();
    run(async () => {
      // Ảnh nhẹ giữ nguyên cho nét; ảnh chụp điện thoại thì thu nhỏ, vẫn đủ rõ để in khổ A4.
      const blob = /^image\//.test(file.type) && file.size > 1.5 * 1024 * 1024 ? await shrink(file, 2600) : file;
      await api.documentFileUpload(blob, { ...meta, file_name: file.name }, percent('Đang tải lên'));
      setFile(null);
      if (input.current) input.current.value = '';
      setMeta({ title: '', category: 'khac', note: '' });
      setMessage('Đã tải giấy tờ lên.');
      await load();
    });
  };
  const saveEdit = (e) => { e.preventDefault(); run(async () => { const { id, title, category: group, note } = editing; await api.documentFileUpdate(id, { title, category: group, note }); setEditing(null); await load(); }); };
  const save = (row) => run(() => api.documentFileSave(row, row.parts > 1 ? percent('Đang tải về') : undefined));
  const edit = (row) => run(async () => {
    setProgress('Đang mở…');
    const blob = await api.documentFileBlob(row, row.parts > 1 ? percent('Đang mở') : undefined);
    onOpen(await templateFromFile(new File([blob], row.file_name), row.title));
  });
  const remove = (row) => window.confirm(`Xoá hẳn giấy tờ "${row.title}"?`) && run(async () => { await api.documentFileDelete(row.id); await load(); });

  if (!data) return error ? <p className="alert error" role="alert">{error}</p> : <ListSkeleton rows={4} label="Đang tải giấy tờ…" />;
  const options = Object.entries(data.categories).map(([key, label]) => <option key={key} value={key}>{label}</option>);
  const shown = data.files.filter((row) => !category || row.category === category);
  return (
    <>
      {data.can_upload && (
        <form className="doc-upload" onSubmit={upload}>
          <label className="doc-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}>
            <input ref={input} type="file" accept=".doc,.docx,.xls,.xlsx,.pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => choose(e.target.files[0])} />
            <strong>{file ? file.name : 'Chọn tệp Word, Excel, PDF hoặc ảnh'}</strong>
            <small>{file ? `${sizeText(file.size)} · bấm để chọn tệp khác` : 'Bấm để chọn, hoặc kéo tệp thả vào đây. Mỗi tệp dưới 50 MB.'}</small>
          </label>
          {file && (
            <div className="doc-upload-fields">
              <label>Tên giấy tờ<input className="input" required maxLength={200} value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></label>
              <label>Nhóm<select className="input" value={meta.category} onChange={(e) => setMeta({ ...meta, category: e.target.value })}>{options}</select></label>
              <label>Ghi chú (không bắt buộc)<input className="input" maxLength={500} value={meta.note} onChange={(e) => setMeta({ ...meta, note: e.target.value })} /></label>
              <button className="btn btn-primary" disabled={busy}>{busy ? progress || 'Đang tải lên…' : 'Tải lên'}</button>
            </div>
          )}
        </form>
      )}
      {error && <p className="alert error" role="alert">{error}</p>}
      {message && <p className="alert success" role="status">{message}</p>}
      {busy && progress && !file && <p className="alert success" role="status">{progress}</p>}
      {data.files.length > 0 && (
        <label className="doc-filter">Nhóm<select className="input" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Tất cả ({data.files.length})</option>{options}</select></label>
      )}
      {shown.length === 0 ? <p className="doc-empty">{data.files.length ? 'Nhóm này chưa có giấy tờ nào.' : data.can_upload ? 'Chưa có giấy tờ nào. Giấy tờ tải lên đây chỉ người được giao quyền mới xem được, khách không thấy.' : 'Chủ cửa hàng chưa tải giấy tờ nào lên.'}</p> : (
        <ul className="doc-files">
          {shown.map((row) => (
            <li key={row.id}>
              {editing?.id === row.id ? (
                <form className="doc-upload-fields" onSubmit={saveEdit}>
                  <label>Tên giấy tờ<input className="input" required maxLength={200} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></label>
                  <label>Nhóm<select className="input" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })}>{options}</select></label>
                  <label>Ghi chú<input className="input" maxLength={500} value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></label>
                  <div className="form-actions"><button className="btn btn-primary" disabled={busy}>Lưu</button><button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>Thôi</button></div>
                </form>
              ) : (
                <>
                  <FileLink row={row} onSave={() => save(row)}>
                    {KIND(row.mime) || row.parts ? <span className={`doc-file-icon ${KIND(row.mime).toLowerCase()}`}>{KIND(row.mime) || 'Ảnh'}</span> : <img src={documentFileUrl(row.id)} alt="" loading="lazy" />}
                    <span><strong>{row.title}</strong><small>{data.categories[row.category]} · {sizeText(row.size)} · {formatDateTime(row.created_at)}{row.uploaded_name ? ` · ${row.uploaded_name}` : ''}</small>{row.note && <em>{row.note}</em>}</span>
                  </FileLink>
                  <div>
                    {data.can_upload && OPENABLE.test(row.file_name) && <button type="button" className="btn btn-secondary" disabled={busy} title="Tạo một biểu mẫu từ tệp này để sửa và in trên web; tệp gốc giữ nguyên" onClick={() => edit(row)}>Sửa và in trên web</button>}
                    {!inline(row) ? <button type="button" className={data.can_upload && OPENABLE.test(row.file_name) ? 'link-button' : 'btn btn-secondary'} disabled={busy} onClick={() => save(row)}>Tải về</button>
                      : row.mime === 'application/pdf'
                        ? <a className="btn btn-secondary" href={documentFileUrl(row.id)} target="_blank" rel="noopener">Mở để xem, in</a>
                        : <button type="button" className="btn btn-secondary" onClick={() => setPrinting(row)}>🖨️ In</button>}
                    {data.can_upload && <button type="button" className="link-button" onClick={() => setEditing({ ...row })}>Sửa</button>}
                    {data.can_upload && <button type="button" className="link-button danger" disabled={busy} onClick={() => remove(row)}>Xoá</button>}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {printing && <DocPrint onDone={() => setPrinting(null)}><img className="doc-photo" src={documentFileUrl(printing.id)} alt={printing.title} /></DocPrint>}
    </>
  );
}

export default function Documents() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('forms');
  const [editor, setEditor] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const open = (next) => { setEditor({ ...next, key: Date.now() }); window.scrollTo(0, 0); };
  return (
    <div className="admin-app doc-app">
      {!editor && <header className="admin-topbar no-print">
        <div className="admin-brand"><img src="/logo-mark.png" alt="" width="38" height="38" /><div><strong>Giấy tờ</strong><small>{user?.full_name}</small></div></div>
        <div className="admin-account"><button className="btn btn-ghost" onClick={() => { logout(); navigate('/'); }}>Đăng xuất</button></div>
      </header>}
      {!editor && <StaffNav />}
      <main className="price-main">
        {editor ? <Editor key={editor.key} start={editor} onClose={() => setEditor(null)} onSaved={() => setRefresh((n) => n + 1)} /> : (
          <>
            <div className="price-tabs no-print" role="tablist" aria-label="Giấy tờ">
              {[['forms', 'Biểu mẫu và in'], ['files', 'Giấy tờ đã tải lên']].map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>
              ))}
              <small>Chỉ dùng nội bộ, khách không xem được</small>
            </div>
            {tab === 'forms' ? <Forms onOpen={open} refresh={refresh} /> : <Files onOpen={open} />}
          </>
        )}
      </main>
    </div>
  );
}
