import { fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { QuestionInput } from '@/components/quiz/QuestionInput';
import { QuestionContent } from '@/components/quiz/QuestionContent';
import { deliver, fullQuestions } from '@/mocks/quiz';
import type { AnswerValue, DeliveredQuestion } from '@/types/quiz';

const q = (type: string) => deliver(fullQuestions.find((item) => item.type === type)!) as DeliveredQuestion;

async function setup(type: string, value?: AnswerValue) {
  const onChange = jest.fn();
  await render(
    <GestureHandlerRootView>
      <QuestionInput question={q(type)} value={value} onChange={onChange} />
    </GestureHandlerRootView>,
  );
  return onChange;
}

describe('quiz renderers — wave 1', () => {
  it('SINGLE_CHOICE selects one option', async () => {
    const onChange = await setup('SINGLE_CHOICE');
    await fireEvent.press(screen.getByRole('radio', { name: 'B. PATCH' }));
    expect(onChange).toHaveBeenCalledWith({ optionId: 'B' });
  });

  it('MULTIPLE_CHOICE toggles options', async () => {
    const onChange = await setup('MULTIPLE_CHOICE', { optionIds: ['A'] });
    await fireEvent.press(screen.getByRole('checkbox', { name: 'B. useEffect' }));
    expect(onChange).toHaveBeenCalledWith({ optionIds: ['A', 'B'] });
    await fireEvent.press(screen.getByRole('checkbox', { name: 'A. useState' }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it('IMAGE_CHOICE renders image cards', async () => {
    const onChange = await setup('IMAGE_CHOICE');
    await fireEvent.press(screen.getByRole('radio', { name: 'A. Biểu đồ' }));
    expect(onChange).toHaveBeenCalledWith({ optionId: 'A' });
  });

  it('TRUE_FALSE and YES_NO use two large buttons', async () => {
    const onChange = await setup('TRUE_FALSE');
    await fireEvent.press(screen.getByRole('radio', { name: 'Sai' }));
    expect(onChange).toHaveBeenCalledWith({ value: 'false' });
    const onYesNo = await setup('YES_NO');
    await fireEvent.press(screen.getByRole('radio', { name: 'Không' }));
    expect(onYesNo).toHaveBeenCalledWith({ value: 'no' });
  });

  it('SHORT_ANSWER sends text', async () => {
    const onChange = await setup('SHORT_ANSWER');
    await fireEvent.changeText(screen.getByLabelText('Câu trả lời'), 'const');
    expect(onChange).toHaveBeenCalledWith({ text: 'const' });
  });

  it('ESSAY counts words against the required range', async () => {
    await setup('ESSAY', { text: 'một hai ba' });
    expect(screen.getByText('3 từ · yêu cầu 150–300 từ')).toBeTruthy();
  });

  it('FILL_BLANK keeps every blank', async () => {
    const onChange = await setup('FILL_BLANK', { blanks: { b1: '404' } });
    await fireEvent.changeText(screen.getByLabelText('Created'), '201');
    expect(onChange).toHaveBeenCalledWith({ blanks: { b1: '404', b2: '201' } });
  });

  it('NUMERIC accepts a decimal comma', async () => {
    const onChange = await setup('NUMERIC');
    await fireEvent.changeText(screen.getByLabelText('Đáp số'), '2,5');
    expect(onChange).toHaveBeenCalledWith({ value: 2.5 });
    expect(screen.getByText('giây')).toBeTruthy();
  });

  it('DROPDOWN picks from a bottom sheet', async () => {
    const onChange = await setup('DROPDOWN');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu trạng thái cục bộ của component: chưa chọn' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'useState' }));
    expect(onChange).toHaveBeenCalledWith({ selections: { d1: 'x1' } });
  });

  it('RATING picks a star value', async () => {
    const onChange = await setup('RATING');
    await fireEvent.press(screen.getByRole('radio', { name: '4 trên 5' }));
    expect(onChange).toHaveBeenCalledWith({ value: 4 });
  });

  it('LIKERT answers per statement', async () => {
    const onChange = await setup('LIKERT');
    await fireEvent.press(screen.getByRole('radio', { name: 'Bài giảng dễ theo dõi: Đồng ý' }));
    expect(onChange).toHaveBeenCalledWith({ responses: { s1: '4' } });
  });

  it('renders text and code content blocks', async () => {
    await render(<QuestionContent content="Đề bài" blocks={[{ id: 'c', type: 'code', language: 'js', code: 'let x = 1;' }]} />);
    expect(screen.getByText('Đề bài')).toBeTruthy();
    expect(screen.getByText('let x = 1;')).toBeTruthy();
  });
});

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///so-do.pdf', name: 'so-do.pdf', mimeType: 'application/pdf', size: 2048 }] })),
}));

describe('quiz renderers — wave 2', () => {
  it('MATCHING pairs a left item with a right item', async () => {
    const onChange = await setup('MATCHING');
    await fireEvent.press(screen.getByRole('button', { name: 'Mục JWT' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ghép với Token tự chứa thông tin xác thực' }));
    expect(onChange).toHaveBeenCalledWith({ pairs: [{ leftId: 'l1', rightId: 'r2' }] });
  });

  it('ORDERING moves items with the arrow buttons', async () => {
    const onChange = await setup('ORDERING');
    await fireEvent.press(screen.getByRole('button', { name: 'Đưa "Middleware xác thực" xuống' }));
    expect(onChange).toHaveBeenCalledWith({ order: ['o2', 'o1', 'o3', 'o4'] });
  });

  it('DRAG_DROP places a picked card into a zone', async () => {
    const onChange = await setup('DRAG_DROP');
    await fireEvent.press(screen.getByRole('button', { name: 'Chọn thẻ React' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Vùng Giao diện' }));
    expect(onChange).toHaveBeenCalledWith({ placements: [{ itemId: 'i1', zoneId: 'z1' }] });
  });

  it('FILE_UPLOAD validates, uploads and stores the file URL', async () => {
    const onChange = await setup('FILE_UPLOAD');
    await fireEvent.press(screen.getByRole('button', { name: 'Chọn tệp bài làm' }));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'so-do.pdf', mimeType: 'application/pdf', size: 2048 }));
  });
});

describe('quiz renderers — wave 3', () => {
  it('HOTSPOT records a normalised point where the image is tapped', async () => {
    const onChange = await setup('HOTSPOT');
    const image = screen.getByRole('imagebutton');
    await fireEvent(image, 'layout', { nativeEvent: { layout: { width: 200, height: 150, x: 0, y: 0 } } });
    await fireEvent.press(image, { nativeEvent: { locationX: 100, locationY: 30 } });
    expect(onChange).toHaveBeenCalledWith({ point: { x: 0.5, y: 0.2 } });
  });

  it('CODE edits source, switches language and inserts special keys', async () => {
    const onChange = await setup('CODE', { language: 'javascript', code: 'x' });
    await fireEvent.changeText(screen.getByLabelText('Trình soạn mã JavaScript'), 'console.log(1)');
    expect(onChange).toHaveBeenCalledWith({ language: 'javascript', code: 'console.log(1)' });
    await fireEvent.press(screen.getByRole('button', { name: 'Python' }));
    expect(onChange).toHaveBeenLastCalledWith({ language: 'python', code: 'x' });
    await fireEvent.press(screen.getByRole('button', { name: 'Chèn ;' }));
    expect(onChange).toHaveBeenLastCalledWith({ language: 'javascript', code: 'x;' });
  });

  it('every one of the 18 question types has a dedicated renderer', async () => {
    for (const question of fullQuestions) {
      const view = await render(
        <GestureHandlerRootView>
          <QuestionInput question={deliver(question)} value={undefined} onChange={jest.fn()} />
        </GestureHandlerRootView>,
      );
      expect(screen.queryByText(/chưa hỗ trợ trên điện thoại/)).toBeNull();
      await view.unmount();
    }
  });
});
