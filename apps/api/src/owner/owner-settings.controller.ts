import { Body, Controller, Get, Inject, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { writeAudit, type Sql } from '@temelash/db';
import { SQL } from '../db/db.module';
import { SettingsService } from '../settings/settings.service';
import { badRequest, forbidden, unauthorized } from '../common/api-error';
import type { Actor } from '../auth/actor';
import { AuthGuard, CurrentActor, Roles, requestMeta } from '../auth/auth.guard';
import { recordWrongPin } from '../auth/lockout';
import { PeopleService } from '../auth/people.service';
import { verifySecret } from '../auth/pin';
import { TokensService } from '../auth/tokens.service';
import { MENU_TAGS, parseMenu, readMenu, writeMenu } from './menu';

/** The 12 card colours of the OwnLook board. */
export const SWATCHES = ['#0F6E4B', '#C8341F', '#FFC72C', '#1F5FA8', '#6B3FA0', '#C2185B', '#E8731A', '#0E7C86', '#7A4B2A', '#222222', '#6B7A1F', '#5BA9D6'];
/** Same ids as `STAMP_ICON_IDS` in @temelash/ui and the check on tc.business.stamp_icon. */
export const STAMP_ICONS = ['number', 'star', 'heart', 'cup', 'food', 'scissors', 'polish', 'flower', 'bag'];

/** Image type from its first bytes, so a renamed file cannot pass as a picture. */
function sniff(b: Buffer): string | null {
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

/** OwnLook, OwnSecurity and OwnDateTime. */
@Controller('owner')
@UseGuards(AuthGuard)
@Roles('owner', 'manager')
export class OwnerSettingsController {
  constructor(
    @Inject(SQL) private readonly sql: Sql,
    private readonly people: PeopleService,
    private readonly tokens: TokensService,
    private readonly settings: SettingsService,
  ) {}

  @Get('look')
  async look(@CurrentActor() a: Actor) {
    const [r] = await this.sql<{ brand_color: string; stamp_icon: string; shop_code: string; tagline: string | null; version: number | null; cover_version: number | null }[]>`
      select b.brand_color, b.stamp_icon, b.shop_code, b.tagline, l.version, c.version as cover_version
      from tc.business b left join tc.business_logo l on l.business_id = b.id left join tc.business_cover c on c.business_id = b.id
      where b.id = ${a.businessId!}`;
    return {
      color: r.brand_color, swatches: SWATCHES, stampIcon: r.stamp_icon, stampIcons: STAMP_ICONS,
      logoUrl: r.version ? `/api/v1/shops/${r.shop_code}/logo?v=${r.version}` : null,
      tagline: r.tagline, coverUrl: r.cover_version ? `/api/v1/shops/${r.shop_code}/cover?v=${r.cover_version}` : null,
    };
  }

  /** Shop page: the short line under the shop name. Empty clears it. */
  @Post('look/tagline')
  async saveTagline(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    if (a.type !== 'owner') throw forbidden();
    if (typeof b.tagline !== 'string') throw badRequest('bad_tagline');
    const tagline = b.tagline.replace(/\s+/g, ' ').trim();
    if (tagline.length > 60) throw badRequest('bad_tagline');
    await this.sql.begin(async (tx) => {
      await tx`update tc.business set tagline = ${tagline || null} where id = ${a.businessId!}`;
      await writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type: 'shop.tagline', text: tagline ? 'Tagline changed' : 'Tagline removed', detail: { tagline: tagline || null } });
    });
    return { ok: true };
  }

  /** Shop page cover as a data URL (the owner's phone has already cropped it to 1200 x 600). */
  @Post('look/cover')
  async saveCover(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    if (a.type !== 'owner') throw forbidden();
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.dataUrl ?? ''));
    if (!m) throw badRequest('bad_image');
    const bytes = Buffer.from(m[2], 'base64');
    const mime = sniff(bytes);
    if (!mime || mime !== m[1]) throw badRequest('bad_image');
    if (bytes.length > 500_000) throw badRequest('image_too_big');
    await this.sql.begin(async (tx) => {
      await tx`insert into tc.business_cover (business_id, mime, bytes, updated_by) values (${a.businessId!}, ${mime}, ${bytes}, ${a.id})
               on conflict (business_id) do update set mime = excluded.mime, bytes = excluded.bytes, version = nextval('tc.business_cover_version_seq'),
                 updated_by = excluded.updated_by, updated_at = now()`;
      await writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type: 'shop.cover', text: 'Cover photo changed', detail: { bytes: bytes.length } });
    });
    return { ok: true };
  }

  /** Shop page Wi-Fi: what the owner saved, on or off. Managers may look; only the owner changes it. */
  @Get('wifi')
  async wifi(@CurrentActor() a: Actor) {
    const [w] = await this.sql<{ enabled: boolean; ssid: string; password: string; security: string; hidden: boolean }[]>`
      select enabled, ssid, password, security, hidden from tc.business_wifi where business_id = ${a.businessId!}`;
    return w ?? { enabled: false, ssid: '', password: '', security: 'WPA', hidden: false };
  }

  /**
   * Save the Wi-Fi and whether customers see it. On needs a network name and, unless the network is
   * open, its password (WPA 8 to 63 characters; WEP 5, 10, 13 or 26). Off keeps the details for later.
   */
  @Post('wifi')
  async saveWifi(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    if (a.type !== 'owner') throw forbidden();
    const enabled = b.enabled === true;
    const ssid = typeof b.ssid === 'string' ? b.ssid.trim() : '';
    const password = typeof b.password === 'string' ? b.password : '';
    const security = String(b.security ?? 'WPA');
    const hidden = b.hidden === true;
    if (!['WPA', 'WEP', 'nopass'].includes(security)) throw badRequest('bad_wifi_security');
    if (ssid.length > 32) throw badRequest('bad_wifi_name');
    if (enabled && !ssid) throw badRequest('need_wifi_name');
    if (security === 'nopass' && password) throw badRequest('bad_wifi_password');
    if (security === 'WPA' && password && (password.length < 8 || password.length > 63)) throw badRequest('bad_wifi_password');
    if (security === 'WEP' && password && ![5, 10, 13, 26].includes(password.length)) throw badRequest('bad_wifi_password');
    if (enabled && security !== 'nopass' && !password) throw badRequest('need_wifi_password');
    await this.sql.begin(async (tx) => {
      await tx`insert into tc.business_wifi (business_id, enabled, ssid, password, security, hidden, updated_by)
               values (${a.businessId!}, ${enabled}, ${ssid}, ${password}, ${security}, ${hidden}, ${a.id})
               on conflict (business_id) do update set enabled = excluded.enabled, ssid = excluded.ssid, password = excluded.password,
                 security = excluded.security, hidden = excluded.hidden, updated_by = excluded.updated_by, updated_at = now()`;
      // Never the password in the log.
      await writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type: 'shop.wifi',
        text: enabled ? 'Wi-Fi shown on the shop page' : 'Wi-Fi hidden from the shop page', detail: { enabled, ssid, security, hidden } });
    });
    return { ok: true };
  }

  /** Shop page menu (DECISIONS 2026-11-23): what the owner saved, on or off. Managers may look. */
  @Get('menu')
  async menu(@CurrentActor() a: Actor) {
    const [m] = await this.sql<{ enabled: boolean }[]>`select enabled from tc.business_menu where business_id = ${a.businessId!}`;
    return { enabled: m?.enabled ?? false, sections: await readMenu(this.sql, a.businessId!, true), tags: MENU_TAGS };
  }

  /** Save the whole menu (the editor sends every section and item in order) and whether customers see it. */
  @Post('menu')
  async saveMenu(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    if (a.type !== 'owner') throw forbidden();
    const [sections, items] = await Promise.all([this.settings.number('menu.max_sections', 30), this.settings.number('menu.max_items', 200)]);
    const menu = parseMenu(b, { sections, items });
    const count = menu.sections.reduce((n, s) => n + s.items.length, 0);
    await this.sql.begin(async (tx) => {
      await tx`insert into tc.business_menu (business_id, enabled, updated_by) values (${a.businessId!}, ${menu.enabled}, ${a.id})
               on conflict (business_id) do update set enabled = excluded.enabled, updated_by = excluded.updated_by, updated_at = now()`;
      await writeMenu(tx, a.businessId!, menu.sections);
      await writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type: 'shop.menu',
        text: menu.enabled ? 'Menu shown on the shop page' : 'Menu hidden from the shop page',
        detail: { enabled: menu.enabled, sections: menu.sections.length, items: count } });
    });
    return { ok: true };
  }

  /** Back to the brand colour. */
  @Post('look/cover/remove')
  async removeCover(@CurrentActor() a: Actor, @Req() req: Request) {
    if (a.type !== 'owner') throw forbidden();
    await this.sql.begin(async (tx) => {
      await tx`delete from tc.business_cover where business_id = ${a.businessId!}`;
      await writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type: 'shop.cover', text: 'Cover photo removed' });
    });
    return { ok: true };
  }

  /** OwnCard "Stamp face": numbers or one icon on the card's spaces. Look only, so no new rule version. */
  @Post('look/stamp-icon')
  async saveStampIcon(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    if (a.type !== 'owner') throw forbidden();
    const icon = String(b.icon ?? '');
    if (!STAMP_ICONS.includes(icon)) throw badRequest('bad_icon');
    await this.sql.begin(async (tx) => {
      await tx`update tc.business set stamp_icon = ${icon} where id = ${a.businessId!}`;
      await writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type: 'shop.stamp_icon', text: 'Stamp face changed', detail: { icon } });
    });
    return { ok: true };
  }

  @Post('look')
  async saveLook(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    if (a.type !== 'owner') throw forbidden();
    const color = String(b.color ?? '').toUpperCase();
    if (!SWATCHES.includes(color)) throw badRequest('bad_color');
    await this.sql.begin(async (tx) => {
      await tx`update tc.business set brand_color = ${color} where id = ${a.businessId!}`;
      await writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type: 'shop.look', text: 'Card colour changed', detail: { color } });
    });
    return { ok: true };
  }

  /** Logo as a data URL (the owner's phone has already cropped and resized it). */
  @Post('look/logo')
  async saveLogo(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    if (a.type !== 'owner') throw forbidden();
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.dataUrl ?? ''));
    if (!m) throw badRequest('bad_image');
    const bytes = Buffer.from(m[2], 'base64');
    const mime = sniff(bytes);
    if (!mime || mime !== m[1]) throw badRequest('bad_image');
    if (bytes.length > 300_000) throw badRequest('image_too_big');
    await this.sql.begin(async (tx) => {
      await tx`insert into tc.business_logo (business_id, mime, bytes, updated_by) values (${a.businessId!}, ${mime}, ${bytes}, ${a.id})
               on conflict (business_id) do update set mime = excluded.mime, bytes = excluded.bytes, version = tc.business_logo.version + 1,
                 updated_by = excluded.updated_by, updated_at = now()`;
      await writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type: 'shop.logo', text: 'Logo changed', detail: { bytes: bytes.length } });
    });
    return { ok: true };
  }

  /**
   * OwnSecurity: how old your PIN is (and the shop's PIN expiry, null = never) and the phones signed in
   * to your account, this one first. The device is read from the browser name: android, iphone, computer.
   */
  @Get('security')
  async security(@CurrentActor() a: Actor) {
    const [me] = await this.sql<{ age: number; pin_days: number | null }[]>`
      select coalesce(floor(extract(epoch from now() - p.pin_set_at) / 86400), 0)::int as age,
        (select pin_days from tc.rule_set r where r.business_id = p.business_id order by version desc limit 1) as pin_days
      from tc.person p where p.id = ${a.id}`;
    const rows = await this.sql<{ id: string; user_agent: string | null; last_used_at: Date }[]>`
      select distinct on (family_id) id, user_agent, last_used_at from tc.session
      where actor_id = ${a.id} and revoked_at is null and expires_at > now() and rotated_at is null and acting_admin_id is null
      order by family_id, last_used_at desc`;
    const device = (ua: string | null) => (!ua ? 'other' : /android/i.test(ua) ? 'android' : /iphone|ipad/i.test(ua) ? 'iphone' : /windows|macintosh|linux|cros/i.test(ua) ? 'computer' : 'other');
    const sessions = rows
      .map((r) => ({ current: r.id === a.sessionId, device: device(r.user_agent), lastUsed: r.last_used_at }))
      .sort((x, y) => Number(y.current) - Number(x.current) || y.lastUsed.getTime() - x.lastUsed.getTime());
    return { pinAgeDays: me.age, pinDays: me.pin_days, sessions };
  }

  /** OwnSecurity: change your own PIN. This phone stays signed in; every other one is signed out. */
  @Post('security/pin')
  async changePin(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor, @Req() req: Request) {
    if (a.actingAdminId) throw forbidden('admin_acting');
    const [me] = await this.sql<{ pin_hash: string | null; role: string; business_id: string }[]>`select pin_hash, role, business_id from tc.person where id = ${a.id}`;
    if (typeof b.current !== 'string' || !(await verifySecret(me.pin_hash, b.current))) {
      const max = await this.settings.number('auth.business.max_failed_attempts', 3);
      const minutes = await this.settings.number('auth.lock_minutes', 15);
      await this.sql.begin((tx) => recordWrongPin(tx, 'person', a.id, max, minutes));
      throw unauthorized('wrong_pin');
    }
    return this.sql.begin(async (tx) => {
      await this.people.setOwnPin(tx, a.id, b.pin);
      const branchId = a.type === 'manager' ? a.branchId : undefined;
      return this.tokens.issue(tx, { type: a.type, id: a.id, businessId: a.businessId, branchId }, requestMeta(req));
    });
  }

  @Post('security/signout-others')
  async signOutOthers(@CurrentActor() a: Actor, @Req() req: Request) {
    if (a.actingAdminId) throw forbidden('admin_acting');
    await this.sql.begin(async (tx) => {
      await tx`update tc.session set revoked_at = now() where actor_id = ${a.id} and id <> ${a.sessionId} and revoked_at is null`;
      await writeAudit(tx, { actorType: a.type, actorId: a.id, role: a.type, businessId: a.businessId, ip: req.ip, type: 'auth.signout_others', text: 'Signed out of all other phones' });
    });
    return { ok: true };
  }

  /** OwnDateTime: this person's calendar and clock. */
  @Get('prefs')
  async prefs(@CurrentActor() a: Actor) {
    const [p] = await this.sql<{ prefs: Record<string, string> }[]>`select prefs from tc.person where id = ${a.id}`;
    return { calendar: p.prefs.calendar ?? 'greg', clock: p.prefs.clock ?? '24', lt: (p.prefs as Record<string, unknown>).lt !== false };
  }

  @Post('prefs')
  async savePrefs(@Body() b: Record<string, unknown>, @CurrentActor() a: Actor) {
    const calendar = b.calendar ?? 'greg';
    const clock = b.clock ?? '24';
    if (!['greg', 'eth'].includes(String(calendar)) || !['24', '12', 'eth'].includes(String(clock))) throw badRequest('bad_prefs');
    // OwnDateTime "Local time in brackets". Merged, so the person's language (for their texts) stays.
    const lt = b.lt !== false;
    await this.sql`update tc.person set prefs = coalesce(prefs, '{}'::jsonb) || ${this.sql.json({ calendar: String(calendar), clock: String(clock), lt })} where id = ${a.id}`;
    return { ok: true };
  }
}
