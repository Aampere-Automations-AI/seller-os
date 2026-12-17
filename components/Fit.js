'use client';
// Scales a fixed-size design (e.g. 1920x1080) to fit the window, centred, keeping its aspect ratio.
import { useEffect, useState } from 'react';

export default function Fit({ width, height, children }) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const update = () => setScale(Math.min(window.innerWidth / width, window.innerHeight / height));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [width, height]);
  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', background: '#101828' }}>
      <div style={{ width: width * scale, height: height * scale, flexShrink: 0 }}>
        <div style={{ width, height, transform: `scale(${scale})`, transformOrigin: '0 0' }}>{children}</div>
      </div>
    </div>
  );
}
