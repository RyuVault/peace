'use client';

import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import type { ConversationView, MessageView } from '@/lib/client/types';
import { useSession, useToast } from '@/components/providers';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { AutoTextarea, InlineMessage, Spinner } from '@/components/ui';
import { cn, timeAgo } from '@/lib/utils';

export function ConversationClient({ id }: { id: string }) {
  const session = useSession();
  const toast = useToast();
  const [conv, setConv] = useState<ConversationView | null>(null);
  const [convErr, setConvErr] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageView[] | null>(null);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [busyReq, setBusyReq] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<MessageView[] | null>(null);
  messagesRef.current = messages;
  const nearBottomRef = useRef(true);

  const scrollToBottom = (smooth: boolean) => {
    bottomRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' });
  };

  // Muat percakapan + halaman pesan pertama.
  useEffect(() => {
    let alive = true;
    setConv(null); setConvErr(null); setMessages(null); setOlderCursor(null);
    Promise.all([
      api<ConversationView>(`/api/dm/conversations/${id}`),
      api<{ items: MessageView[]; next_cursor: string | null }>(`/api/dm/conversations/${id}/messages`),
    ]).then(([c, m]) => {
      if (!alive) return;
      setConv(c); setMessages(m.items); setOlderCursor(m.next_cursor);
      window.setTimeout(() => scrollToBottom(false), 30);
    }).catch((err) => { if (alive) { setConvErr(errMessage(err)); setMessages([]); } });
    return () => { alive = false; };
  }, [id]);

  // Tandai terbaca kalau ada pesan dari pihak lain.
  const markRead = useCallback((list: MessageView[]) => {
    if (!session) return;
    const lastOther = [...list].reverse().find((m) => m.sender.id !== session.id);
    if (!lastOther) return;
    api(`/api/dm/conversations/${id}/read`, { body: { last_message_id: lastOther.id } }).then(() => window.dispatchEvent(new CustomEvent('peace:badges'))).catch(() => undefined);
  }, [id, session]);

  useEffect(() => { if (messages && messages.length > 0) markRead(messages); }, [messages, markRead]);

  // Polling pesan baru.
  const poll = useCallback(async () => {
    const cur = messagesRef.current;
    if (!cur || cur.length === 0) return;
    const last = cur[cur.length - 1];
    if (last.id.startsWith('tmp-')) return;
    try {
      const r = await api<{ items: MessageView[] }>(`/api/dm/conversations/${id}/messages?after=${encodeURIComponent(last.id)}&limit=50`);
      if (r.items.length > 0) {
        setMessages((prev) => {
          const base = prev ?? [];
          const seen = new Set(base.map((m) => m.id));
          const add = r.items.filter((m) => !seen.has(m.id));
          return add.length ? [...base, ...add] : base;
        });
      }
    } catch { /* coba lagi di poll berikutnya */ }
  }, [id]);

  useEffect(() => {
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void poll(); }, 3000);
    const onVis = () => { if (document.visibilityState === 'visible') void poll(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [poll]);

  // Auto-scroll saat ada pesan baru kalau pengguna sedang di dekat bawah.
  const count = messages?.length ?? 0;
  useLayoutEffect(() => {
    if (nearBottomRef.current) scrollToBottom(true);
  }, [count]);

  const loadOlder = async () => {
    if (!olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const r = await api<{ items: MessageView[]; next_cursor: string | null }>(`/api/dm/conversations/${id}/messages?before=${encodeURIComponent(olderCursor)}`);
      const box = scrollRef.current;
      const prevHeight = box?.scrollHeight ?? 0;
      setMessages((prev) => [...r.items, ...(prev ?? [])]);
      setOlderCursor(r.next_cursor);
      window.requestAnimationFrame(() => { if (box) box.scrollTop = box.scrollHeight - prevHeight; });
    } catch (err) { toast.show(errMessage(err), 'error'); } finally { setLoadingOlder(false); }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true); setSendErr(null);
    const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    try {
      const r = await api<{ message: MessageView }>(`/api/dm/conversations/${id}/messages`, { body: { body, client_nonce: nonce } });
      setMessages((prev) => {
        const base = prev ?? [];
        return base.some((m) => m.id === r.message.id) ? base : [...base, r.message];
      });
      setText('');
      nearBottomRef.current = true;
      if (conv?.conversation.request_state === 'request') setConv((c) => (c ? { ...c, conversation: { ...c.conversation, request_state: 'inbox' } } : c));
    } catch (err) { setSendErr(errMessage(err)); } finally { setSending(false); }
  };

  const accept = async () => {
    setBusyReq(true);
    try {
      await api(`/api/dm/conversations/${id}/accept`, { method: 'POST' });
      setConv((c) => (c ? { ...c, conversation: { ...c.conversation, request_state: 'inbox' } } : c));
      window.dispatchEvent(new CustomEvent('peace:badges'));
    } catch (err) { toast.show(errMessage(err), 'error'); } finally { setBusyReq(false); }
  };

  const remove = async (m: MessageView) => {
    try {
      await api(`/api/dm/messages/${m.id}`, { method: 'DELETE' });
      setMessages((prev) => (prev ?? []).map((x) => (x.id === m.id ? { ...x, deleted: true, body: '', media: null } : x)));
    } catch (err) { toast.show(errMessage(err), 'error'); }
  };

  if (convErr) {
    return (
      <div className="flex min-h-dvh flex-col">
        <ConversationHeader title="Percakapan" />
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"><Icon name="mail" size={28} /></span>
          <h2 className="text-lg font-semibold">Percakapan tidak ditemukan</h2>
          <p className="mt-1 text-sm text-on-surface-variant">{convErr}</p>
          <Link href="/messages" className="btn btn-tonal btn-sm mt-5">Kembali ke Pesan</Link>
        </div>
      </div>
    );
  }

  const other = conv?.conversation.participants[0];
  const title = other ? other.display_name : 'Percakapan';
  const isRequest = conv?.conversation.request_state === 'request';

  return (
    <div className="flex h-[calc(100dvh-68px)] flex-col md:h-dvh">
      <ConversationHeader title={title} subtitle={other ? `@${other.username}` : undefined} avatar={other ? <Avatar user={other} size={36} /> : null} loading={!conv} />

      {isRequest && other ? (
        <div className="border-b border-outline-variant/40 bg-secondary-container/50 px-4 py-2.5 text-sm">
          <p className="text-on-secondary-container">@{other.username} belum kamu ikuti. Terima permintaan ini supaya kalian bisa saling kirim pesan.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn btn-filled btn-sm" disabled={busyReq} onClick={() => void accept()}>{busyReq ? <Spinner size={13} /> : null} Terima</button>
            <Link href="/messages?tab=requests" className="btn btn-outlined btn-sm">Nanti saja</Link>
          </div>
        </div>
      ) : null}

      <div ref={scrollRef} onScroll={(e) => { const el = e.currentTarget; nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140; }}
        className="flex-1 overflow-y-auto px-4 py-4">
        {olderCursor ? (
          <div className="mb-3 flex justify-center">
            <button type="button" className="btn btn-text btn-sm" onClick={() => void loadOlder()} disabled={loadingOlder}>{loadingOlder ? <Spinner size={13} /> : null} Muat pesan lama</button>
          </div>
        ) : null}
        {messages === null ? (
          <div className="space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className={cn('skeleton h-10 max-w-[70%] rounded-3xl', i % 2 ? 'ml-auto' : '')} />)}</div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center py-12 text-center">
            <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"><Icon name="mail" size={24} /></span>
            <p className="text-sm font-medium">Mulai percakapan</p>
            <p className="mt-1 max-w-xs text-sm text-on-surface-variant">{other ? `Kirim sapaan pertama ke @${other.username}.` : 'Tulis pesan pertamamu.'}</p>
          </div>
        ) : messages.map((m) => {
          const mine = session ? m.sender.id === session.id : false;
          return (
            <div key={m.id} className={cn('group mb-1.5 flex items-end gap-1.5', mine ? 'justify-end' : 'justify-start')}>
              {!mine ? <Avatar user={m.sender} size={26} className="mb-0.5 shrink-0" /> : null}
              <div className={cn('relative max-w-[82%] sm:max-w-[68%]')}>
                <div className={cn('rounded-[22px] px-3.5 py-2 text-[15px] leading-snug',
                  mine ? 'rounded-br-[8px] bg-primary text-on-primary' : 'rounded-bl-[8px] bg-surface-container-high text-on-surface',
                  m.deleted && 'italic opacity-70')}>
                  {m.deleted ? 'Pesan ini dihapus' : (
                    <>
                      {m.media ? (
                        <span className="mb-1.5 block overflow-hidden rounded-2xl bg-black/10">
                          {m.media.kind === 'video' ? (
                            <video src={m.media.url ?? undefined} controls playsInline className="max-h-72 w-full object-contain" />
                          ) : (
                            <a href={m.media.url ?? '#'} target="_blank" rel="noopener noreferrer"><img src={m.media.thumb_url ?? m.media.url ?? ''} alt="" className="max-h-72 w-full object-contain" loading="lazy" /></a>
                          )}
                        </span>
                      ) : null}
                      {m.body ? <span className="whitespace-pre-wrap break-words">{m.body}</span> : null}
                    </>
                  )}
                </div>
                <div className={cn('mt-0.5 flex items-center gap-1.5 px-2 text-[11px] text-on-surface-variant', mine ? 'justify-end' : 'justify-start')}>
                  <span title={new Date(m.created_at).toLocaleString('id-ID')}>{timeAgo(m.created_at)}</span>
                  {m.edited_at && !m.deleted ? <span>· diedit</span> : null}
                </div>
                {mine && !m.deleted ? (
                  <button type="button" onClick={() => void remove(m)} aria-label="Hapus pesan" title="Hapus pesan"
                    className="absolute -left-8 bottom-6 hidden h-7 w-7 items-center justify-center rounded-full text-on-surface-variant hover:bg-error-container hover:text-on-error-container group-hover:flex">
                    <Icon name="trash" size={15} />
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-outline-variant/40 bg-surface px-3 py-2.5">
        {sendErr ? <div className="mb-2"><InlineMessage tone="error">{sendErr}</InlineMessage></div> : null}
        <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex items-end gap-2">
          <AutoTextarea rows={1} value={text} onChange={(e) => setText(e.target.value)} aria-label="Tulis pesan" placeholder={isRequest ? 'Terima permintaan dulu untuk membalas' : 'Tulis pesan…'}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
            maxLength={4000} className="field max-h-32 min-h-11 flex-1 !rounded-[22px] !bg-surface-container-high !py-2.5" />
          <button type="submit" aria-label="Kirim pesan" disabled={sending || !text.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary disabled:opacity-40">
            {sending ? <Spinner size={17} /> : <Icon name="send" size={19} />}
          </button>
        </form>
        <p className="mt-1 px-2 text-[11px] text-on-surface-variant">Enter untuk kirim · Shift+Enter baris baru</p>
      </div>
    </div>
  );
}

function ConversationHeader({ title, subtitle, avatar, loading }: { title: string; subtitle?: string; avatar?: React.ReactNode; loading?: boolean }) {
  return (
    <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-outline-variant/40 bg-surface/85 px-3 py-2 backdrop-blur-md">
      <Link href="/messages" className="icon-btn" aria-label="Kembali ke Pesan"><Icon name="arrow-left" size={20} /></Link>
      {avatar ?? null}
      <div className="min-w-0">
        {loading ? <div className="skeleton h-4 w-28" /> : <h1 className="truncate text-[17px] font-semibold leading-tight">{title}</h1>}
        {subtitle && !loading ? <p className="truncate text-xs text-on-surface-variant">{subtitle}</p> : null}
      </div>
    </div>
  );
}
