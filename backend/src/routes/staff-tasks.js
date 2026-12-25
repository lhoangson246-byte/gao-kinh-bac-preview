import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { requireStaff } from '../permissions.js';
import { validateRoutes } from '../schemas.js';
import { HttpError, cleanText, toInteger } from '../validate.js';

/**
 * /api/staff-tasks — ghi chú, hạn chót và việc cần làm của nhân viên (25/12/2026), hiện ở khung góc màn hình
 * mọi trang quản trị. Mọi tài khoản nhân viên (và chủ cửa hàng) cùng thấy một danh sách:
 *  - ai cũng thêm việc, giao cho một người (thủ kho, giao hàng…) và đặt hạn chót;
 *  - ai cũng tick xong / bỏ tick; máy ghi ai tick, lúc nào;
 *  - sửa chữ, hạn, người làm và xoá: người tạo việc hoặc chủ cửa hàng (kiểm tra ở máy chủ).
 * Hạn chót lưu theo giờ Việt Nam dạng "YYYY-MM-DD" hoặc "YYYY-MM-DDTHH:MM".
 */
const router = Router();
router.use(requireAuth, requireStaff, validateRoutes('staff-tasks'));

const MAX_OPEN = 300;          // việc chưa xong tối đa, để danh sách không phình mãi
const DONE_DAYS = 3;           // việc đã xong còn hiện bao nhiêu ngày
const DONE_LIMIT = 60;

const SELECT = `SELECT t.id, t.title, t.note, t.due_at, t.assignee_id, t.created_by, t.done_at, t.done_by, t.created_at, t.updated_at,
    a.full_name AS assignee_name, a.staff_title AS assignee_title, c.full_name AS creator_name, d.full_name AS done_by_name
  FROM staff_tasks t
  LEFT JOIN users a ON a.id = t.assignee_id
  LEFT JOIN users c ON c.id = t.created_by
  LEFT JOIN users d ON d.id = t.done_by`;

const isDue = (v) => {
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v)) return false;
  const [day, time = '00:00'] = v.split('T');
  const date = new Date(`${day}T${time}:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 16) === `${day}T${time}`;
};
/** Người được giao việc: nhân viên đang làm hoặc chủ cửa hàng. */
const people = () => db.prepare(`
  SELECT id, full_name, staff_title, role FROM users
  WHERE role IN ('staff', 'admin') AND is_locked = 0 ORDER BY role = 'admin', full_name
`).all().map(({ role, ...u }) => ({ ...u, owner: role === 'admin' }));

function readFields(body, { partial }) {
  const out = {};
  const errors = {};
  if (!partial || body.title !== undefined) {
    const title = cleanText(body.title, 200);
    if (!title) errors.title = 'Ghi việc cần làm.';
    out.title = title;
  }
  // Ghi chú giữ xuống dòng (danh sách hàng cần lấy, số điện thoại…); độ dài đã kiểm ở schemas.js.
  if (body.note !== undefined) out.note = typeof body.note === 'string' ? body.note.replace(/\r\n?/g, '\n').trim().slice(0, 1000) || null : null;
  if (body.due_at !== undefined) {
    const due = body.due_at || null;
    if (due && !isDue(due)) errors.due_at = 'Hạn chót không hợp lệ.';
    out.due_at = due;
  }
  if (body.assignee_id !== undefined) {
    const id = body.assignee_id == null ? null : toInteger(body.assignee_id, { min: 1 });
    if (id && !db.prepare("SELECT 1 FROM users WHERE id = ? AND role IN ('staff', 'admin') AND is_locked = 0").get(id)) {
      errors.assignee_id = 'Người này không còn trong danh sách nhân viên.';
    }
    out.assignee_id = id || null;
  }
  if (Object.keys(errors).length) throw new HttpError(400, 'Việc cần làm chưa hợp lệ.', errors);
  return out;
}

const findTask = (id) => {
  const task = toInteger(id, { min: 1 }) && db.prepare(`${SELECT} WHERE t.id = ?`).get(id);
  if (!task) throw new HttpError(404, 'Không tìm thấy việc này (có thể đã bị xoá).');
  return task;
};
const canEdit = (user, task) => user.role === 'admin' || task.created_by === user.id;

router.get('/', (req, res) => {
  const open = db.prepare(`${SELECT} WHERE t.done_at IS NULL
    ORDER BY t.due_at IS NULL, t.due_at, t.id DESC LIMIT ?`).all(MAX_OPEN);
  const done = db.prepare(`${SELECT} WHERE t.done_at IS NOT NULL AND t.done_at >= datetime('now', ?)
    ORDER BY t.done_at DESC LIMIT ?`).all(`-${DONE_DAYS} days`, DONE_LIMIT);
  res.json({ tasks: [...open, ...done], people: people(), me: req.user.id });
});

router.post('/', (req, res, next) => {
  try {
    const fields = readFields(req.body || {}, { partial: false });
    const id = db.transaction(() => {
      const count = db.prepare('SELECT COUNT(*) AS n FROM staff_tasks WHERE done_at IS NULL').get().n;
      if (count >= MAX_OPEN) throw new HttpError(409, `Đã có ${MAX_OPEN} việc chưa xong. Tick xong hoặc xoá bớt rồi thêm việc mới.`);
      return db.prepare(`INSERT INTO staff_tasks (title, note, due_at, assignee_id, created_by) VALUES (?, ?, ?, ?, ?)`)
        .run(fields.title, fields.note ?? null, fields.due_at ?? null, fields.assignee_id ?? null, req.user.id).lastInsertRowid;
    })();
    res.status(201).json({ task: findTask(Number(id)) });
  } catch (err) { next(err); }
});

router.patch('/:id', (req, res, next) => {
  try {
    const body = req.body || {};
    const task = findTask(req.params.id);
    const { done, ...rest } = body;
    const editing = Object.keys(rest).length > 0;
    if (editing && !canEdit(req.user, task)) {
      throw new HttpError(403, `Chỉ người tạo việc${task.creator_name ? ` (${task.creator_name})` : ''} hoặc chủ cửa hàng sửa được việc này. Bạn vẫn tick xong được.`);
    }
    const fields = editing ? readFields(rest, { partial: true }) : {};
    const sets = Object.keys(fields).map((key) => `${key} = ?`);
    const args = Object.values(fields);
    if (done === true && !task.done_at) { sets.push("done_at = datetime('now')", 'done_by = ?'); args.push(req.user.id); }
    if (done === false && task.done_at) sets.push('done_at = NULL', 'done_by = NULL');
    if (sets.length) {
      db.prepare(`UPDATE staff_tasks SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...args, task.id);
    }
    res.json({ task: findTask(task.id) });
  } catch (err) { next(err); }
});

router.delete('/:id', (req, res, next) => {
  try {
    const task = findTask(req.params.id);
    if (!canEdit(req.user, task)) throw new HttpError(403, 'Chỉ người tạo việc hoặc chủ cửa hàng xoá được việc này.');
    db.prepare('DELETE FROM staff_tasks WHERE id = ?').run(task.id);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

export default router;
