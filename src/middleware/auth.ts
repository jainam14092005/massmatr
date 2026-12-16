import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { messMembers, profiles } from '../db/schema.ts';
import type { MessRole } from '../../packages/shared-types/index.ts';

export interface AuthenticatedProfile {
  id: string;
  firebaseUid: string;
  fullName: string;
  email: string;
  phone: string | null;
  preferredLanguage: string;
  platformRole: string;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  profile?: AuthenticatedProfile;
  tenantMembership?: {
    id: string;
    messId: string;
    branchId: string | null;
    role: string;
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;

    const email = decoded.email ?? `${decoded.uid}@messmate.local`;
    const fullName =
      typeof decoded.name === 'string' && decoded.name.trim().length > 0
        ? decoded.name.trim()
        : email.split('@')[0];

    const [profile] = await db
      .insert(profiles)
      .values({
        firebaseUid: decoded.uid,
        email,
        fullName,
        avatarUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
      })
      .onConflictDoUpdate({
        target: profiles.firebaseUid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning({
        id: profiles.id,
        firebaseUid: profiles.firebaseUid,
        fullName: profiles.fullName,
        email: profiles.email,
        phone: profiles.phone,
        preferredLanguage: profiles.preferredLanguage,
        platformRole: profiles.platformRole,
      });

    req.profile = profile;
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requireSuperAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.profile || req.profile.platformRole !== 'super_admin') {
    res.status(403).json({ error: 'Forbidden: Super Admin privileges required' });
    return;
  }
  next();
};

export const requireMessRole = (allowedRoles: MessRole[]) => {
  return async (
    req: AuthRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const messId =
        (req.params['messId'] as string | undefined) ||
        (req.query['messId'] as string | undefined) ||
        (typeof req.body?.messId === 'string' ? req.body.messId : undefined);

      if (!messId) {
        res.status(400).json({ error: 'messId is required for tenant-scoped access' });
        return;
      }

      if (!req.profile) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const memberships = await db
        .select({
          id: messMembers.id,
          messId: messMembers.messId,
          branchId: messMembers.branchId,
          role: messMembers.role,
        })
        .from(messMembers)
        .where(
          and(
            eq(messMembers.messId, messId),
            eq(messMembers.profileId, req.profile.id),
            eq(messMembers.isActive, true),
          ),
        );

      const matched = memberships.find((m) =>
        allowedRoles.includes(m.role as MessRole),
      );

      if (!matched) {
        res.status(403).json({
          error: 'Forbidden: You do not have permission for this mess tenant',
        });
        return;
      }

      req.tenantMembership = matched;
      next();
    } catch (error) {
      console.error('Tenant role verification error:', error);
      res.status(500).json({ error: 'Unable to verify tenant permissions' });
    }
  };
};
