'use client';
import Fit from '@/components/Fit';
import LiveData from '@/components/LiveData';

const loadHome = () => import('@/components/Home');

export default function HomeClient() {
  return (
    <Fit width={1440} height={1080}>
      <LiveData load={loadHome}>{(HomeView) => <HomeView />}</LiveData>
    </Fit>
  );
}
