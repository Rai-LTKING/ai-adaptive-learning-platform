import { BookOpen, Flame, Inbox, Mail, Send, Sparkles, Trash2, Users } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { BarChart, Gauge, LineChart, RadarChart } from '@/components/charts/Charts';
import {
  AppButton,
  AppCard,
  AppInput,
  AppText,
  Avatar,
  Badge,
  BottomSheet,
  Chip,
  ChipRow,
  ConfirmSheet,
  Divider,
  EmptyState,
  ErrorState,
  ListItem,
  OtpInput,
  ProgressBar,
  ProgressRing,
  Screen,
  SearchBar,
  SectionHeader,
  SegmentedControl,
  SkeletonList,
  StatTile,
  TopTabs,
  useToast,
} from '@/components/ui';
import { MOCK_SCENARIOS, useDevStore } from '@/stores/dev';
import { useTheme } from '@/theme/ThemeProvider';
import { palettes, typography, type Palette, type TextVariant } from '@/theme/tokens';
import type { ThemePreference } from '@/stores/prefs';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-3 pt-6">
      <SectionHeader title={title} />
      <View className="gap-3 px-4">{children}</View>
    </View>
  );
}

/** Màn hình duyệt toàn bộ Component Kit ở mọi trạng thái × sáng/tối (chỉ dùng khi phát triển). */
export default function GalleryScreen() {
  const toast = useToast();
  const { scheme, preference, setPreference } = useTheme();
  const scenario = useDevStore((state) => state.scenario);
  const setScenario = useDevStore((state) => state.setScenario);
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a');
  const [segment, setSegment] = useState<'mine' | 'explore'>('mine');
  const [chips, setChips] = useState<string[]>(['all']);
  const [query, setQuery] = useState('');
  const [otp, setOtp] = useState('');
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [danger, setDanger] = useState(false);

  return (
    <Screen title="Component Gallery" subtitle={`Theme: ${scheme} · Mock: ${scenario}`} back>
      <Section title="Chế độ duyệt">
        <SegmentedControl<ThemePreference>
          segments={[
            { value: 'system', label: 'Tự động' },
            { value: 'light', label: 'Sáng' },
            { value: 'dark', label: 'Tối' },
          ]}
          value={preference}
          onChange={setPreference}
        />
        <AppText variant="caption" tone="muted">
          Kịch bản dữ liệu mock (áp dụng cho mọi màn hình):
        </AppText>
        <View className="flex-row flex-wrap gap-2">
          {MOCK_SCENARIOS.map((item) => (
            <Chip key={item.value} label={item.label} selected={scenario === item.value} onPress={() => setScenario(item.value)} />
          ))}
        </View>
      </Section>

      <Section title="Typography">
        {(Object.keys(typography) as TextVariant[]).map((variant) => (
          <AppText key={variant} variant={variant}>
            {variant} · Học tập thích ứng — ằ ẳ ẵ ữ ợ ỹ
          </AppText>
        ))}
      </Section>

      <Section title="Màu sắc">
        <View className="flex-row flex-wrap gap-2">
          {(Object.keys(palettes[scheme]) as (keyof Palette)[]).map((key) => (
            <View key={key} className="w-[30%] gap-1">
              <View className="h-10 rounded-md border border-border" style={{ backgroundColor: palettes[scheme][key] }} />
              <AppText variant="caption" tone="muted">
                {key}
              </AppText>
            </View>
          ))}
        </View>
      </Section>

      <Section title="Nút">
        <AppButton label="Tiếp tục học" icon={BookOpen} fullWidth size="lg" onPress={() => toast('Đã bấm nút chính', 'success')} />
        <View className="flex-row flex-wrap gap-2">
          <AppButton label="Phụ" variant="secondary" />
          <AppButton label="Nhẹ" variant="soft" />
          <AppButton label="Chữ" variant="ghost" />
          <AppButton label="Xóa" variant="danger" icon={Trash2} />
          <AppButton label="Đang lưu" loading />
          <AppButton label="Tắt" disabled />
          <AppButton label="Nhỏ" size="sm" variant="soft" />
        </View>
      </Section>

      <Section title="Ô nhập">
        <AppInput label="Email" placeholder="ten@iuh.edu.vn" icon={Mail} keyboardType="email-address" autoCapitalize="none" />
        <AppInput label="Mật khẩu" password hint="Ít nhất 8 ký tự, có chữ hoa, số và ký tự đặc biệt." />
        <AppInput label="Mã sinh viên" error="Mã sinh viên gồm 8 chữ số." defaultValue="2201" />
        <AppInput label="Nhận xét" multiline placeholder="Viết nhận xét cho sinh viên" />
        <SearchBar value={query} onChangeText={setQuery} placeholder="Tìm khóa học" />
        <OtpInput value={otp} onChange={setOtp} onComplete={() => toast('Đủ 6 số — tự gửi mã', 'info')} />
      </Section>

      <Section title="Badge, Chip, Tab">
        <View className="flex-row flex-wrap gap-2">
          <Badge label="Bản nháp" />
          <Badge label="Đã xuất bản" tone="success" />
          <Badge label="Nguy cơ cao" tone="danger" icon={Flame} />
          <Badge label="Sắp tới hạn" tone="warning" />
          <Badge label="AI" tone="cyan" icon={Sparkles} />
          <Badge label="Đang học" tone="primary" />
        </View>
        <ChipRow>
          {['all', 'beginner', 'intermediate', 'advanced'].map((value) => (
            <Chip key={value} label={value} selected={chips.includes(value)} onPress={() => setChips([value])} />
          ))}
        </ChipRow>
        <SegmentedControl
          segments={[
            { value: 'mine', label: 'Của tôi', badge: 3 },
            { value: 'explore', label: 'Khám phá' },
          ]}
          value={segment}
          onChange={setSegment}
        />
      </Section>
      <View className="pt-4">
        <TopTabs
          tabs={[
            { value: 'a', label: 'Tổng quan' },
            { value: 'b', label: 'Nội dung' },
            { value: 'c', label: 'Điểm' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      <Section title="Danh sách & thẻ">
        <AppCard padded={false}>
          <ListItem title="Lập trình Web nâng cao" subtitle="12 bài học · 68% hoàn thành" icon={BookOpen} onPress={() => undefined} />
          <Divider inset={68} />
          <ListItem title="Nguyễn Văn An" subtitle="Đang trực tuyến" left={<Avatar name="Nguyễn Văn An" online />} onPress={() => undefined} />
          <Divider inset={68} />
          <ListItem title="Xóa hội thoại" icon={Trash2} destructive onPress={() => setDanger(true)} />
        </AppCard>
        <View className="flex-row gap-3">
          <StatTile label="Khóa đang mở" value={6} icon={BookOpen} hint="+1 tuần này" />
          <StatTile label="Sinh viên" value="248" icon={Users} tone="violet" />
        </View>
      </Section>

      <Section title="Tiến độ">
        <ProgressBar value={68} label="Tiến độ khóa học" />
        <ProgressBar value={35} tone="warning" />
        <View className="flex-row gap-6">
          <ProgressRing value={68} caption="Hoàn thành" />
          <ProgressRing value={92} size={84} tone="success" caption="Mục tiêu" />
        </View>
      </Section>

      <Section title="Biểu đồ">
        <AppCard>
          <RadarChart
            data={[
              { label: 'HTML/CSS', value: 0.86 },
              { label: 'JavaScript', value: 0.72 },
              { label: 'React', value: 0.48 },
              { label: 'REST API', value: 0.64 },
              { label: 'Database', value: 0.38 },
            ]}
          />
        </AppCard>
        <AppCard>
          <LineChart values={[12, 30, 18, 45, 0, 25, 60, 42, 38, 20, 55, 61, 40, 48]} labels={['13/10', '26/10']} unit=" phút" />
        </AppCard>
        <AppCard>
          <Gauge value={72} label="Engagement" />
        </AppCard>
        <AppCard>
          <BarChart
            data={[
              { label: 'AI Tutor', value: 182400 },
              { label: 'Sinh câu hỏi', value: 96400, tone: 'violet' },
              { label: 'Tóm tắt', value: 51000, tone: 'cyan' },
            ]}
            unit=" token"
          />
        </AppCard>
      </Section>

      <Section title="Trạng thái">
        <AppCard padded={false}>
          <SkeletonList count={2} />
        </AppCard>
        <AppCard padded={false}>
          <EmptyState icon={Inbox} title="Chưa có thông báo" body="Thông báo về bài tập, điểm và lịch học sẽ xuất hiện ở đây." compact />
        </AppCard>
        <AppCard padded={false}>
          <ErrorState compact onRetry={() => toast('Đang thử lại…')} />
        </AppCard>
      </Section>

      <Section title="Sheet & Toast">
        <AppButton label="Mở bottom sheet" variant="secondary" onPress={() => setSheet(true)} />
        <AppButton label="Xác nhận nộp bài" variant="secondary" onPress={() => setConfirm(true)} />
        <View className="flex-row flex-wrap gap-2">
          <AppButton label="Toast lỗi" size="sm" variant="soft" onPress={() => toast('Chưa lưu được, vui lòng thử lại.', 'error')} />
          <AppButton label="Toast cảnh báo" size="sm" variant="soft" onPress={() => toast('Còn 2 phút làm bài', 'warning')} />
        </View>
      </Section>

      <BottomSheet visible={sheet} onClose={() => setSheet(false)} title="Bảng câu hỏi" subtitle="Vuốt xuống để đóng" footer={<AppButton label="Gửi" icon={Send} fullWidth size="lg" onPress={() => setSheet(false)} />}>
        <AppText>Nội dung sheet đặt ở vùng ngón cái, có thể cuộn khi dài.</AppText>
        <AppInput label="Ghi chú" />
      </BottomSheet>
      <ConfirmSheet
        visible={confirm}
        title="Nộp bài kiểm tra?"
        message="Bạn còn 2 câu chưa trả lời. Sau khi nộp sẽ không sửa được."
        confirmLabel="Nộp bài"
        cancelLabel="Làm tiếp"
        onConfirm={() => {
          setConfirm(false);
          toast('Đã nộp bài', 'success');
        }}
        onCancel={() => setConfirm(false)}
      />
      <ConfirmSheet
        visible={danger}
        title="Xóa hội thoại?"
        message="Toàn bộ tin nhắn sẽ bị xóa phía bạn."
        confirmLabel="Xóa hội thoại"
        tone="danger"
        typeToConfirm="XOA"
        onConfirm={() => setDanger(false)}
        onCancel={() => setDanger(false)}
      />
    </Screen>
  );
}
