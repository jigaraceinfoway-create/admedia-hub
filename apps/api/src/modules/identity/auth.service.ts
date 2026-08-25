import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import type { User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppConfig } from '../../config/app-config';
import type { Principal } from '../../common/principal';
import {
  AccountDisabledError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
} from './auth.errors';

export interface TokenPair {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresIn: string;
  readonly user: {
    id: string;
    email: string;
    fullName: string;
    role: Principal['role'];
    organizationId: string;
  };
}

/** Refresh tokens are stored hashed, so a database leak yields nothing usable. */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function parseDurationToMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) throw new Error(`Unsupported duration format: ${duration}`);
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  return value * (multipliers[unit as keyof typeof multipliers] ?? 0);
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
  ) {}

  async login(email: string, password: string): Promise<TokenPair> {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });

    // Compare against a dummy hash when the user is absent so the response time
    // does not reveal whether the address exists.
    const hash = user?.passwordHash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin';
    const passwordMatches = await compare(password, hash);

    if (!user || !passwordMatches) throw new InvalidCredentialsError();
    if (!user.isActive) throw new AccountDisabledError();

    return this.issueTokens(user);
  }

  /**
   * Rotate a refresh token.
   *
   * The presented token is revoked as it is exchanged. Replaying an already-used
   * token fails, which is what makes theft detectable rather than silent.
   */
  async refresh(presentedToken: string): Promise<TokenPair> {
    const tokenHash = hashToken(presentedToken);

    return this.prisma.$transaction(async (tx) => {
      const stored = await tx.refreshToken.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      if (!stored || stored.revokedAt || stored.expiresAt <= new Date()) {
        throw new InvalidRefreshTokenError();
      }
      if (!stored.user.isActive) throw new AccountDisabledError();

      const next = await this.mintRefreshToken(tx, stored.user.id);
      await tx.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date(), replacedById: next.id },
      });

      return this.buildPair(stored.user, next.token);
    });
  }

  /** Revoke every outstanding refresh token for a user (logout everywhere). */
  async logout(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueTokens(user: User): Promise<TokenPair> {
    const created = await this.mintRefreshToken(this.prisma, user.id);
    return this.buildPair(user, created.token);
  }

  private async mintRefreshToken(
    tx: Pick<PrismaService, 'refreshToken'>,
    userId: string,
  ): Promise<{ id: string; token: string }> {
    const token = randomBytes(48).toString('base64url');
    const expiresAt = new Date(Date.now() + parseDurationToMs(this.config.env.JWT_REFRESH_TTL));
    const row = await tx.refreshToken.create({
      data: { userId, tokenHash: hashToken(token), expiresAt },
      select: { id: true },
    });
    return { id: row.id, token };
  }

  private async buildPair(user: User, refreshToken: string): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, org: user.organizationId, role: user.role, email: user.email },
      {
        secret: this.config.env.JWT_ACCESS_SECRET,
        expiresIn: this.config.env.JWT_ACCESS_TTL,
      },
    );
    return {
      accessToken,
      refreshToken,
      expiresIn: this.config.env.JWT_ACCESS_TTL,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        organizationId: user.organizationId,
      },
    };
  }
}
