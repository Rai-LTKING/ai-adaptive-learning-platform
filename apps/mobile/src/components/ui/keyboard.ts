/**
 * Xử lý bàn phím cho cả app (app chạy edge-to-edge: Android không co cửa sổ khi bàn phím hiện, nên ScrollView /
 * KeyboardAvoidingView của React Native để bàn phím che ô nhập).
 *
 * Component của react-native-keyboard-controller là component ngoài: phải đăng ký với NativeWind thì `className`,
 * `contentContainerClassName` mới thành style (không đăng ký thì mất `flex-1`, màu nền...). Module này được nạp từ
 * AppProviders trước khi render màn nào.
 */
import { cssInterop } from 'nativewind';
import { KeyboardAvoidingView, KeyboardAwareScrollView } from 'react-native-keyboard-controller';

cssInterop(KeyboardAvoidingView, { className: 'style' });
cssInterop(KeyboardAwareScrollView, { className: 'style', contentContainerClassName: 'contentContainerStyle' });

/** ScrollView tự cuộn ô đang gõ lên trên bàn phím (khoảng cách 24px). */
export { KeyboardAwareScrollView as KeyboardScrollView };
export const KEYBOARD_BOTTOM_OFFSET = 24;
