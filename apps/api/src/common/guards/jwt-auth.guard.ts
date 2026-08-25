import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { AppConfig } from '../../config/app-config';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import type { Principal } from '../principal';

interface AccessTokenClaims {
  sub: string;
  org: string;
  role: Principal['role'];
  email: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { principal?: Principal }>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    try {
      const claims = await this.jwt.verifyAsync<AccessTokenClaims>(header.slice(7), {
        secret: this.config.env.JWT_ACCESS_SECRET,
      });
      // The tenant key comes from the signed token, never from the request body
      // or a path parameter — those are attacker-controlled (I-1).
      request.principal = {
        userId: claims.sub,
        organizationId: claims.org,
        role: claims.role,
        email: claims.email,
      };
      return true;
    } catch {
      // Deliberately opaque: distinguishing "expired" from "malformed" from
      // "wrong signature" tells an attacker which knob to turn.
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
