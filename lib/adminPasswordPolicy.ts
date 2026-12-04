export type AdminPasswordState = {
  mustChangePassword: boolean;
  expiresAt: Date | null;
  passwordChangedAt: Date | null;
};

/**
 * Temporary accounts must rotate their bootstrap password before accessing
 * any administrative data. A successful rotation stamps passwordChangedAt,
 * so the 24-hour expiry remains independent from the one-time password flow.
 */
export function shouldForceAdminPasswordChange(user: AdminPasswordState): boolean {
  return user.mustChangePassword || Boolean(user.expiresAt && !user.passwordChangedAt);
}
