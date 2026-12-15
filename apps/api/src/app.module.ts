import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ActingAdminInterceptor } from './auth/acting-admin.interceptor';
import { BusinessAuthController } from './auth/business-auth.controller';
import { CustomerAuthController } from './auth/customer-auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { OtpService } from './auth/otp.service';
import { PeopleService } from './auth/people.service';
import { RateLimitGuard } from './auth/rate-limit.guard';
import { SessionController } from './auth/session.controller';
import { StaffAuthController, StaffPlacesController } from './auth/staff-auth.controller';
import { TokensService } from './auth/tokens.service';
import { BusinessController } from './business/business.controller';
import { ShopsController, SiteController } from './business/shops.controller';
import { DbModule } from './db/db.module';
import { HealthController } from './health/health.controller';
import { SettingsService } from './settings/settings.service';
import { DevSmsController } from './sms/dev-sms.controller';
import { OutboxSmsSender, SmsSender } from './sms/sms';
import { EmailSender, OutboxEmailSender } from './email/email';
import { EMAIL_TRANSPORT, EmailDispatcher, emailFromEnv } from './email/dispatcher';
import { RecoveryService } from './admin/recovery.service';
import { AdminRecoveryController } from './admin/recovery.controller';
import { LostPhoneController, OwnerAccountController } from './account/owner-account.controller';
import { AdminAccountController } from './account/admin-account.controller';
import { CustomerAccountController } from './account/customer-account.controller';
import { SupportController } from './account/support.controller';
import { smsProviderFromEnv } from './sms/provider';
import { SMS_PROVIDER, SmsDispatcher } from './sms/dispatcher';
import { CustomerCardsController, OwnerFixController, StaffStampsController } from './stamps/stamps.controller';
import { StampsService } from './stamps/stamps.service';
import { OwnerController } from './owner/owner.controller';
import { OwnerSettingsController } from './owner/owner-settings.controller';
import { AdminAuthController } from './admin/admin-auth.controller';
import { AdminAuthService } from './admin/admin-auth.service';
import { AdminController } from './admin/admin.controller';
import { SafetyService } from './settings/safety.service';
import { MoneyController } from './money/money.controller';
import { AdminClaimsController, OwnerPaymentsController } from './money/claims.controller';
import { MoneyService } from './money/money.service';
import { AdminMessagesController, CustomerPrefsController, OwnerMessagesController } from './messages/messages.controller';
import { AdminStandsController, OwnerStandsController } from './stands/stands.controller';
import { OwnerAlertsController } from './safety/owner-alerts.controller';
import { AlertsService } from './safety/alerts.service';
import { InboxService } from './messages/inbox.service';
import { Notifier } from './notify/notifier';
import { CustomerGiftsController, OwnerGiftsController, StaffGiftsController } from './gifts/gifts';

/**
 * One deployable service with internal modules (auth, stamps, business and
 * money, messages, audit) added phase by phase. See ARCHITECTURE.md.
 */
@Module({
  imports: [DbModule],
  controllers: [OwnerGiftsController, CustomerGiftsController, StaffGiftsController, 
    HealthController,
    CustomerAuthController,
    BusinessAuthController,
    StaffAuthController,
    StaffPlacesController,
    SessionController,
    BusinessController,
    ShopsController,
    SiteController,
    DevSmsController,
    StaffStampsController,
    CustomerCardsController,
    OwnerFixController,
    OwnerController,
    OwnerSettingsController,
    AdminAuthController,
    AdminController,
    MoneyController,
    AdminClaimsController,
    OwnerPaymentsController,
    AdminMessagesController,
    OwnerMessagesController,
    OwnerStandsController,
    OwnerAlertsController,
    AdminRecoveryController,
    OwnerAccountController,
    LostPhoneController,
    AdminAccountController,
    CustomerAccountController,
    SupportController,
    AdminStandsController,
    CustomerPrefsController,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: ActingAdminInterceptor },
    SettingsService,
    TokensService,
    OtpService,
    PeopleService,
    AuthGuard,
    RateLimitGuard,
    StampsService,
    SafetyService,
    AlertsService,
    MoneyService,
    InboxService,
    Notifier,
    AdminAuthService,
    { provide: SmsSender, useClass: OutboxSmsSender },
    { provide: EmailSender, useClass: OutboxEmailSender },
    { provide: EMAIL_TRANSPORT, useFactory: () => emailFromEnv() },
    EmailDispatcher,
    RecoveryService,
    { provide: SMS_PROVIDER, useFactory: () => smsProviderFromEnv() },
    SmsDispatcher,
  ],
})
export class AppModule {}
