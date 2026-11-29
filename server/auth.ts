import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface AuthenticatedRequest extends Request {
  uid?: string;
  userEmail?: string;
}

export interface DecodedTokenResult {
  uid: string;
  email?: string;
  email_verified?: boolean;
  signInProvider?: string;
}

export type TokenVerifier = (token: string) => Promise<DecodedTokenResult>;

function loadProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('Missing firebase-applet-config.json for Firebase token verification.');
  }
  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = JSON.parse(raw) as { projectId?: string };
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is missing or unprovisioned in firebase-applet-config.json.');
  }
  return parsed.projectId;
}

function getAdminAuth() {
  const projectId = loadProjectId();
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

export const defaultTokenVerifier: TokenVerifier = async (token: string) => {
  const decoded = await getAdminAuth().verifyIdToken(token);
  return {
    uid: decoded.uid,
    email: decoded.email,
    email_verified: decoded.email_verified,
    signInProvider: decoded.firebase?.sign_in_provider,
  };
};

export function createAuthMiddleware(verifyToken: TokenVerifier = defaultTokenVerifier) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'Authentication required. Please sign in to access AI study tools.',
        });
        return;
      }

      const idToken = authHeader.slice('Bearer '.length).trim();
      if (!idToken) {
        res.status(401).json({ error: 'Missing bearer token.' });
        return;
      }

      const decoded = await verifyToken(idToken);
      if (!decoded?.uid) {
        res.status(401).json({ error: 'Invalid authentication token.' });
        return;
      }

      if (decoded.signInProvider === 'anonymous' || !decoded.email) {
        res.status(403).json({ error: 'A registered email account is required.' });
        return;
      }

      // Ownership check: reject any attempt to act on another user's ID
      const claimedUserId =
        (typeof req.body?.userId === 'string' && req.body.userId) ||
        (typeof req.params?.userId === 'string' && req.params.userId) ||
        (typeof req.query?.userId === 'string' && req.query.userId) ||
        null;

      if (claimedUserId && claimedUserId !== decoded.uid) {
        res.status(403).json({
          error: 'Forbidden: You do not have permission to access another user’s study data.',
        });
        return;
      }

      req.uid = decoded.uid;
      req.userEmail = decoded.email;
      next();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Token verification failed';
      res.status(401).json({
        error: 'Session expired or unauthorized. Please sign in again.',
        details: process.env.NODE_ENV === 'development' ? message : undefined,
      });
    }
  };
}

export const requireAuth = createAuthMiddleware();
