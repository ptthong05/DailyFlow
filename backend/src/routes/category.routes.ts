import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { bumpUserSync } from '../services/syncService.js';
import { newId } from '../utils/crypto.js';

const router = Router();
router.use('/categories', authenticate, requireRole('USER'));

const categorySchema = z.object({
  name: z.string().min(1, 'Tên danh mục không được để trống').max(100),
  color: z.string().min(3).max(20),
  icon: z.string().max(50).nullable().optional(),
});

router.get('/categories', async (req, res, next) => {
  try {
    const db = getDb();
    const categories = await db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM schedules s WHERE s.category_id = c.id AND s.deleted_at IS NULL) as schedule_count
         FROM categories c
         WHERE c.user_id = ?
         ORDER BY c.created_at ASC`
      )
      .all(req.user!.id);
    res.json({ categories });
  } catch (err) {
    next(err);
  }
});

router.post('/categories', async (req, res, next) => {
  try {
    const body = categorySchema.parse(req.body);
    const db = getDb();
    const id = newId();
    const nowIso = new Date().toISOString();
    await db
      .prepare('INSERT INTO categories (id, user_id, name, color, icon, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, req.user!.id, body.name.trim(), body.color, body.icon || 'folder', nowIso);
    bumpUserSync(req.user!.id);
    const category = await db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    res.status(201).json({ category });
  } catch (err) {
    next(err);
  }
});

router.put('/categories/:id', async (req, res, next) => {
  try {
    const body = categorySchema.partial().parse(req.body);
    const db = getDb();
    const existing = await db
      .prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id);
    if (!existing) {
      throw new AppError('Không tìm thấy danh mục.', 404);
    }

    await db
      .prepare(
        `UPDATE categories
         SET name = COALESCE(?, name),
             color = COALESCE(?, color),
             icon = CASE WHEN ? = 1 THEN ? ELSE icon END
         WHERE id = ? AND user_id = ?`
      )
      .run(
        body.name?.trim() || null,
        body.color || null,
        body.icon !== undefined ? 1 : 0,
        body.icon ?? null,
        req.params.id,
        req.user!.id
      );

    bumpUserSync(req.user!.id);
    const category = await db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id);
    res.json({ category });
  } catch (err) {
    next(err);
  }
});

router.delete('/categories/:id', async (req, res, next) => {
  try {
    const db = getDb();
    const existing = await db
      .prepare('SELECT id FROM categories WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id);
    if (!existing) {
      throw new AppError('Không tìm thấy danh mục.', 404);
    }

    // BR-25: Deleting category sets category_id = NULL on schedules (via FK ON DELETE SET NULL)
    await db.prepare('DELETE FROM categories WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    bumpUserSync(req.user!.id);
    res.json({ message: 'Đã xóa danh mục thành công.' });
  } catch (err) {
    next(err);
  }
});

export default router;
