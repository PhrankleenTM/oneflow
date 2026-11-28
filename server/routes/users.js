const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { requireAuth, requireRole, ROLES } = require('../middleware/auth');
const { isEmail, isNonEmptyString, cleanString, parseId } = require('../utils/validate');
const { logAudit } = require('../utils/audit');

const router = express.Router();

router.get('/', requireAuth, requireRole('Admin'), async (req, res, next) => {
  try {
    const r = await query(
      `SELECT id, company_id, name, email, role, is_active, last_login_at, created_at, updated_at
       FROM users WHERE company_id=$1 ORDER BY created_at ASC`, [req.user.company_id]);
    res.json({ users: r.rows });
  } catch (e) { next(e); }
});

router.post('/', requireAuth, requireRole('Admin'), async (req, res, next) => {
  try {
    const name = cleanString(req.body.name, 200);
    const email = cleanString(req.body.email, 255).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const role = cleanString(req.body.role, 50);
    if (!isNonEmptyString(name, 200)) return res.status(400).json({ error: 'Name is required' });
    if (!isEmail(email)) return res.status(400).json({ error: 'Valid email is required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role' });
    const exists = await query('SELECT id FROM users WHERE company_id=$1 AND lower(email)=$2', [req.user.company_id, email]);
    if (exists.rowCount > 0) return res.status(409).json({ error: 'Email already in use' });
    const hash = await bcrypt.hash(password, 10);
    const r = await query(
      `INSERT INTO users (company_id,name,email,password_hash,role,is_active,created_by,updated_by)
       VALUES ($1,$2,$3,$4,$5,true,$6,$6)
       RETURNING id,company_id,name,email,role,is_active,last_login_at,created_at,updated_at`,
      [req.user.company_id, name, email, hash, role, req.user.id]);
    await logAudit({ companyId: req.user.company_id, userId: req.user.id, entityType: 'user', entityId: r.rows[0].id, action: 'create', newValues: r.rows[0] });
    res.status(201).json({ user: r.rows[0] });
  } catch (e) { next(e); }
});

router.put('/:id', requireAuth, requireRole('Admin'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user id' });
    const cur = await query('SELECT * FROM users WHERE id=$1 AND company_id=$2', [id, req.user.company_id]);
    if (!cur.rowCount) return res.status(404).json({ error: 'User not found' });
    const prev = cur.rows[0];
    const name = req.body.name !== undefined ? cleanString(req.body.name, 200) : prev.name;
    const email = req.body.email !== undefined ? cleanString(req.body.email, 255).toLowerCase() : prev.email;
    const role = req.body.role !== undefined ? cleanString(req.body.role, 50) : prev.role;
    const isActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : prev.is_active;
    if (!isNonEmptyString(name, 200)) return res.status(400).json({ error: 'Name is required' });
    if (!isEmail(email)) return res.status(400).json({ error: 'Valid email is required' });
    if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role' });
    if (prev.id === req.user.id && (!isActive || role !== 'Admin')) return res.status(400).json({ error: 'You cannot disable or demote your own admin account' });
    if (email !== prev.email.toLowerCase()) {
      const exists = await query('SELECT id FROM users WHERE company_id=$1 AND lower(email)=$2 AND id<>$3', [req.user.company_id, email, id]);
      if (exists.rowCount > 0) return res.status(409).json({ error: 'Email already in use' });
    }
    let passwordHash = prev.password_hash;
    if (req.body.password) {
      if (String(req.body.password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
      passwordHash = await bcrypt.hash(String(req.body.password), 10);
    }
    const r = await query(
      `UPDATE users SET name=$1,email=$2,role=$3,is_active=$4,password_hash=$5,updated_by=$6,updated_at=NOW() WHERE id=$7 AND company_id=$8
       RETURNING id,company_id,name,email,role,is_active,last_login_at,created_at,updated_at`,
      [name, email, role, isActive, passwordHash, req.user.id, id, req.user.company_id]);
    await logAudit({ companyId: req.user.company_id, userId: req.user.id, entityType: 'user', entityId: id, action: 'update', oldValues: { id: prev.id, name: prev.name, email: prev.email, role: prev.role, is_active: prev.is_active }, newValues: r.rows[0] });
    res.json({ user: r.rows[0] });
  } catch (e) { next(e); }
});

module.exports = router;
