import type { NextFunction, Request, Response } from 'express';
import { type PublicUser, UserModel } from '../models/User.js';
import { verifyAccessToken } from '../services/auth.service.js';
import { UnauthorizedError } from '../utils/errors.js';

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      throw new UnauthorizedError('Authorization header is required');
    }

    const [scheme, token] = authHeader.split(' ');
    if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
      throw new UnauthorizedError('Authorization header must use Bearer token format');
    }

    const claims = verifyAccessToken(token.trim());
    const userDoc = await UserModel.findById(claims.sub);
    if (!userDoc) {
      throw new UnauthorizedError('Account associated with this token no longer exists');
    }

    req.user = userDoc.toPublicJSON();
    next();
  } catch (err) {
    next(err);
  }
}
