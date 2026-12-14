const initialBootVersion = Date.now();
const userSyncVersions = new Map<string, number>();

export function bumpUserSync(userId: string): void {
  const current = userSyncVersions.get(userId) ?? initialBootVersion;
  userSyncVersions.set(userId, current + 1);
}

export function getUserSyncVersion(userId: string): number {
  return userSyncVersions.get(userId) ?? initialBootVersion;
}
