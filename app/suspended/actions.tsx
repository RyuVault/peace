'use client';

import { useState } from 'react';
import { api } from '@/lib/client/api';

export function SuspendedActions() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-8 flex flex-col items-center gap-2">
      <button type="button" className="btn btn-filled" disabled={busy} onClick={async () => { setBusy(true); try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* tetap arahkan ke login */ } window.location.href = '/login'; }}>Keluar dari akun</button>
      <a href="mailto:support@peace.local" className="btn btn-text btn-sm">Hubungi dukungan</a>
    </div>
  );
}
