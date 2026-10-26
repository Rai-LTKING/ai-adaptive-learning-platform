import { fireEvent, render, screen } from '@testing-library/react-native';
import { Inbox } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { Badge } from '@/components/ui/Badge';
import { StillMotion } from '@/components/ui/Motion';
import { PressableScale } from '@/components/ui/PressableScale';
import { Select } from '@/components/ui/Select';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { QueryView } from '@/components/ui/QueryView';
import { AppText, keepNumbersTogether } from '@/components/ui/AppText';
import { ApiError } from '@/lib/api/errors';

describe('UI kit', () => {
  it('fires the button action and exposes its label', async () => {
    const onPress = jest.fn();
    await render(<AppButton label="Nộp bài" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Nộp bài' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not fire while loading', async () => {
    const onPress = jest.fn();
    await render(<AppButton label="Đang lưu" loading onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Đang lưu' }));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('renders badges with text, not colour alone', async () => {
    await render(<Badge label="Nguy cơ cao" tone="danger" />);
    expect(screen.getByText('Nguy cơ cao')).toBeTruthy();
  });

  it('empty state offers a next step', async () => {
    const onAction = jest.fn();
    await render(<EmptyState icon={Inbox} title="Chưa có khóa học" actionLabel="Khám phá khóa học" onAction={onAction} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Khám phá khóa học' }));
    expect(onAction).toHaveBeenCalled();
  });

  it('error state always has a retry', async () => {
    const onRetry = jest.fn();
    await render(<ErrorState onRetry={onRetry} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('QueryView', () => {
  const base = { refetch: jest.fn(), isRefetching: false, error: null };

  it('shows the skeleton while loading', async () => {
    await render(<QueryView query={{ ...base, data: undefined, isPending: true, isError: false }} skeleton={<AppText>skeleton</AppText>}>{() => <AppText>data</AppText>}</QueryView>);
    expect(screen.getByText('skeleton')).toBeTruthy();
  });

  it('shows the server message with retry on error', async () => {
    await render(
      <QueryView query={{ ...base, data: undefined, isPending: false, isError: true, error: new ApiError('Khóa học không tồn tại', 404) }}>{() => <AppText>data</AppText>}</QueryView>,
    );
    expect(screen.getByText('Khóa học không tồn tại')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    expect(base.refetch).toHaveBeenCalled();
  });

  it('shows the empty state for empty lists', async () => {
    await render(
      <QueryView query={{ ...base, data: [] as number[], isPending: false, isError: false }} empty={{ icon: Inbox, title: 'Trống trơn' }}>
        {() => <AppText>data</AppText>}
      </QueryView>,
    );
    expect(screen.getByText('Trống trơn')).toBeTruthy();
  });

  it('keeps stale data visible when a refetch fails', async () => {
    await render(
      <QueryView query={{ ...base, data: [1], isPending: false, isError: true, error: new ApiError('x', 0) }} empty={{ icon: Inbox, title: 'Trống' }}>
        {(data) => <AppText>{`có ${data.length} mục`}</AppText>}
      </QueryView>,
    );
    expect(screen.getByText('có 1 mục')).toBeTruthy();
  });
});

describe('PressableScale', () => {
  it('hands className straight to the native Pressable and only adds a press transform', async () => {
    const onPress = jest.fn();
    await render(
      <PressableScale accessibilityLabel="Thẻ" className="flex-row rounded-2xl border bg-surface p-3" style={{ minHeight: 60 }} onPress={onPress}>
        <AppText>Nội dung</AppText>
      </PressableScale>,
    );
    const button = screen.getByRole('button', { name: 'Thẻ' });
    // Regression: bản bọc Reanimated làm style động ghi đè mất style của className trên máy thật.
    expect(button.props.className ?? button.parent?.props.className).toContain('flex-row');
    await fireEvent(button, 'pressIn');
    expect(JSON.stringify(button.props.style)).toContain('"scale":0.97');
    await fireEvent(button, 'pressOut');
    expect(JSON.stringify(button.props.style)).not.toContain('scale');
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalled();
  });
});

describe('StillMotion', () => {
  it('drops the press scale inside a quiz-style still zone but keeps visual feedback', async () => {
    await render(
      <StillMotion>
        <PressableScale accessibilityLabel="Đáp án A" onPress={() => undefined}>
          <AppText>A</AppText>
        </PressableScale>
      </StillMotion>,
    );
    const button = screen.getByRole('button', { name: 'Đáp án A' });
    await fireEvent(button, 'pressIn');
    expect(JSON.stringify(button.props.style)).not.toContain('scale');
    expect(JSON.stringify(button.props.style)).toContain('"opacity":0.85');
  });
});

describe('Select (combo box)', () => {
  const options = [
    { value: 'ALL', label: 'Mọi vai trò', count: 10 },
    { value: 'STUDENT', label: 'Sinh viên', count: 5 },
    { value: 'INSTRUCTOR', label: 'Giảng viên', count: 4 },
  ];

  it('shows the label with the current choice and picks a new one from the sheet', async () => {
    const onChange = jest.fn();
    await render(<Select label="Vai trò" value="ALL" options={options} onChange={onChange} />);
    const field = screen.getByRole('button', { name: 'Vai trò: Mọi vai trò' });
    expect(screen.queryByRole('radio', { name: 'Sinh viên, 5' })).toBeNull();
    await fireEvent.press(field);
    expect(screen.getByRole('radio', { name: 'Mọi vai trò, 10' }).props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'Sinh viên, 5' }));
    expect(onChange).toHaveBeenCalledWith('STUDENT');
  });

  it('filters long lists with the built-in search', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ value: `c${i}`, label: i === 7 ? 'Lập trình Web nâng cao' : `Khóa ${i}`, description: `IT${i}` }));
    await render(<Select label="Khóa học" value={null} placeholder="Chọn khóa học" options={many} onChange={() => undefined} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Khóa học: Chọn khóa học' }));
    await fireEvent.changeText(screen.getByLabelText('Tìm khóa học'), 'web');
    expect(screen.getByRole('radio', { name: 'Lập trình Web nâng cao' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Khóa 1' })).toBeNull();
  });
});

describe('keepNumbersTogether', () => {
  it('glues a number to the word after it so "4 ngày" never splits across lines', () => {
    expect(keepNumbersTogether('Không vào học 9 ngày liên tiếp')).toBe('Không vào học 9 ngày liên tiếp');
    expect(keepNumbersTogether('Nộp trễ 2/3 bài tập · 1 giờ 50 phút')).toBe('Nộp trễ 2/3 bài tập · 1 giờ 50 phút');
    expect(keepNumbersTogether('22693388 · học hôm nay')).toBe('22693388 · học hôm nay');
  });

  it('is applied by AppText while text queries still match normal spaces', async () => {
    await render(<AppText>Còn 4 ngày</AppText>);
    expect(screen.getByText('Còn 4 ngày').props.children).toBe('Còn 4 ngày');
  });
});
