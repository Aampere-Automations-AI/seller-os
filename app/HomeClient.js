'use client';
import Fit from '@/components/Fit';
import LiveData from '@/components/LiveData';

const loadHome = () => import('@/components/Home');

export default function HomeClient() {
  return (
    <Fit width={1192} height={900} align="flex-start">
      <LiveData load={loadHome}>{(HomeView) => <HomeView embedded />}</LiveData>
    </Fit>
  );
}
