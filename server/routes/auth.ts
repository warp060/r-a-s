import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  restaurants,
  roles,
  staffAssignments,
  users,
} from '../../src/db/schema.ts';
import { ensureSeedData } from '../../src/db/seed.ts';
import type { UserRole } from '../../src/utils/orderMath.ts';
import {
  issueJwtToken,
  requireAuth,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';

export const authRouter = Router();

authRouter.get('/status', async (_req, res) => {
  try {
    const restaurantId = await ensureSeedData();
    const adminRoles = await db
      .select({ id: roles.id })
      .from(roles)
      .where(inArray(roles.name, ['super_admin', 'restaurant_admin']));

    const adminRoleIds = adminRoles.map((r) => r.id);
    const existingPasswordAdmins =
      adminRoleIds.length > 0
        ? await db
            .select({ id: users.id, passwordHash: users.passwordHash })
            .from(users)
            .where(
              and(
                eq(users.restaurantId, restaurantId),
                inArray(users.roleId, adminRoleIds),
              ),
            )
        : [];

    const hasClaimedAdmin = existingPasswordAdmins.some((u) => Boolean(u.passwordHash));
    const hasBootstrapPasscode = Boolean(process.env['ADMIN_BOOTSTRAP_PASSCODE']?.trim());

    res.json({
      hasClaimedAdmin,
      hasBootstrapPasscode,
      defaultRestaurantSlug: 'ember-oak-bistro',
    });
  } catch (error) {
    console.error('Auth status check failed:', error);
    res.status(500).json({ error: 'Unable to verify workspace auth status.' });
  }
});

authRouter.post('/bootstrap-admin', async (req, res) => {
  try {
    const restaurantId = await ensureSeedData();
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const bootstrapPasscode = String(req.body?.passcode ?? '').trim();

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Please enter a valid full name (at least 2 characters).' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const envPasscode = process.env['ADMIN_BOOTSTRAP_PASSCODE']?.trim();
    if (envPasscode && bootstrapPasscode !== envPasscode) {
      res.status(403).json({ error: 'Invalid admin setup passcode.' });
      return;
    }

    const adminRoles = await db
      .select()
      .from(roles)
      .where(inArray(roles.name, ['super_admin', 'restaurant_admin']));
    const superAdminRole = adminRoles.find((r) => r.name === 'super_admin');
    if (!superAdminRole) {
      res.status(500).json({ error: 'Roles not initialized.' });
      return;
    }

    const existingAdmins = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(
        and(
          eq(users.restaurantId, restaurantId),
          inArray(
            users.roleId,
            adminRoles.map((r) => r.id),
          ),
        ),
      );

    if (!envPasscode && existingAdmins.some((a) => Boolean(a.passwordHash))) {
      res.status(409).json({
        error: 'An administrator account has already been claimed. Please sign in instead.',
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [created] = await db
      .insert(users)
      .values({
        restaurantId,
        roleId: superAdminRole.id,
        name,
        email,
        passwordHash,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { name, passwordHash, roleId: superAdminRole.id, isActive: true, updatedAt: new Date() },
      })
      .returning();

    const [rest] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, restaurantId))
      .limit(1);

    const token = issueJwtToken({
      id: created.id,
      email: created.email,
      role: 'super_admin',
      restaurantId,
    });

    res.status(201).json({
      token,
      user: {
        id: created.id,
        email: created.email,
        name: created.name,
        role: 'super_admin',
        restaurantId,
        restaurantName: rest.name,
        restaurantSlug: rest.slug,
      },
    });
  } catch (error) {
    console.error('Bootstrap admin failed:', error);
    res.status(500).json({ error: 'Failed to claim administrator account.' });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    await ensureSeedData();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        passwordHash: users.passwordHash,
        isActive: users.isActive,
        roleName: roles.name,
        restaurantId: restaurants.id,
        restaurantName: restaurants.name,
        restaurantSlug: restaurants.slug,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .innerJoin(restaurants, eq(users.restaurantId, restaurants.id))
      .where(eq(users.email, email))
      .limit(1);

    const userRow = rows[0];
    if (!userRow || !userRow.passwordHash || !userRow.isActive) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const valid = await bcrypt.compare(password, userRow.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const role = userRow.roleName as UserRole;
    const token = issueJwtToken({
      id: userRow.id,
      email: userRow.email,
      role,
      restaurantId: userRow.restaurantId,
    });

    res.json({
      token,
      user: {
        id: userRow.id,
        email: userRow.email,
        name: userRow.name,
        role,
        restaurantId: userRow.restaurantId,
        restaurantName: userRow.restaurantName,
        restaurantSlug: userRow.restaurantSlug,
      },
    });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

authRouter.get('/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

authRouter.get(
  '/staff',
  requireAuth,
  requireRole('super_admin', 'restaurant_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const team = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          isActive: users.isActive,
          role: roles.name,
          createdAt: users.createdAt,
        })
        .from(users)
        .innerJoin(roles, eq(users.roleId, roles.id))
        .where(eq(users.restaurantId, restaurantId));

      const assignments = await db
        .select()
        .from(staffAssignments)
        .where(eq(staffAssignments.restaurantId, restaurantId));

      res.json({ staff: team, assignments });
    } catch (error) {
      console.error('Fetch staff failed:', error);
      res.status(500).json({ error: 'Failed to load staff accounts.' });
    }
  },
);

authRouter.post(
  '/staff',
  requireAuth,
  requireRole('super_admin', 'restaurant_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const name = String(req.body?.name ?? '').trim();
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      const roleName = String(req.body?.role ?? 'restaurant_staff') as UserRole;

      const allowedCreatable: UserRole[] = [
        'restaurant_admin',
        'kitchen_staff',
        'restaurant_staff',
      ];
      if (!allowedCreatable.includes(roleName)) {
        res.status(400).json({ error: 'Invalid staff role selected.' });
        return;
      }
      if (!name || !email || password.length < 8) {
        res.status(400).json({
          error: 'Name, valid email, and a password of at least 8 characters are required.',
        });
        return;
      }

      const [roleRow] = await db
        .select()
        .from(roles)
        .where(eq(roles.name, roleName))
        .limit(1);
      if (!roleRow) {
        res.status(400).json({ error: 'Role does not exist.' });
        return;
      }

      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (existing.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const [created] = await db
        .insert(users)
        .values({
          restaurantId,
          roleId: roleRow.id,
          name,
          email,
          passwordHash,
          isActive: true,
        })
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
          isActive: users.isActive,
          createdAt: users.createdAt,
        });

      res.status(201).json({
        staffMember: {
          ...created,
          role: roleName,
        },
      });
    } catch (error) {
      console.error('Create staff failed:', error);
      res.status(500).json({ error: 'Failed to create staff member.' });
    }
  },
);

authRouter.post(
  '/staff/assignments',
  requireAuth,
  requireRole('super_admin', 'restaurant_admin'),
  async (req: AuthRequest, res) => {
    try {
      const restaurantId = req.authUser!.restaurantId;
      const userId = Number(req.body?.userId);
      const tableId = Number(req.body?.tableId);
      const shiftLabel = String(req.body?.shiftLabel ?? 'Main Shift').trim();

      if (!Number.isInteger(userId) || !Number.isInteger(tableId)) {
        res.status(400).json({ error: 'Valid staff member and table are required.' });
        return;
      }

      await db
        .delete(staffAssignments)
        .where(
          and(
            eq(staffAssignments.restaurantId, restaurantId),
            eq(staffAssignments.tableId, tableId),
          ),
        );

      const [assignment] = await db
        .insert(staffAssignments)
        .values({
          restaurantId,
          userId,
          tableId,
          shiftLabel,
          isActive: true,
        })
        .returning();

      res.status(201).json({ assignment });
    } catch (error) {
      console.error('Assign staff failed:', error);
      res.status(500).json({ error: 'Failed to assign staff to table.' });
    }
  },
);
