export function buildRoomInviteUrl(href: string, roomCode: string): string {
  const code = roomCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) throw new Error('Invalid room code');
  const invite = new URL(href);
  invite.search = '';
  invite.searchParams.set('room', code);
  return invite.toString();
}
