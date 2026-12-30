export function isSiteOnline(
  lastHeartbeatAt: Date | null,
  now: Date = new Date(),
): boolean {
  if (lastHeartbeatAt == null) {
    return false;
  }
  return now.getTime() - lastHeartbeatAt.getTime() < 90_000;
}
