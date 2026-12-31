import Link from 'next/link';
import { avatarGradient, cn, initials } from '@/lib/utils';

export interface AvatarUser { username: string; display_name: string; avatar_url?: string | null }

export function Avatar({ user, size = 40, className, link = false }: { user: AvatarUser; size?: number; className?: string; link?: boolean }) {
  const [bg, fg] = avatarGradient(user.username || user.display_name || '?');
  const content = user.avatar_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={user.avatar_url} alt="" width={size} height={size} className="h-full w-full object-cover" loading="lazy" />
  ) : (
    <span aria-hidden="true" style={{ background: bg, color: fg, fontSize: Math.max(11, Math.round(size * 0.36)), fontWeight: 700, letterSpacing: '0.02em' }}
      className="flex h-full w-full items-center justify-center select-none">
      {initials(user.display_name || user.username)}
    </span>
  );
  const box = (
    <span className={cn('inline-flex shrink-0 overflow-hidden rounded-full bg-surface-container-high', className)}
      style={{ width: size, height: size }} aria-hidden={link ? undefined : true}>
      {content}
    </span>
  );
  return link ? <Link href={`/u/${user.username}`} className="shrink-0 rounded-full" aria-label={user.display_name}>{box}</Link> : box;
}

export function AvatarStack({ users, size = 28, max = 3 }: { users: AvatarUser[]; size?: number; max?: number }) {
  const shown = users.slice(0, max);
  return (
    <span className="inline-flex items-center">
      {shown.map((u, i) => (
        <span key={u.username} className="rounded-full ring-2 ring-surface-container-lowest" style={{ marginLeft: i === 0 ? 0 : -size * 0.32, zIndex: max - i }}>
          <Avatar user={u} size={size} />
        </span>
      ))}
    </span>
  );
}
