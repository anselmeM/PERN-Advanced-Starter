const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const db = require('../db');
const { SESSION_COOKIE, hashToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(254).transform(value => value.toLowerCase()),
  password: z.string().min(12).max(128),
  organizationName: z.string().trim().min(2).max(120)
});

const loginSchema = z.object({
  email: z.email().max(254).transform(value => value.toLowerCase()),
  password: z.string().min(1).max(128)
});

function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/'
  });
}

async function createSession(t, accountId, organizationId) {
  const token = crypto.randomBytes(32).toString('base64url');

  await t.none(
    `INSERT INTO sessions (account_id, organization_id, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + interval '7 days')`,
    [accountId, organizationId, hashToken(token)]
  );

  return token;
}

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'Invalid registration details.', fields: parsed.error.flatten() });
  }

  const input = parsed.data;
  const passwordHash = await bcrypt.hash(input.password, 12);

  try {
    const result = await db.tx(async t => {
      const account = await t.one(
        `INSERT INTO accounts (email, name, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id, email, name`,
        [input.email, input.name, passwordHash]
      );
      const organization = await t.one(
        `INSERT INTO organizations (name, slug)
         VALUES ($1, $2)
         RETURNING id, name`,
        [input.organizationName, `workspace-${crypto.randomUUID()}`]
      );
      await t.none(
        `INSERT INTO organization_memberships (organization_id, account_id, role)
         VALUES ($1, $2, 'owner')`,
        [organization.id, account.id]
      );
      const token = await createSession(t, account.id, organization.id);
      return { account, organization, token };
    });

    setSessionCookie(res, result.token);
    return res.status(201).json({
      account: result.account,
      organization: { ...result.organization, role: 'owner' }
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }
    throw error;
  }
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'Invalid login details.' });
  }

  const account = await db.oneOrNone(
    'SELECT id, email, name, password_hash FROM accounts WHERE lower(email) = $1',
    parsed.data.email
  );
  const passwordMatches = account
    ? await bcrypt.compare(parsed.data.password, account.password_hash)
    : false;

  if (!account || !passwordMatches) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const membership = await db.oneOrNone(
    `SELECT m.organization_id, m.role, o.name AS organization_name
     FROM organization_memberships m
     JOIN organizations o ON o.id = m.organization_id
     WHERE m.account_id = $1
     ORDER BY m.created_at
     LIMIT 1`,
    account.id
  );

  if (!membership) {
    return res.status(403).json({ error: 'This account is not attached to a workspace.' });
  }

  const token = await db.tx(t => createSession(t, account.id, membership.organization_id));
  setSessionCookie(res, token);

  return res.json({
    account: { id: account.id, email: account.email, name: account.name },
    organization: {
      id: membership.organization_id,
      name: membership.organization_name,
      role: membership.role
    }
  });
});

router.post('/logout', requireAuth, async (req, res) => {
  const token = req.cookies[SESSION_COOKIE];
  await db.none('DELETE FROM sessions WHERE token_hash = $1', hashToken(token));
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  return res.status(204).send();
});

router.get('/me', requireAuth, async (req, res) => {
  const organizations = await db.any(
    `SELECT o.id, o.name, m.role
     FROM organization_memberships m
     JOIN organizations o ON o.id = m.organization_id
     WHERE m.account_id = $1
     ORDER BY o.created_at`,
    req.auth.account_id
  );

  return res.json({
    account: {
      id: req.auth.account_id,
      email: req.auth.email,
      name: req.auth.name
    },
    organization: {
      id: req.auth.organization_id,
      name: req.auth.organization_name,
      role: req.auth.role
    },
    organizations
  });
});

router.patch('/workspace/:organizationId', requireAuth, async (req, res) => {
  const membership = await db.oneOrNone(
    `SELECT m.organization_id, m.role, o.name
     FROM organization_memberships m
     JOIN organizations o ON o.id = m.organization_id
     WHERE m.account_id = $1 AND m.organization_id = $2::uuid`,
    [req.auth.account_id, req.params.organizationId]
  );

  if (!membership) {
    return res.status(404).json({ error: 'Workspace not found.' });
  }

  await db.none(
    'UPDATE sessions SET organization_id = $1 WHERE token_hash = $2',
    [membership.organization_id, hashToken(req.cookies[SESSION_COOKIE])]
  );

  return res.json({
    organization: {
      id: membership.organization_id,
      name: membership.name,
      role: membership.role
    }
  });
});

module.exports = router;
