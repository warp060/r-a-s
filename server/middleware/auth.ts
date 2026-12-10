import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import jwt from 'jsonwebtoken';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { db } from '../../src/db/index.ts';
import { restaurants, roles, users } from '../../src/db/schema.ts';
import { ensureSeedData } from '../../src/db/seed.ts';
import type { UserRole } from '../../src/utils/orderMath.ts';
import { getJwtSecret } from '../utils/crypto.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string | null;
  email: string;
  name: string;
  role: UserRole;
  restaurantId: number;
  restaurantName: string;
  restaurantSlug: string;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

interface JwtPayload {
  userId: number;
  email: string;
  role: UserRole;
  restaurantId: number;
}

export function issueJwtToken(user: {
  id: number;
  email: string;
  role: UserRole;
  restaurantId: number;
}): string {
  const payload: JwtPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    restaurantId: user.restaurantId,
  };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '12h' });
}

async function hydrateUserById(userId: number): Promise<AuthenticatedUser | null> {
  const rows = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      name: users.name,
      isActive: users.isActive,
      roleName: roles.name,
      restaurantId: restaurants.id,
      restaurantName: restaurants.name,
      restaurantSlug: restaurants.slug,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .innerJoin(restaurants, eq(users.restaurantId, restaurants.id))
    .where(eq(users.id, userId))
    .limit(1);

  if (rows.length === 0 || !rows[0].isActive) {
    return null;
  }

  const r = rows[0];
  return {
    id: r.id,
    uid: r.uid,
    email: r.email,
    name: r.name,
    role: r.roleName as UserRole,
    restaurantId: r.restaurantId,
    restaurantName: r.restaurantName,
    restaurantSlug: r.restaurantSlug,
  };
}

async function upsertFirebaseUser(
  uid: string,
  email: string,
  name: string,
): Promise<AuthenticatedUser> {
  const defaultRestaurantId = await ensureSeedData();

  const existingByUid = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  if (existingByUid.length > 0) {
    const hydrated = await hydrateUserById(existingByUid[0].id);
    if (hydrated) return hydrated;
  }

  const existingByEmail = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existingByEmail.length > 0) {
    await db
      .update(users)
      .set({ uid, name, updatedAt: new Date() })
      .where(eq(users.id, existingByEmail[0].id));
    const hydrated = await hydrateUserById(existingByEmail[0].id);
    if (hydrated) return hydrated;
  }

  const superAdminRole = await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.name, 'super_admin'))
    .limit(1);

  const [created] = await db
    .insert(users)
    .values({
      uid,
      email,
      name: name || email.split('@')[0],
      restaurantId: defaultRestaurantId,
      roleId: superAdminRole[0].id,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email, name: name || email.split('@')[0], updatedAt: new Date() },
    })
    .returning();

  const hydrated = await hydrateUserById(created.id);
  if (!hydrated) {
    throw new Error('Failed to load authenticated user profile.');
  }
  return hydrated;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  // 1. Try server-issued JWT first (fast local verification)
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as JwtPayload;
    if (decoded && typeof decoded.userId === 'number') {
      const user = await hydrateUserById(decoded.userId);
      if (!user) {
        res.status(401).json({ error: 'Account is inactive or not found.' });
        return;
      }
      req.authUser = user;
      next();
      return;
    }
  } catch {
    // Fall through to Firebase ID token verification
  }

  // 2. Verify Firebase Auth ID token cryptographically
  try {
    const decodedFirebase = await adminAuth.verifyIdToken(token);
    const email = decodedFirebase.email ?? `${decodedFirebase.uid}@smartdine.local`;
    const name = decodedFirebase.name ?? email.split('@')[0];
    req.authUser = await upsertFirebaseUser(decodedFirebase.uid, email, name);
    next();
    return;
  } catch (error) {
    console.error('Token verification failed:', error);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}
