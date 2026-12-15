import { Body, Controller, Get, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { writeAudit, type Sql } from '@temelash/db';
import { SQL } from '../db/db.module';
import type { Actor } from './actor';
import { AuthGuard, CurrentActor, Roles, requestMeta } from './auth.guard';
import { RateLimitGuard } from './rate-limit.guard';
import { TokensService } from './tokens.service';

@Controller()
export class SessionController {
  constructor(
    @Inject(SQL) private readonly sql: Sql,
    private readonly tokens: TokensService,
  ) {}

  @Post('auth/refresh')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  refresh(@Body() b: Record<string, unknown>, @Req() req: Request) {
    return this.tokens.refresh(b.refreshToken, requestMeta(req));
  }

  /** Sign-out ends every session of this person, on every device (build plan, section 8). */
  @Post('auth/signout')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @Roles('customer', 'staff', 'manager', 'owner', 'admin')
  async signout(@CurrentActor() a: Actor) {
    if (a.actingAdminId) {
      // Manage as owner: "Sign out" ends the admin's session only, never the owner's own phones.
      await this.sql.begin(async (tx) => {
        await tx`update tc.session set revoked_at = now() where family_id = (select family_id from tc.session where id = ${a.sessionId}) and revoked_at is null`;
        await writeAudit(tx, { actorType: a.type, actorId: a.id, businessId: a.businessId, type: 'admin.finished_managing', text: 'Finished managing as owner' });
      });
      return;
    }
    await this.sql.begin(async (tx) => {
      await this.tokens.revokeAll(tx, a.type, a.id);
      await writeAudit(tx, { actorType: a.type, actorId: a.id, businessId: a.businessId, type: 'auth.signout', text: 'Signed out everywhere' });
    });
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @Roles('customer', 'staff', 'manager', 'owner')
  async me(@CurrentActor() a: Actor) {
    // Their own name and phone, for the menus (customers have a phone only).
    const [p] = a.type === 'customer'
      ? await this.sql<{ name: string | null; phone: string }[]>`select null as name, phone from tc.customer where id = ${a.id}`
      : await this.sql<{ name: string | null; phone: string }[]>`select name, phone from tc.person where id = ${a.id}`;
    // Manage as owner: the admin's name, for the owner app's "Join Debo support is managing" banner.
    const [ad] = a.actingAdminId ? await this.sql<{ name: string }[]>`select name from tc.admin_user where id = ${a.actingAdminId}` : [];
    return { actorType: a.type, id: a.id, businessId: a.businessId ?? null, branchId: a.branchId ?? null, name: p?.name ?? null, phone: p?.phone ?? null, actingAdmin: ad?.name ?? null };
  }
}
