const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { query } = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { cleanString } = require('../utils/validate');
const { logAudit } = require('../utils/audit');

const router = express.Router();
const defaultUploadDir = process.env.VERCEL ? '/tmp/uploads' : 'uploads';
const uploadDir = path.resolve(process.env.UPLOAD_DIR || defaultUploadDir);
try { if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true }); }
catch (_) { const fallback = '/tmp/uploads'; if (uploadDir !== fallback) { try { fs.mkdirSync(fallback, { recursive: true }); } catch {} } }

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    cb(null, `company-logo-${Date.now()}${ext}`);
  }
});
const upload = multer({
  storage, limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(png|jpeg|jpg|webp|svg\+xml)$/.test(file.mimetype)) return cb(null, true);
    cb(new Error('Logo must be an image file'));
  }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const r = await query('SELECT * FROM company_settings WHERE id = $1', [req.user.company_id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Company not found' });
    res.json({ company: r.rows[0] });
  } catch (e) { next(e); }
});

router.put('/', requireAuth, requireRole('Admin'), upload.single('logo'), async (req, res, next) => {
  try {
    const cur = await query('SELECT * FROM company_settings WHERE id = $1', [req.user.company_id]);
    if (!cur.rowCount) return res.status(404).json({ error: 'Company not found' });
    const p = cur.rows[0]; const b = req.body;
    const has = k => Object.prototype.hasOwnProperty.call(b, k);
    const name = has('name') ? (cleanString(b.name, 200) || p.name) : p.name;
    const tax = has('tax_rate') && b.tax_rate !== '' ? Number(b.tax_rate) : (has('tax_rate') ? Number(p.tax_rate) : Number(p.tax_rate));
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) return res.status(400).json({ error: 'Tax rate must be between 0 and 100' });
    const logoPath = req.file ? `/uploads/${req.file.filename}` : p.logo_path;
    const currency = (has('currency') ? cleanString(b.currency,10) : p.currency || 'USD').toUpperCase();
    if(!/^[A-Z]{3}$/.test(currency)) return res.status(400).json({ error: 'Currency must be a valid 3-letter code' });
    const quoteValidityDays = has('quote_validity_days') && b.quote_validity_days !== '' ? parseInt(b.quote_validity_days,10) : Number(p.quote_validity_days ?? 30);
    if(!Number.isFinite(quoteValidityDays) || quoteValidityDays < 0 || quoteValidityDays > 3650) return res.status(400).json({ error: 'Quote validity days must be between 0 and 3650' });
    const invoiceDueDays = has('invoice_due_days') && b.invoice_due_days !== '' ? parseInt(b.invoice_due_days,10) : Number(p.invoice_due_days ?? 30);
    if(!Number.isFinite(invoiceDueDays) || invoiceDueDays < 0 || invoiceDueDays > 3650) return res.status(400).json({ error: 'Invoice due days must be between 0 and 3650' });
    const r = await query(
      `UPDATE company_settings SET name=$1, legal_name=$2, address=$3, billing_address=$4, shipping_address=$5, currency=$6, tax_rate=$7, logo_path=$8, email_from=$9, email_reply_to=$10, timezone=$11, fiscal_year_start_month=$12, quote_validity_days=$13, invoice_due_days=$14, updated_at=NOW() WHERE id=$15 RETURNING *`,
      [name, has('legal_name')?cleanString(b.legal_name,255):p.legal_name, has('address')?cleanString(b.address,1000):p.address, has('billing_address')?cleanString(b.billing_address,1000):p.billing_address, has('shipping_address')?cleanString(b.shipping_address,1000):p.shipping_address, currency, tax, logoPath, has('email_from')?cleanString(b.email_from,255):p.email_from, has('email_reply_to')?cleanString(b.email_reply_to,255):p.email_reply_to, has('timezone')?(cleanString(b.timezone,100)||p.timezone||'UTC'):(p.timezone||'UTC'), Math.min(12,Math.max(1,parseInt((has('fiscal_year_start_month')?b.fiscal_year_start_month:p.fiscal_year_start_month)||1,10))), quoteValidityDays, invoiceDueDays, req.user.company_id]
    );
    await logAudit({ companyId: req.user.company_id, userId: req.user.id, entityType: 'company_settings', entityId: req.user.company_id, action: 'update', oldValues: p, newValues: r.rows[0] });
    res.json({ company: r.rows[0] });
  } catch (e) { next(e); }
});

module.exports = router;
