'use client';

import Link from 'next/link';
import type { UserSummary } from '@/lib/client/types';
import { Avatar } from './avatar';
import { FollowButton, type FollowState } from './follow-button';

export function UserRow({ user, following = 'none', bio, onChanged, trailing }: {
  user: UserSummary; following?: FollowState; bio?: string | null; onChanged?: (s: FollowState) => void; trailing?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-on-surface/[0.035]">
      <Link href={`/u/${user.username}`} className="shrink-0 rounded-full"><Avatar user={user} size={44} /></Link>
      <Link href={`/u/${user.username}`} className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-sm">
          <span className="truncate font-semibold text-on-surface hover:underline">{user.display_name}</span>
          {user.is_protected ? <span className="text-on-surface-variant" title="Akun terkunci"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg></span> : null}
        </span>
        <span className="block truncate text-sm text-on-surface-variant">@{user.username}</span>
        {bio ? <span className="mt-0.5 line-clamp-2 block text-sm text-on-surface-variant">{bio}</span> : null}
      </Link>
      {trailing ?? <FollowButton username={user.username} initial={following} onChange={onChanged} size="sm" className="mt-1 shrink-0" />}
    </div>
  );
}
