import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AuditActivityModel } from '../models/AuditActivity.js';
import { type PublicUser, UserModel, type UserRole } from '../models/User.js';
import { ConflictError, NotFoundError, UnauthorizedError } from '../utils/errors.js';

const BCRYPT_ROUNDS = 12;

export interface AccessTokenClaims {
  sub: string;
  email: string;
  role: UserRole;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  organization?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthResponse {
  user: PublicUser;
  token: string;
}

export function signAccessToken(user: PublicUser): string {
  const payload: AccessTokenClaims = {
    sub: user.id,
    email: user.email,
    role: user.role
  };

  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as SignOptions['expiresIn'],
    issuer: 'lexisearch',
    audience: 'lexisearch-api'
  });
}

export function verifyAccessToken(token: string): AccessTokenClaims {
  try {
    const decoded = jwt.verify(token, env.jwtSecret, {
      issuer: 'lexisearch',
      audience: 'lexisearch-api'
    });

    if (
      typeof decoded === 'string' ||
      !decoded.sub ||
      typeof decoded.email !== 'string' ||
      (decoded.role !== 'researcher' && decoded.role !== 'admin')
    ) {
      throw new UnauthorizedError('Invalid authentication token');
    }

    return {
      sub: decoded.sub,
      email: decoded.email,
      role: decoded.role
    };
  } catch {
    throw new UnauthorizedError('Invalid or expired authentication token');
  }
}

export async function registerUser(input: RegisterInput): Promise<AuthResponse> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await UserModel.findOne({ email: normalizedEmail }).lean();
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const userDoc = await UserModel.create({
    name: input.name.trim(),
    email: normalizedEmail,
    passwordHash,
    organization: input.organization?.trim() || undefined,
    lastLoginAt: new Date()
  });

  await AuditActivityModel.create({
    userId: userDoc._id,
    actionType: 'auth.register',
    summary: 'Created LexiSearch researcher account'
  });

  const user = userDoc.toPublicJSON();
  return {
    user,
    token: signAccessToken(user)
  };
}

export async function loginUser(input: LoginInput): Promise<AuthResponse> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const userDoc = await UserModel.findOne({ email: normalizedEmail }).select('+passwordHash');

  if (!userDoc) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const matches = await bcrypt.compare(input.password, userDoc.passwordHash);
  if (!matches) {
    throw new UnauthorizedError('Invalid email or password');
  }

  userDoc.lastLoginAt = new Date();
  await userDoc.save();

  await AuditActivityModel.create({
    userId: userDoc._id,
    actionType: 'auth.login',
    summary: 'Signed in to LexiSearch workspace'
  });

  const user = userDoc.toPublicJSON();
  return {
    user,
    token: signAccessToken(user)
  };
}

export async function getUserById(userId: string): Promise<PublicUser> {
  const userDoc = await UserModel.findById(userId);
  if (!userDoc) {
    throw new NotFoundError('User account not found');
  }
  return userDoc.toPublicJSON();
}
