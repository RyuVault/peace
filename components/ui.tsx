'use client';

import { useEffect, useRef, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from './icon';
import { errMessage } from '@/lib/client/api';

export function Spinner({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span role="status" aria-label="Memuat" className={cn('inline-block animate-spin-slow rounded-full border-2 border-current border-t-transparent opacity-70', className)}
      style={{ width: size, height: size }} />
  );
}

export function EmptyState({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <span className="mb-2 flex h-16 w-16 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant">
        <Icon name={icon} size={28} />
      </span>
      <h3 className="text-base font-semibold text-on-surface">{title}</h3>
      {text ? <p className="max-w-sm text-sm text-on-surface-variant">{text}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-error-container text-on-error-container">
        <Icon name="alert" size={24} />
      </span>
      <p className="max-w-sm text-sm text-on-surface-variant">{errMessage(error)}</p>
      {onRetry ? <button type="button" className="btn btn-tonal btn-sm" onClick={onRetry}><Icon name="refresh" size={16} /> Coba lagi</button> : null}
    </div>
  );
}

export function InlineMessage({ tone = 'error', children }: { tone?: 'error' | 'info' | 'success'; children: ReactNode }) {
  const cls = tone === 'error'
    ? 'bg-error-container text-on-error-container'
    : tone === 'success' ? 'bg-primary-container text-on-primary-container' : 'bg-secondary-container text-on-secondary-container';
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-2 rounded-2xl px-4 py-3 text-sm', cls)}>
      <Icon name={tone === 'error' ? 'alert' : tone === 'success' ? 'check' : 'info'} size={18} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

// Modal responsif: dialog tengah di layar lebar, bottom sheet di ponsel.
export function Modal({ open, onClose, title, children, footer, size = 'md', labelledBy }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg'; labelledBy?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const first = panel.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])');
    window.setTimeout(() => first?.focus({ preventScroll: true }), 30);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const maxW = size === 'sm' ? 'sm:max-w-sm' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg';
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4" role="presentation">
      <button type="button" aria-label="Tutup" data-close onClick={onClose} className="absolute inset-0 cursor-default bg-black/40 backdrop-blur-[1px]" />
      <div ref={panel} role="dialog" aria-modal="true" aria-label={labelledBy ?? title}
        className={cn('animate-fade-up relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-surface-container-high text-on-surface shadow-2xl sm:rounded-[28px]', maxW)}>
        <div className="flex items-center gap-2 px-5 pb-2 pt-4 sm:pt-5">
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h2>
          <button type="button" data-close className="icon-btn" onClick={onClose} aria-label="Tutup"><Icon name="x" size={20} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer ? <div className="flex items-center justify-end gap-2 border-t border-outline-variant/60 px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Switch({ checked, onChange, label, description, disabled, id }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean; id?: string;
}) {
  return (
    <label htmlFor={id} className={cn('flex cursor-pointer items-center justify-between gap-4 py-2.5', disabled && 'cursor-not-allowed opacity-60')}>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-on-surface">{label}</span>
        {description ? <span className="block text-xs text-on-surface-variant">{description}</span> : null}
      </span>
      <button id={id} type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn('relative h-8 w-[52px] shrink-0 rounded-full border-2 transition-colors duration-200',
          checked ? 'border-primary bg-primary' : 'border-outline bg-surface-container-highest')}>
        <span className={cn('absolute top-1/2 block -translate-y-1/2 rounded-full transition-all duration-200',
          checked ? 'left-[22px] h-6 w-6 bg-on-primary' : 'left-[6px] h-4 w-4 bg-outline')} />
      </button>
    </label>
  );
}

export function AutoTextarea({ className, onChange, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  };
  useEffect(() => { resize(); }, [rest.value]);
  return <textarea ref={ref} rows={1} {...rest} onChange={(e) => { onChange?.(e); resize(); }} className={cn('field resize-none', className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <span className={cn('skeleton block', className)} aria-hidden="true" />;
}

export function PostSkeleton() {
  return (
    <div className="flex gap-3 border-b border-outline-variant/50 px-4 py-4">
      <Skeleton className="h-10 w-10 rounded-full" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-3.5 w-28 rounded-md" />
        <Skeleton className="h-3.5 w-full rounded-md" />
        <Skeleton className="h-3.5 w-3/4 rounded-md" />
        <div className="flex gap-10 pt-1"><Skeleton className="h-3 w-8 rounded-md" /><Skeleton className="h-3 w-8 rounded-md" /><Skeleton className="h-3 w-8 rounded-md" /></div>
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, ariaLabel }: {
  options: { value: T; label: string; href?: string; count?: number }[]; value: T; onChange?: (v: T) => void; ariaLabel: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface-container p-1">
      {options.map((o) => {
        const active = o.value === value;
        const cls = cn('inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors',
          active ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface');
        const label = <>{o.label}{typeof o.count === 'number' && o.count > 0 ? <span className="rounded-full bg-primary px-1.5 text-[11px] font-bold leading-4 text-on-primary">{o.count > 99 ? '99+' : o.count}</span> : null}</>;
        if (o.href) return <a key={o.value} href={o.href} role="tab" aria-selected={active} className={cls}>{label}</a>;
        return <button key={o.value} type="button" role="tab" aria-selected={active} className={cls} onClick={() => onChange?.(o.value)}>{label}</button>;
      })}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-4 pb-1 pt-4">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-on-surface-variant">{children}</h2>
      {action}
    </div>
  );
}
