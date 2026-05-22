import {
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { Reflector } from '@nestjs/core';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { addDays } from 'date-fns';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { InjectKysely } from 'nestjs-kysely';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private reflector: Reflector,
    private environmentService: EnvironmentService,
    @InjectKysely() private readonly db: KyselyDB,
  ) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    return super.canActivate(context);
  }

  // @ts-expect-error - NestJS internals await handleRequest at runtime; TS def is too strict
  async handleRequest(err: any, user: any, info: any, ctx: ExecutionContext) {
    if (err || !user) {
      if (this.environmentService.isSingleUserMode() && !user) {
        const defaultUser = await this.resolveDefaultUser();
        if (defaultUser) {
          this.setJoinedWorkspacesCookie(defaultUser, ctx);
          return defaultUser;
        }
      }
      throw err || new UnauthorizedException();
    }

    this.setJoinedWorkspacesCookie(user, ctx);
    return user;
  }

  setJoinedWorkspacesCookie(user: any, ctx: ExecutionContext) {
    if (this.environmentService.isCloud()) {
      const req = ctx.switchToHttp().getRequest();
      const res = ctx.switchToHttp().getResponse();

      const workspaceId = user?.workspace?.id;
      let workspaceIds = [];
      try {
        workspaceIds = req.cookies.joinedWorkspaces
          ? JSON.parse(req.cookies.joinedWorkspaces)
          : [];
      } catch (err) {
        /* empty */
      }

      if (!workspaceIds.includes(workspaceId)) {
        workspaceIds.push(workspaceId);
      }

      res.setCookie('joinedWorkspaces', JSON.stringify(workspaceIds), {
        httpOnly: false,
        domain: '.' + this.environmentService.getSubdomainHost(),
        path: '/',
        expires: addDays(new Date(), 365),
        secure: this.environmentService.isHttps(),
      });
    }
  }

  private async resolveDefaultUser() {
    try {
      const workspace = await this.db
        .selectFrom('workspaces')
        .selectAll()
        .orderBy('createdAt', 'asc')
        .limit(1)
        .executeTakeFirst();

      if (!workspace) {
        this.logger.debug(
          'Single-user mode: no workspace found, cannot resolve default user',
        );
        return null;
      }

      const user = await this.db
        .selectFrom('users')
        .selectAll()
        .where('workspaceId', '=', workspace.id)
        .where('role', 'in', ['owner', 'admin'])
        .where('deletedAt', 'is', null)
        .where('deactivatedAt', 'is', null)
        .orderBy('createdAt', 'asc')
        .limit(1)
        .executeTakeFirst();

      if (!user) {
        this.logger.debug(
          'Single-user mode: no owner/admin user found in workspace',
        );
        return null;
      }

      return { user, workspace };
    } catch (error) {
      this.logger.error(
        'Single-user mode: failed to resolve default user',
        error,
      );
      return null;
    }
  }
}
