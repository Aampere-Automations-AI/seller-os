'use client';
import dynamic from 'next/dynamic';
import Fit from '@/components/Fit';

const HomeView = dynamic(() => import('@/components/Home'), { ssr: false });

export default function HomeClient() {
  return (
    <Fit width={1440} height={1080}>
      <HomeView />
    </Fit>
  );
}
