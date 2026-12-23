'use client';
// Persistent app frame: the left nav, and the area the scaled screen fits into.
import { useEffect, useState } from 'react';
import AppNav from './AppNav';

export default function AppShell({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [kiosk, setKiosk] = useState(false);
  useEffect(() => {
    try { setCollapsed(window.localStorage.getItem('sos-nav') === 'rail'); } catch (e) { /* storage blocked */ }
    try { setKiosk(new URLSearchParams(window.location.search).get('kiosk') === '1'); } catch (e) { /* no URL */ }
  }, []);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try { window.localStorage.setItem('sos-nav', next ? 'rail' : 'wide'); } catch (e) { /* storage blocked */ }
  };
  return (
    <div style={{ display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden', background: '#fcfcfd' }}>
      {!kiosk && <AppNav collapsed={collapsed} onToggle={toggle} />}
      <div className="sos-shell-bg" style={{ flex: 1, minWidth: 0, height: '100vh', position: 'relative' }}>{children}</div>
    </div>
  );
}
