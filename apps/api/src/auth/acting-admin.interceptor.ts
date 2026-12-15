import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { actingAdmin } from '@temelash/db';
import type { Actor } from './actor';

/**
 * "Manage as owner" (DECISIONS 2026-12-15): a request made in an owner session that an admin opened
 * runs with the admin set as the acting admin, so writeAudit names the admin on every log row.
 * Runs after AuthGuard, which sets the verified actor.
 */
@Injectable()
export class ActingAdminInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const actor = ctx.switchToHttp().getRequest<{ actor?: Actor & { actingAdminRole?: string } }>().actor;
    if (!actor?.actingAdminId) return next.handle();
    const store = { adminId: actor.actingAdminId, adminRole: actor.actingAdminRole ?? 'support' };
    return new Observable((sub) => actingAdmin.run(store, () => next.handle().subscribe(sub)));
  }
}
