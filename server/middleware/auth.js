const crypto = require('crypto');
const db = require('../db');

const SESSION_COOKIE = 'pern_session';

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function requireAuth(req, res, next) {
  const token = req.cookies[SESSION_COOKIE];

  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const session = await db.oneOrNone(
    `SELECT
       s.id AS session_id,
       a.id AS account_id,
       a.name,
       a.email,
       o.id AS organization_id,
       o.name AS organization_name,
       m.role
     FROM sessions s
     JOIN accounts a ON a.id = s.account_id
     JOIN organization_memberships m
       ON m.organization_id = s.organization_id
      AND m.account_id = s.account_id
     JOIN organizations o ON o.id = m.organization_id
     WHERE s.token_hash = $1
       AND s.expires_at > now()`,
    hashToken(token)
  );

  if (!session) {
    return res.status(401).json({ error: 'Invalid or expired session.' });
  }

  req.auth = session;
  return next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.auth || !allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({ error: 'Insufficient permissions.' });
    }
    return next();
  };
}

module.exports = {
  SESSION_COOKIE,
  hashToken,
  requireAuth,
  requireRole
};
