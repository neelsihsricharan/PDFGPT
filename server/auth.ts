import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import type { AppDatabase, UserRow } from './db.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  return process.env.JWT_SECRET || process.env.SECRET_KEY || EPHEMERAL_FALLBACK_SECRET;
}

export const SESSION_COOKIE_NAME = 'notesphere_session';

export interface AuthTokenPayload {
  sub: number;
  email: string;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthTokenPayload;
  authMethod?: 'bearer' | 'cookie';
}

export function hashPassword(plainPassword: string): string {
  return bcrypt.hashSync(plainPassword, 10);
}

export function verifyPassword(plainPassword: string, passwordHash: string): boolean {
  return bcrypt.compareSync(plainPassword, passwordHash);
}

export function signAccessToken(user: Pick<UserRow, 'id' | 'email' | 'name'>): string {
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
  };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '7d' });
}

export function verifyAccessToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, getJwtSecret()) as unknown as {
    sub: number | string;
    email: string;
    name: string;
  };
  return {
    sub: Number(decoded.sub),
    email: String(decoded.email),
    name: String(decoded.name),
  };
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '')
      .toLowerCase()
      .includes('https');

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'Max-Age=604800',
  ];

  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '')
      .toLowerCase()
      .includes('https');

  const parts = [`${SESSION_COOKIE_NAME}=`, 'HttpOnly', 'Path=/', 'Max-Age=0'];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isMutatingMethod(method: string): boolean {
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase());
}

function hasValidCsrfOriginOrHeader(req: Request): boolean {
  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith.toLowerCase() === 'xmlhttprequest') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (typeof origin === 'string' && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host.split(',')[0].trim();
    } catch {
      return false;
    }
  }
  return false;
}

export function createAuthMiddleware(db: AppDatabase) {
  return function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): void {
    let token: string | undefined;
    let authMethod: 'bearer' | 'cookie' | undefined;

    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
      authMethod = 'bearer';
    } else {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies[SESSION_COOKIE_NAME]) {
        token = cookies[SESSION_COOKIE_NAME];
        authMethod = 'cookie';
      }
    }

    if (!token || !authMethod) {
      res.status(401).json({ detail: 'Authentication required' });
      return;
    }

    if (authMethod === 'cookie' && isMutatingMethod(req.method)) {
      if (!hasValidCsrfOriginOrHeader(req)) {
        res.status(403).json({ detail: 'CSRF verification failed' });
        return;
      }
    }

    try {
      const payload = verifyAccessToken(token);
      const user = db.sqlite
        .prepare('SELECT id, name, email FROM users WHERE id = ?')
        .get(payload.sub) as Pick<UserRow, 'id' | 'name' | 'email'> | undefined;

      if (!user) {
        res.status(401).json({ detail: 'User account not found' });
        return;
      }

      req.user = {
        sub: user.id,
        email: user.email,
        name: user.name,
      };
      req.authMethod = authMethod;
      next();
    } catch {
      res.status(401).json({ detail: 'Invalid or expired authentication token' });
    }
  };
}
