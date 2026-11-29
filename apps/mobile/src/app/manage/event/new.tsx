import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { CalendarPlus, Video } from 'lucide-react-native';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { CourseSelect } from '@/components/instructor/InstructorParts';
import { AppButton, AppCard, AppInput, AppText, Chip, ChipRow, Screen, SegmentedControl, Select, StickyFooter, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { newRoomCode } from '@/lib/chat';
import { formatDateTime, weekdayShort } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { eventStart, validateEvent } from '@/lib/instructor';
import { teachingService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';

const TIMES = ['07:00', '09:00', '13:00', '15:00', '18:00', '19:30'];
const DURATIONS = [45, 60, 90, 120];

/** Tạo buổi học trực tuyến / sự kiện: chọn nhanh ngày-giờ, tự sinh phòng Jitsi hoặc dán link Meet/Zoom. */
export default function NewEventScreen() {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [courseId, setCourseId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'CLASS_SESSION' | 'COURSE_EVENT'>('CLASS_SESSION');
  const [day, setDay] = useState(0);
  const [time, setTime] = useState('19:30');
  const [duration, setDuration] = useState(90);
  const [jitsi, setJitsi] = useState(true);
  const [meetingUrl, setMeetingUrl] = useState('');
  const [location, setLocation] = useState('');
  const [mandatory, setMandatory] = useState(false);
  const [touched, setTouched] = useState(false);

  const start = eventStart(day, time);
  const errors = validateEvent({ title, start, durationMinutes: duration, meetingUrl: jitsi ? '' : meetingUrl });
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return { offset: i, label: i === 0 ? 'Hôm nay' : i === 1 ? 'Ngày mai' : `${weekdayShort(d)} ${d.getDate()}/${d.getMonth() + 1}` };
  });

  const create = useMutation({
    mutationFn: () => {
      const begin = start as Date;
      const end = new Date(begin.getTime() + duration * 60_000);
      const isOnline = type === 'CLASS_SESSION';
      return teachingService.createEvent({
        course_id: courseId as string,
        title: title.trim(),
        event_type: type,
        start_time: begin.toISOString(),
        end_time: end.toISOString(),
        meeting_url: isOnline ? (jitsi ? `https://meet.jit.si/${newRoomCode(courseId as string)}` : meetingUrl.trim()) : undefined,
        location_or_url: !isOnline ? location.trim() : undefined,
        is_mandatory: mandatory,
      });
    },
    onSuccess: (event) => {
      haptics.success();
      toast(`Đã tạo "${event.title}" — sinh viên thấy trong lịch`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      router.back();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const submit = () => {
    setTouched(true);
    if (!courseId) return toast('Chọn khóa học cho buổi học', 'warning');
    if (errors.title || errors.time || errors.meeting) return;
    create.mutate();
  };

  return (
    <KeyboardAvoidingView className="flex-1" behavior="padding">
      <Screen
        back
        title="Tạo lịch học"
        footer={
          <StickyFooter>
            <View className="flex-1">
              <AppButton label="Tạo và thông báo" icon={CalendarPlus} size="lg" fullWidth loading={create.isPending} onPress={submit} />
            </View>
          </StickyFooter>
        }
      >
        <View className="gap-5 px-4 pt-2">
          <CourseSelect value={courseId} onChange={setCourseId} />
          <View className="gap-2">
            <AppText variant="label" tone="fg2">
              Loại
            </AppText>
            <SegmentedControl
              segments={[
                { value: 'CLASS_SESSION' as const, label: 'Trực tuyến' },
                { value: 'COURSE_EVENT' as const, label: 'Tại lớp / sự kiện' },
              ]}
              value={type}
              onChange={setType}
            />
          </View>
          <AppInput label="Tiêu đề" value={title} onChangeText={setTitle} onBlur={() => setTouched(true)} placeholder="VD: Ôn tập giữa kỳ — React Hooks" error={touched ? errors.title : null} />
          <View className="flex-row gap-2">
            <Select className="flex-1" label="Ngày" value={String(day)} onChange={(v) => setDay(Number(v))} options={days.map((d) => ({ value: String(d.offset), label: d.label }))} />
            <Select className="flex-1" label="Thời lượng" value={String(duration)} onChange={(v) => setDuration(Number(v))} options={DURATIONS.map((m) => ({ value: String(m), label: `${m} phút` }))} />
          </View>
          <View className="gap-2">
            <AppText variant="label" tone="fg2">
              Giờ bắt đầu
            </AppText>
            <ChipRow>
              {TIMES.map((t) => (
                <Chip key={t} label={t} selected={time === t} onPress={() => setTime(t)} />
              ))}
            </ChipRow>
            <AppInput label="Hoặc nhập giờ (HH:mm)" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" error={touched ? errors.time : null} />
          </View>
          {type === 'CLASS_SESSION' ? (
            <AppCard className="gap-3">
              <View className="flex-row items-center gap-3">
                <Video size={20} color={colors.cyan} />
                <AppText variant="bodyStrong" className="flex-1">
                  Tự tạo phòng Jitsi Meet
                </AppText>
                <Switch value={jitsi} onValueChange={setJitsi} trackColor={{ true: colors.primary, false: colors.border }} accessibilityLabel="Tự tạo phòng Jitsi Meet" />
              </View>
              {!jitsi ? <AppInput label="Link Google Meet / Zoom" value={meetingUrl} onChangeText={setMeetingUrl} autoCapitalize="none" keyboardType="url" placeholder="https://meet.google.com/…" error={touched ? errors.meeting : null} /> : (
                <AppText variant="caption" tone="muted">
                  Sinh viên bấm "Vào học" trong lịch để vào phòng ngay trong app.
                </AppText>
              )}
            </AppCard>
          ) : (
            <AppInput label="Địa điểm" value={location} onChangeText={setLocation} placeholder="VD: Phòng A2.04" />
          )}
          <View className="flex-row items-center gap-3">
            <AppText variant="body" className="flex-1">
              Bắt buộc tham dự
            </AppText>
            <Switch value={mandatory} onValueChange={setMandatory} trackColor={{ true: colors.primary, false: colors.border }} accessibilityLabel="Bắt buộc tham dự" />
          </View>
          {start ? (
            <AppText variant="caption" tone="muted">
              Diễn ra {formatDateTime(start)} – {formatDateTime(new Date(start.getTime() + duration * 60_000)).split(' · ')[0]}
            </AppText>
          ) : null}
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
