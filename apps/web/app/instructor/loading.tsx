import { DashboardSkeleton } from '../../components/ui/Skeletons';

// Hiện ngay khi chuyển sang khu này, trong lúc trang tải (Next.js App Router).
export default function Loading() {
  return <DashboardSkeleton />;
}
