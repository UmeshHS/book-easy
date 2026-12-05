import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { businessMembers, businesses, profiles } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

// Runtime-only session signing secret (reads process.env or uses ephemeral CSPRNG key)
const SESSION_SECRET = process.env.AUTH_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Designated Super Admin email (never granted via public signup)
const SUPER_ADMIN_EMAILS = new Set(
  [process.env.SUPER_ADMIN_EMAIL, 'uhs260066@gmail.com']
    .filter((v): v is string => Boolean(v && v.trim()))
    .map((e) => e.trim().toLowerCase())
);

export function isSuperAdminEmail(email: string): boolean {
  return SUPER_ADMIN_EMAILS.has(email.trim().toLowerCase());
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

interface SessionPayload {
  profileId: string;
  email: string;
  exp: number;
}

export function signSessionToken(profileId: string, email: string): string {
  const payload: SessionPayload = {
    profileId,
    email,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `bk.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('bk.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.profileId || !payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export type AuthenticatedProfile = typeof profiles.$inferSelect;

export interface AuthRequest extends Request {
  profile?: AuthenticatedProfile;
  businessMember?: typeof businessMembers.$inferSelect;
}

export async function upsertFirebaseProfile(uid: string, email: string, name?: string, avatarUrl?: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const desiredRole = isSuperAdminEmail(normalizedEmail) ? 'super_admin' : 'business_owner';

  // Check if profile exists by email first (handles linking email/password & Google sign-in)
  const existingByEmail = await db
    .select()
    .from(profiles)
    .where(eq(profiles.email, normalizedEmail))
    .limit(1);

  if (existingByEmail.length > 0) {
    const current = existingByEmail[0];
    const [updated] = await db
      .update(profiles)
      .set({
        authUid: uid,
        emailVerified: true,
        avatarUrl: avatarUrl || current.avatarUrl,
        role: isSuperAdminEmail(normalizedEmail) ? 'super_admin' : current.role,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, current.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(profiles)
    .values({
      authUid: uid,
      email: normalizedEmail,
      fullName: name?.trim() || normalizedEmail.split('@')[0],
      avatarUrl: avatarUrl || null,
      emailVerified: true,
      role: desiredRole,
    })
    .onConflictDoUpdate({
      target: profiles.authUid,
      set: {
        email: normalizedEmail,
        emailVerified: true,
        updatedAt: new Date(),
      },
    })
    .returning();

  return created;
}

export const SESSION_COOKIE_NAME = 'bookeasy_session';

export function setSessionCookie(res: Response, token: string) {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response) {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getCookieToken(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === SESSION_COOKIE_NAME) {
      try {
        return decodeURIComponent(v.join('=')).trim() || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function resolveOptionalProfile(req: Request): Promise<AuthenticatedProfile | null> {
  const authHeader = req.headers.authorization;
  let token: string | null = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim() || null;
  } else {
    token = getCookieToken(req);
  }
  if (!token) return null;

  try {
    if (token.startsWith('bk.')) {
      const payload = verifySessionToken(token);
      if (!payload) return null;
      const rows = await db
        .select()
        .from(profiles)
        .where(eq(profiles.id, payload.profileId))
        .limit(1);
      return rows[0] ?? null;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) return null;
    return await upsertFirebaseProfile(
      decoded.uid,
      decoded.email,
      decoded.name,
      decoded.picture
    );
  } catch {
    return null;
  }
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  let token: string | null = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim() || null;
  } else {
    token = getCookieToken(req);
  }

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    // 1. Check BookEasy signed session token
    if (token.startsWith('bk.')) {
      const payload = verifySessionToken(token);
      if (!payload) {
        return res.status(401).json({ error: 'Session expired or invalid' });
      }
      const rows = await db
        .select()
        .from(profiles)
        .where(eq(profiles.id, payload.profileId))
        .limit(1);

      if (rows.length === 0) {
        return res.status(401).json({ error: 'Account not found' });
      }
      req.profile = rows[0];
      return next();
    }

    // 2. Verify Firebase ID Token
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) {
      return res.status(401).json({ error: 'Firebase token missing email claim' });
    }
    const profile = await upsertFirebaseProfile(
      decoded.uid,
      decoded.email,
      decoded.name,
      decoded.picture
    );
    req.profile = profile;
    return next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};

export const requireSuperAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.profile || req.profile.role !== 'super_admin') {
    return res.status(403).json({ error: 'Super Admin privileges required' });
  }
  return next();
};

export const requireBusinessAccess = (allowedRoles?: string[]) => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.profile) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const businessId = req.params.businessId;
      if (!businessId || !/^[0-9a-f-]{36}$/i.test(businessId)) {
        return res.status(400).json({ error: 'Invalid business ID' });
      }

      const [biz] = await db
        .select()
        .from(businesses)
        .where(eq(businesses.id, businessId))
        .limit(1);

      if (!biz) {
        return res.status(404).json({ error: 'Business not found' });
      }

      if (req.profile.role === 'super_admin') {
        return next();
      }

      if (biz.status === 'suspended') {
        return res.status(403).json({ error: 'This business account is currently suspended. Contact support.' });
      }

      const [member] = await db
        .select()
        .from(businessMembers)
        .where(
          and(
            eq(businessMembers.businessId, businessId),
            eq(businessMembers.profileId, req.profile.id),
            eq(businessMembers.isActive, true)
          )
        )
        .limit(1);

      if (!member) {
        return res.status(403).json({ error: 'Access denied to this business workspace' });
      }

      if (allowedRoles && !allowedRoles.includes(member.role)) {
        return res.status(403).json({ error: 'Insufficient role permissions for this action' });
      }

      req.businessMember = member;
      return next();
    } catch (error) {
      console.error('Business access verification failed:', error);
      return res.status(500).json({ error: 'Failed to verify workspace permissions' });
    }
  };
};

// Sliding-window in-memory rate limiter for public booking & auth routes
const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
    const key = `${req.baseUrl}:${req.path}:${ip}`;
    const now = Date.now();
    const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    return next();
  };
}
