/**
 * Centralized feature flags for optional authentication & security flows.
 * Keep underlying Firebase helper functions intact so features can be
 * re-enabled anytime by flipping the flag to `true`.
 */

/** Toggle Two-Factor Authentication (2FA / MFA) enrollment & settings UI. */
export const ENABLE_2FA = false;

/** Toggle Mobile SMS OTP login, mobile linking, and SMS password reset UI. */
export const ENABLE_MOBILE_OTP_LOGIN = false;
