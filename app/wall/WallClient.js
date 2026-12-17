'use client';
import dynamic from 'next/dynamic';
import Fit from '@/components/Fit';

const WallView = dynamic(() => import('@/components/Wall'), { ssr: false });

export default function WallClient() {
  return (
    <Fit width={1920} height={1080}>
      <WallView />
    </Fit>
  );
}
