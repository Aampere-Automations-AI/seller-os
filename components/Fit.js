'use client';
// Scales a fixed-size design (e.g. 1920x1080) to fit the area it sits in, keeping its aspect ratio.
// It measures its own box, so it fits next to the app nav, not the whole window.
import { useEffect, useRef, useState } from 'react';

export default function Fit({ width, height, align = 'center', children }) {
  const box = useRef(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current;
    const update = () => setScale(Math.min(el.clientWidth / width, el.clientHeight / height));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height]);
  return (
    <div ref={box} style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: align, overflow: 'hidden', background: 'transparent' }}>
      <div style={{ width: width * scale, height: height * scale, flexShrink: 0, visibility: scale ? 'visible' : 'hidden' }}>
        <div style={{ width, height, transform: `scale(${scale || 1})`, transformOrigin: '0 0' }}>{children}</div>
      </div>
    </div>
  );
}
