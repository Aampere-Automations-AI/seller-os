'use client';
// The app's persistent left nav, outside the scaled screens so it always hugs the left edge.
// It can collapse to an icon rail (remembered in this browser). /wall?kiosk=1 hides it for the office TV.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const VIEWS = [
  { id: 'overview', code: '', name: 'Overview', short: 'OV' },
  { id: 'arrival', code: '1', name: 'Arrival', short: '1' },
  { id: 'm1', code: '2a', name: 'M1', short: '2a' },
  { id: 'm2', code: '2b', name: 'M2', short: '2b' },
  { id: 'back', code: '3', name: 'Bring back', short: '3' },
  { id: 'sale', code: '4', name: 'To the sale', short: '4' },
];
export const NAV_WIDE = 248;
export const NAV_RAIL = 72;

const C = { bg: '#1d2939', line: 'rgba(208,213,221,0.12)', text: '#d0d5dd', dim: '#667085', mint: '#3ec099', amber: '#fec84b', white: '#fcfcfd' };

function statusOf(snap) {
  if (!snap) return { time: null, note: 'Sample data' };
  const t = snap.posthog && snap.posthog.asOf ? snap.posthog.asOf : snap.generatedAt;
  const time = new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
  const names = { posthog: 'PostHog', pipedrive: 'Pipedrive', notion: 'Notion', insights: 'Insights' };
  const sample = Object.entries(snap.sources || {}).filter(([, v]) => v !== 'live').map(([k]) => names[k] || k);
  const note = sample.length === Object.keys(snap.sources || {}).length ? 'Sample data' : sample.length ? 'Sample: ' + sample.join(', ') : '';
  return { time, note };
}

function alertsOf(snap) {
  if (!snap) return {};
  if (snap.flags) return snap.flags; // same flags as the wall tabs (lib/snapshot.js)
  const pd = snap.pipedrive;
  return {
    m1: !!(snap.posthog && snap.posthog.alerts && snap.posthog.alerts.length),
    sale: !!(pd && pd.sin && pd.sin.some((r) => (r.over7 || 0) > 0)),
  };
}

export default function AppNav({ collapsed, onToggle }) {
  const path = usePathname();
  const [tab, setTab] = useState(null);
  const [snap, setSnap] = useState(null);

  useEffect(() => {
    const read = () => setSnap(globalThis.__SOS_LIVE || null);
    read();
    const onTab = (e) => setTab(e.detail);
    window.addEventListener('sos:live', read);
    window.addEventListener('sos:tab', onTab);
    return () => { window.removeEventListener('sos:live', read); window.removeEventListener('sos:tab', onTab); };
  }, []);
  useEffect(() => { if (path !== '/wall') setTab(null); }, [path]);

  const onWall = path === '/wall';
  // On the wall itself, switch tabs in place (no reload); from Home, open the wall on that tab.
  const pick = (id) => (e) => {
    if (!onWall) return;
    e.preventDefault();
    window.history.replaceState(null, '', '/wall?tab=' + id);
    window.dispatchEvent(new CustomEvent('sos:goto-tab', { detail: id }));
  };
  const st = statusOf(snap), al = alertsOf(snap);
  const w = collapsed ? NAV_RAIL : NAV_WIDE;

  const item = (active) => ({
    height: 40, display: 'flex', alignItems: 'center', gap: 10, padding: collapsed ? 0 : '0 10px', justifyContent: collapsed ? 'center' : 'flex-start',
    borderRadius: 8, fontSize: 14, textDecoration: 'none', color: active ? C.white : C.text, fontWeight: active ? 600 : 400,
    background: active ? 'rgba(62,192,153,0.12)' : 'transparent', position: 'relative',
  });

  return (
    <aside aria-label="Seller OS navigation" className="sos-appnav" style={{ width: w, flexShrink: 0, height: '100vh', boxSizing: 'border-box', padding: collapsed ? '24px 12px' : '28px 16px 20px', background: C.bg, borderRight: `1px solid ${C.line}`, display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-sans)', transition: 'width 200ms' }}>
      <Link href="/" aria-label="Seller OS, go to Home" title="Home" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: collapsed ? 0 : '4px 10px', justifyContent: collapsed ? 'center' : 'flex-start', textDecoration: 'none', color: 'inherit' }}>
        {/* Original Aampere files only (brand.aampere.com/logo): white monochrome on the dark nav, product name below the logo */}
        {collapsed
          ? <img src="/brand/aampere-symbol-white.svg" alt="Aampere" style={{ height: 24, width: 'auto', display: 'block' }} />
          : <span style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <img src="/brand/aampere-logo-primary-white.svg" alt="Aampere" style={{ height: 30, width: 'auto', display: 'block', alignSelf: 'flex-start' }} />
              <span style={{ fontSize: 19, lineHeight: '24px', fontWeight: 600, letterSpacing: '-0.01em', color: C.white }}>Seller OS</span>
            </span>}
      </Link>

      <nav aria-label="Pages" style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Link href="/" className="sos-navlink" aria-current={path === '/' ? 'page' : undefined} title="Home" style={item(path === '/')}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={path === '/' ? C.mint : '#98a2b3'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></svg>
          {!collapsed && 'Home'}
        </Link>
        {collapsed ? <div style={{ height: 1, background: C.line, margin: '14px 6px' }} /> : <div style={{ margin: '22px 10px 8px', fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: C.dim }}>Dashboard</div>}
        {VIEWS.map((v) => {
          const active = onWall && (tab || 'overview') === v.id;
          return (
            <Link key={v.id} href={'/wall?tab=' + v.id} onClick={pick(v.id)} className="sos-navlink" aria-current={active ? 'page' : undefined} title={(v.code ? v.code + ' · ' : '') + v.name} style={item(active)}>
              {collapsed ? <span className="sos-mono" style={{ fontSize: 12, color: active ? C.white : '#98a2b3' }}>{v.short}</span> : <>
                <span className="sos-mono" style={{ width: 20, fontSize: 12, color: active ? C.mint : C.dim }}>{v.code}</span>
                <span style={{ flex: 1 }}>{v.name}</span>
              </>}
              {al[v.id] && <span aria-label="worth a look" style={{ width: 6, height: 6, borderRadius: 999, background: C.amber, display: 'inline-block', position: collapsed ? 'absolute' : 'static', top: 8, right: 10 }} />}
            </Link>
          );
        })}
      </nav>

      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10, padding: collapsed ? 0 : '0 10px', alignItems: collapsed ? 'center' : 'stretch' }}>
        {!collapsed && <>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: C.text }}><span className="sos-live" style={{ width: 8, height: 8, borderRadius: 999, background: C.mint, display: 'inline-block' }} />{st.time ? 'Updated ' + st.time : 'Not loaded yet'}</span>
          {st.note && <span style={{ fontSize: 12, color: C.amber }}>{st.note}</span>}
        </>}
        {collapsed && <span title={(st.time ? 'Updated ' + st.time : '') + (st.note ? ' · ' + st.note : '')} className="sos-live" style={{ width: 8, height: 8, borderRadius: 999, background: st.note ? C.amber : C.mint, display: 'inline-block' }} />}
        <button onClick={onToggle} aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'} title={collapsed ? 'Expand' : 'Collapse'} className="sos-navlink" style={{ height: 36, width: collapsed ? 40 : 'auto', display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'flex-start', gap: 8, padding: collapsed ? 0 : '0 8px', marginLeft: collapsed ? 0 : -8, border: 0, borderRadius: 8, background: 'transparent', color: C.dim, fontFamily: 'var(--font-sans)', fontSize: 13, cursor: 'pointer' }}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: collapsed ? 'rotate(180deg)' : 'none' }}><path d="M15 6l-6 6 6 6" /></svg>
          {!collapsed && 'Collapse'}
        </button>
      </div>
    </aside>
  );
}
