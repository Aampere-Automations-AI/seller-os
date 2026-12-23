'use client';
import Fit from '@/components/Fit';
import LiveData from '@/components/LiveData';

const loadWall = () => import('@/components/Wall');

// The wall screen runs all day: reload every 30 minutes to pick up fresh data.
export default function WallClient() {
  return (
    <Fit width={1920} height={1080}>
      <LiveData load={loadWall} reloadMinutes={30}>{(WallView) => <WallView embedded />}</LiveData>
    </Fit>
  );
}
