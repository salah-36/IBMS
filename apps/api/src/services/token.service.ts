import jwt, { type Secret, type SignOptions } from "jsonwebtoken";
import { nanoid } from "nanoid";
import bcrypt from "bcryptjs";
import { env } from "../config/env.js";

export type TokenUser = {
  id: string;
  organizationId: string;
  email: string;
  roles: string[];
};

export function signAccessToken(user: TokenUser, sessionId: string) {
  const options: SignOptions = { expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"] };
  return jwt.sign(
    {
      org: user.organizationId,
      email: user.email,
      roles: user.roles,
      sid: sessionId
    },
    env.JWT_ACCESS_SECRET as Secret,
    {
      ...options,
      subject: user.id
    }
  );
}

export function signRefreshToken(user: TokenUser, sessionId: string) {
  const options: SignOptions = { expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"] };
  return jwt.sign({ org: user.organizationId, sid: sessionId, jti: createOpaqueToken() }, env.JWT_REFRESH_SECRET as Secret, {
    ...options,
    subject: user.id
  });
}

export function verifyRefreshToken(token: string) {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as { sub: string; org: string; sid: string; jti?: string; exp?: number };
}

export function getTokenExpiration(token: string) {
  const decoded = jwt.decode(token) as { exp?: number } | null;
  return decoded?.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + env.SESSION_MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
}

export async function hashOpaqueToken(token: string) {
  return bcrypt.hash(token, 12);
}

export async function compareOpaqueToken(token: string, hash?: string | null) {
  return Boolean(hash && (await bcrypt.compare(token, hash)));
}

export function createOpaqueToken() {
  return nanoid(48);
}
