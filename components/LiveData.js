'use client';
// Fetches the server snapshot once, exposes it to the screen logic, then renders the screen.
// The screens read globalThis.__SOS_LIVE when their module loads, so the fetch happens first.
import { useEffect, useState } from 'react';

export default function LiveData({ load, reloadMinutes, children }) {
  const [Screen, setScreen] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/data', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((snapshot) => {
        globalThis.__SOS_LIVE = snapshot || null;
        window.dispatchEvent(new Event('sos:live'));
        return load();
      })
      .then((mod) => { if (alive) setScreen(() => mod.default); });
    let timer;
    if (reloadMinutes) timer = setTimeout(() => window.location.reload(), reloadMinutes * 60000);
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [load, reloadMinutes]);
  if (!Screen) return null;
  return children(Screen);
}
