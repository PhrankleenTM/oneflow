const jwt = require('jsonwebtoken');
const { query } = require('../db');

const ROLES = ['Admin', 'Sales', 'Inventory', 'Purchase', 'Production', 'Finance', 'Viewer'];

async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const result = await query(
      `SELECT id, company_id, name, email, role, is_active, created_at
       FROM users WHERE id = $1`,
      [payload.userId]
    );

    if (result.rowCount === 0 || !result.rows[0].is_active) {
      return res.status(401).json({ error: 'Invalid or inactive user' });
    }

    const u = result.rows[0];
    req.user = u;
    req.auth = { userId: u.id, companyId: u.company_id, role: u.role, email: u.email, name: u.name };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (req.user.role === 'Admin' || allowedRoles.includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({ error: 'Insufficient permissions' });
  };
}

module.exports = { requireAuth, requireRole, ROLES };
