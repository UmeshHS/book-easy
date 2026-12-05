import crypto from 'node:crypto';
import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { businessMembers, businesses, profiles } from '../../db/schema.ts';
import {
  AuthRequest,
  clearSessionCookie,
  createRateLimiter,
  hashPassword,
  isSuperAdminEmail,
  requireAuth,
  resolveOptionalProfile,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
} from '../auth.ts';
import { ensureSeeded } from '../seed.ts';

const router = Router();
const authRateLimit = createRateLimiter(30, 15 * 60 * 1000);

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().trim().email('Please enter a valid email address').max(180),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  phone: z.string().trim().max(32).optional().default(''),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

function sanitizeProfile(p: typeof profiles.$inferSelect) {
  return {
    id: p.id,
    email: p.email,
    fullName: p.fullName,
    phone: p.phone,
    avatarUrl: p.avatarUrl,
    role: p.role,
    emailVerified: p.emailVerified,
    createdAt: p.createdAt,
  };
}

async function getUserBusinesses(profileId: string, role: string) {
  if (role === 'super_admin') {
    const all = await db.select().from(businesses);
    return all.map((b) => ({ ...b, memberRole: 'super_admin' }));
  }

  const rows = await db
    .select({
      business: businesses,
      memberRole: businessMembers.role,
    })
    .from(businessMembers)
    .innerJoin(businesses, eq(businessMembers.businessId, businesses.id))
    .where(eq(businessMembers.profileId, profileId));

  return rows.map((r) => ({ ...r.business, memberRole: r.memberRole }));
}

router.post('/register', authRateLimit, async (req, res) => {
  try {
    await ensureSeeded();
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    }

    const verificationToken = crypto.randomBytes(24).toString('hex');
    // Public signup NEVER grants super_admin; only designated admin email receives it
    const assignedRole = isSuperAdminEmail(email) ? 'super_admin' : 'business_owner';

    const [created] = await db
      .insert(profiles)
      .values({
        authUid: `local_${crypto.randomUUID()}`,
        email,
        passwordHash: hashPassword(parsed.data.password),
        fullName: parsed.data.fullName,
        phone: parsed.data.phone || null,
        role: assignedRole,
        emailVerified: false,
        verificationToken,
      })
      .returning();

    const token = signSessionToken(created.id, created.email);
    setSessionCookie(res, token);
    const userBusinesses = await getUserBusinesses(created.id, created.role);

    return res.status(201).json({
      token,
      profile: sanitizeProfile(created),
      businesses: userBusinesses,
      emailVerificationRequired: true,
    });
  } catch (error) {
    console.error('Register error:', error);
    return res.status(500).json({ error: 'Unable to complete registration right now.' });
  }
});

router.post('/login', authRateLimit, async (req, res) => {
  try {
    await ensureSeeded();
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
    }

    const email = parsed.data.email.toLowerCase();
    const rows = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
    if (rows.length === 0 || !rows[0].passwordHash) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = rows[0];
    if (!verifyPassword(parsed.data.password, user.passwordHash!)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signSessionToken(user.id, user.email);
    setSessionCookie(res, token);
    const userBusinesses = await getUserBusinesses(user.id, user.role);

    return res.json({
      token,
      profile: sanitizeProfile(user),
      businesses: userBusinesses,
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

router.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  return res.json({ ok: true });
});

router.post('/forgot-password', authRateLimit, async (req, res) => {
  try {
    await ensureSeeded();
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    const rows = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
    const resendConfigured = Boolean(process.env.RESEND_API_KEY?.trim());

    if (rows.length > 0) {
      const resetToken = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await db
        .update(profiles)
        .set({ resetToken, resetTokenExpiresAt: expiresAt, updatedAt: new Date() })
        .where(eq(profiles.id, rows[0].id));

      if (resendConfigured) {
        const appUrl = process.env.APP_URL || 'http://localhost:3000';
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL || 'BookEasy <bookings@bookeasy.app>',
            to: [email],
            subject: 'Reset your BookEasy password',
            text: `Reset your password using this link: ${appUrl}/reset-password?token=${resetToken}`,
          }),
        }).catch((e) => console.error('Resend forgot-password failed:', e));
      }
    }

    return res.json({
      ok: true,
      emailDispatched: resendConfigured,
      message: resendConfigured
        ? 'If an account matches this email, a password reset link has been sent.'
        : 'Password reset token generated. Email delivery requires RESEND_API_KEY to be configured on the server.',
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(500).json({ error: 'Unable to process password reset request.' });
  }
});

router.post('/reset-password', authRateLimit, async (req, res) => {
  try {
    const schema = z.object({
      token: z.string().min(10),
      newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request' });
    }

    const rows = await db
      .select()
      .from(profiles)
      .where(eq(profiles.resetToken, parsed.data.token))
      .limit(1);

    if (rows.length === 0 || !rows[0].resetTokenExpiresAt || rows[0].resetTokenExpiresAt < new Date()) {
      return res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    }

    await db
      .update(profiles)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
        resetToken: null,
        resetTokenExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, rows[0].id));

    return res.json({ ok: true, message: 'Password updated successfully. You may now sign in.' });
  } catch (error) {
    console.error('Reset password error:', error);
    return res.status(500).json({ error: 'Unable to reset password.' });
  }
});

router.post('/verify-email', requireAuth, async (req: AuthRequest, res) => {
  try {
    const token = String(req.body?.token || '').trim();
    if (!req.profile) return res.status(401).json({ error: 'Unauthorized' });

    if (token && req.profile.verificationToken && token !== req.profile.verificationToken) {
      return res.status(400).json({ error: 'Invalid verification token.' });
    }

    const [updated] = await db
      .update(profiles)
      .set({ emailVerified: true, verificationToken: null, updatedAt: new Date() })
      .where(eq(profiles.id, req.profile.id))
      .returning();

    return res.json({ profile: sanitizeProfile(updated) });
  } catch (error) {
    console.error('Verify email error:', error);
    return res.status(500).json({ error: 'Failed to verify email.' });
  }
});

router.get('/session', async (req, res) => {
  try {
    const profile = await resolveOptionalProfile(req);
    if (!profile) {
      return res.json({ authenticated: false, profile: null, businesses: [] });
    }
    await ensureSeeded();
    const userBusinesses = await getUserBusinesses(profile.id, profile.role);
    return res.json({
      authenticated: true,
      profile: sanitizeProfile(profile),
      businesses: userBusinesses,
    });
  } catch (error) {
    console.error('Fetch /session error:', error);
    return res.status(500).json({ error: 'Failed to inspect session.' });
  }
});

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    if (!req.profile) return res.status(401).json({ error: 'Unauthorized' });
    const userBusinesses = await getUserBusinesses(req.profile.id, req.profile.role);
    return res.json({
      profile: sanitizeProfile(req.profile),
      businesses: userBusinesses,
    });
  } catch (error) {
    console.error('Fetch /me error:', error);
    return res.status(500).json({ error: 'Failed to load user session.' });
  }
});

router.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.profile) return res.status(401).json({ error: 'Unauthorized' });
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      phone: z.string().trim().max(32).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
    }

    const [updated] = await db
      .update(profiles)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone || null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, req.profile.id))
      .returning();

    return res.json({ profile: sanitizeProfile(updated) });
  } catch (error) {
    console.error('Profile update error:', error);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
});

export default router;
