import Link from 'next/link';
import { Fragment } from 'react';

// Render isi post: tautan, mention, hashtag, dan baris baru.
const TOKEN = /(https?:\/\/[^\s<]+)|@([A-Za-z0-9_]{1,30})|#([\p{L}\p{N}_]{1,60})/gu;

export function PostText({ text, className }: { text: string; className?: string }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(TOKEN)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(<Fragment key={`t${i++}`}>{text.slice(last, idx)}</Fragment>);
    if (m[1]) {
      const href = m[1].replace(/[.,;:!?)]+$/, '');
      const trail = m[1].slice(href.length);
      out.push(
        <a key={`u${i++}`} href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-primary hover:underline" onClick={(e) => e.stopPropagation()}>{href}</a>,
      );
      if (trail) out.push(<Fragment key={`t${i++}`}>{trail}</Fragment>);
    } else if (m[2]) {
      out.push(<Link key={`m${i++}`} href={`/u/${m[2]}`} className="font-medium text-primary hover:underline" onClick={(e) => e.stopPropagation()}>@{m[2]}</Link>);
    } else if (m[3]) {
      out.push(<Link key={`h${i++}`} href={`/hashtag/${encodeURIComponent(m[3])}`} className="font-medium text-primary hover:underline" onClick={(e) => e.stopPropagation()}>#{m[3]}</Link>);
    }
    last = idx + m[0].length;
  }
  if (last < text.length) out.push(<Fragment key={`t${i++}`}>{text.slice(last)}</Fragment>);
  return <p className={`whitespace-pre-wrap break-words text-[15px] leading-relaxed text-on-surface ${className ?? ''}`}>{out}</p>;
}
