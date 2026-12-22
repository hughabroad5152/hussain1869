export const ADMIN_EMAILS = ['y8243758@gmail.com'];

export function isAdminUser(
  user: { email?: string | null; emailVerified?: boolean } | null | undefined
): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return ADMIN_EMAILS.includes(user.email.toLowerCase());
}

export function canDeleteVideo(
  user: { uid: string; email?: string | null; emailVerified?: boolean } | null | undefined,
  video: { ownerId?: string; isCurated?: boolean } | null | undefined
): boolean {
  if (!user || !video) return false;
  if (isAdminUser(user)) return true;
  return Boolean(!video.isCurated && video.ownerId && video.ownerId === user.uid);
}
