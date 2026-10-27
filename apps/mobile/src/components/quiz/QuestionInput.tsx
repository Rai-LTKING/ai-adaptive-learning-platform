import { memo } from 'react';
import { QUESTION_TYPE_LABELS } from '@khoaluanlms/quiz-domain';
import { Info } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/ui';
import { questionType } from '@/lib/quiz-answer';
import { useTheme } from '@/theme/ThemeProvider';
import { CodeAnswer, HotspotAnswer } from './renderers/AdvancedRenderers';
import { BinaryChoice, ChoiceList, DropdownAnswer, FillBlank, LikertAnswer, NumericAnswer, RatingAnswer, TextAnswer } from './renderers/BasicRenderers';
import { DragDropAnswer, FileUploadAnswer, MatchingAnswer, OrderingAnswer } from './renderers/StructuredRenderers';
import type { RendererProps } from './renderers/types';

export function typeLabel(type: string): string {
  return QUESTION_TYPE_LABELS[questionType({ type: type as never })];
}

/** Chọn renderer theo loại câu hỏi của @khoaluanlms/quiz-domain. */
export const QuestionInput = memo(function QuestionInput(props: RendererProps) {
  const { colors } = useTheme();
  switch (questionType(props.question)) {
    case 'SINGLE_CHOICE':
    case 'MULTIPLE_CHOICE':
    case 'IMAGE_CHOICE':
      return <ChoiceList {...props} />;
    case 'TRUE_FALSE':
    case 'YES_NO':
      return <BinaryChoice {...props} />;
    case 'SHORT_ANSWER':
    case 'ESSAY':
      return <TextAnswer {...props} />;
    case 'FILL_BLANK':
      return <FillBlank {...props} />;
    case 'NUMERIC':
      return <NumericAnswer {...props} />;
    case 'DROPDOWN':
      return <DropdownAnswer {...props} />;
    case 'RATING':
      return <RatingAnswer {...props} />;
    case 'LIKERT':
      return <LikertAnswer {...props} />;
    case 'MATCHING':
      return <MatchingAnswer {...props} />;
    case 'ORDERING':
      return <OrderingAnswer {...props} />;
    case 'DRAG_DROP':
      return <DragDropAnswer {...props} />;
    case 'FILE_UPLOAD':
      return <FileUploadAnswer {...props} />;
    case 'HOTSPOT':
      return <HotspotAnswer {...props} />;
    case 'CODE':
      return <CodeAnswer {...props} />;
    default:
      return (
        <View className="flex-row gap-2 rounded-card bg-warning-soft p-3">
          <Info size={18} color={colors.warning} />
          <AppText variant="body" tone="fg2" className="flex-1">
            Dạng câu "{typeLabel(String(props.question.type))}" chưa hỗ trợ trên điện thoại. Hãy mở bài trên web để trả lời câu này.
          </AppText>
        </View>
      );
  }
});

/** Gợi ý ngắn cách trả lời theo loại câu (hiện ở đầu khung "Câu trả lời của bạn"). */
export function answerHint(type: string): string {
  switch (questionType({ type: type as never })) {
    case 'SINGLE_CHOICE':
    case 'IMAGE_CHOICE':
      return 'Chọn một đáp án đúng nhất';
    case 'MULTIPLE_CHOICE':
      return 'Có thể chọn nhiều đáp án';
    case 'TRUE_FALSE':
      return 'Nhận định này đúng hay sai?';
    case 'YES_NO':
      return 'Chọn Có hoặc Không';
    case 'SHORT_ANSWER':
      return 'Nhập câu trả lời ngắn';
    case 'ESSAY':
      return 'Trình bày bài làm của bạn';
    case 'FILL_BLANK':
      return 'Điền vào từng chỗ trống';
    case 'NUMERIC':
      return 'Nhập đáp số';
    case 'DROPDOWN':
      return 'Chọn giá trị cho từng ô';
    case 'RATING':
    case 'LIKERT':
      return 'Chọn mức độ phù hợp với bạn';
    case 'MATCHING':
      return 'Ghép mỗi mục bên trái với mục bên phải';
    case 'ORDERING':
      return 'Sắp xếp theo đúng thứ tự';
    case 'DRAG_DROP':
      return 'Đưa mỗi thẻ vào đúng vùng';
    case 'FILE_UPLOAD':
      return 'Tải lên tệp bài làm';
    case 'HOTSPOT':
      return 'Chạm vào vị trí đúng trên hình';
    case 'CODE':
      return 'Viết mã nguồn theo yêu cầu';
    default:
      return 'Trả lời câu hỏi';
  }
}
