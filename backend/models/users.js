'use strict';

const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    role: { type: String, default: 'guest' },
    allow: { type: Array, default: ['ALL'] },
    allowedRooms: { type: Array, default: ['*'] },
    email: { type: String, index: { unique: true } },
    username: { type: String, index: { unique: false } },
    password: { type: String },
    token: { type: String },
    active: { type: Boolean, enum: [true, false], default: false },
    resetPasswordToken: { type: String, default: undefined },
    resetPasswordExpires: { type: Date, default: undefined },
    accountSetupPending: { type: Boolean, default: false },
    subscriptionType: { type: String, enum: ['monthly', 'yearly', 'lifetime', null], default: null },
    subscriptionStatus: { type: String, enum: ['active', 'inactive', 'canceled', null], default: null },
    stripeCustomerId: { type: String, default: undefined },
    stripeSubscriptionId: { type: String, default: undefined },
    stripeLifetimePaymentIntentId: { type: String, default: undefined },
    stripeLifetimeCheckoutSessionId: { type: String, default: undefined },
    revokedLifetimePaymentIntentIds: { type: [String], default: [] },
    subscriptionExpiresAt: { type: Date, default: null },
    subscriptionCancelAtPeriodEnd: { type: Boolean, default: false },
    subscriptionActivationEmailKey: { type: String, default: undefined, select: false },
    subscriptionAdminEmailKeys: { type: [String], default: undefined, select: false },
    termsAcceptedAt: { type: Date, default: null },
    termsVersion: { type: String, default: null },
    privacyPolicyVersion: { type: String, default: null },
    // Two-factor sign-in (TOTP). Secrets are encrypted, backup codes hashed; none are returned by default.
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorEnabledAt: { type: Date, default: undefined },
    twoFactorSecret: { type: String, default: undefined, select: false },
    twoFactorPendingSecret: { type: String, default: undefined, select: false },
    twoFactorBackupCodes: { type: [String], default: undefined, select: false },
    twoFactorLastUsedStep: { type: Number, default: undefined, select: false },
    twoFactorFailedAttempts: { type: Number, default: undefined, select: false },
    twoFactorLockedUntil: { type: Date, default: undefined, select: false },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('User', userSchema);
