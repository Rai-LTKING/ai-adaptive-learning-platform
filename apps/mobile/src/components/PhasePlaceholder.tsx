import { Construction } from 'lucide-react-native';
import { EmptyState, Screen } from '@/components/ui';

/** Màn hình tạm trong lúc phát triển theo từng phase. */
export function PhasePlaceholder({ title }: { title: string }) {
  return (
    <Screen title={title} large>
      <EmptyState icon={Construction} title="Đang hoàn thiện" body="Màn hình này sẽ có ở phase tiếp theo." />
    </Screen>
  );
}
