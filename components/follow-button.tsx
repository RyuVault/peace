'use client';

import { useEffect, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { Spinner } from './ui';
import { useSession, useToast } from './providers';
import { emit } from '@/lib/client/hooks';

export type FollowState = 'none' | 'accepted' | 'pending';

export function FollowButton({ username, initial, onChange, size = 'md', className }: {
  username: string; initial: FollowState; onChange?: (state: FollowState) => void; size?: 'sm' | 'md'; className?: string;
}) {
  const session = useSession();
  const toast = useToast();
  const [state, setState] = useState<FollowState>(initial);
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState(false);
  useEffect(() => { setState(initial); }, [initial]);
  if (session?.username === username) return null;

  const click = async () => {
    if (busy) return;
    setBusy(true);
    const next: FollowState = state === 'none' ? 'accepted' : 'none';
    try {
      if (state === 'none') {
        const res = await api<{ state: 'accepted' | 'pending' }>(`/api/users/${username}/follow`, { method: 'POST' });
        setState(res.state); onChange?.(res.state);
        toast.show(res.state === 'pending' ? 'Permintaan follow dikirim' : `Kamu mengikuti @${username}`);
        emit('peace:follow-changed', { username, state: res.state });
      } else {
        await api(`/api/users/${username}/follow`, { method: 'DELETE' });
        setState('none'); onChange?.('none');
        toast.show(`Berhenti mengikuti @${username}`);
        emit('peace:follow-changed', { username, state: 'none' });
      }
    } catch (err) { toast.show(errMessage(err), 'error'); } finally { setBusy(false); void next; }
  };

  const cls = state === 'accepted'
    ? cn('btn btn-outlined', size === 'sm' && 'btn-sm', hover && '!border-error !text-error', className)
    : state === 'pending'
      ? cn('btn btn-tonal', size === 'sm' && 'btn-sm', className)
      : cn('btn btn-filled', size === 'sm' && 'btn-sm', className);

  return (
    <button type="button" className={cls} onClick={(e) => { e.preventDefault(); e.stopPropagation(); void click(); }} disabled={busy}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} aria-label={state === 'accepted' ? `Berhenti mengikuti @${username}` : state === 'pending' ? `Batalkan permintaan follow @${username}` : `Ikuti @${username}`}>
      {busy ? <Spinner size={14} /> : state === 'none' ? <Icon name="user-plus" size={14} /> : null}
      {state === 'accepted' ? (hover ? 'Berhenti' : 'Mengikuti') : state === 'pending' ? 'Diminta' : 'Ikuti'}
    </button>
  );
}
