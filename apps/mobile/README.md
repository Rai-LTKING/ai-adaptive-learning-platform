# Smart LMS Mobile (Expo)

React Native app for students, instructors and admins. Expo SDK 58, React 19, TypeScript strict, Expo Router, NativeWind v4.

`apps/mobile` is **not** an npm workspace: the web app pins React 18 at the repo root, so the mobile app keeps its own `node_modules` and `package-lock.json`. `metro.config.js` links `packages/quiz-domain` (TypeScript source) and forces a single copy of `react`, `react-native` and `zod`.

## Run on Expo Go

```bash
cd apps/mobile
npm install
cp .env.example .env      # EXPO_PUBLIC_USE_MOCK=1 by default
npx expo start            # scan the QR code with Expo Go (same Wi-Fi)
npx expo start --tunnel   # when the network blocks LAN traffic
```

### Mock mode

With `EXPO_PUBLIC_USE_MOCK=1` (or no `EXPO_PUBLIC_API_URL`) every screen reads typed fixtures from `src/mocks`, so the whole UI can be reviewed without Docker or the four services.

Demo sign-in (any password of 8+ characters):

| Role | Identifier |
|---|---|
| Student | `22692271` or `sv@iuh.edu.vn` |
| Instructor | `GV202601` or `gv@iuh.edu.vn` |
| Admin | `admin@iuh.edu.vn` |
| Student, first login (password change + email OTP) | `22690001` |
| Instructor waiting for approval | `gvmoi@iuh.edu.vn` |

Every OTP in mock mode is `123456`. In chats a classmate "types" and replies a moment after you send, and Profile → *Giả lập cuộc gọi họp nhóm* shows the incoming-meeting banner that opens the Jitsi room.

Open **Component Gallery** (`/dev/gallery`, also linked from Profile in dev builds) to switch the theme and the mock scenario — Normal, Slow (skeletons), Empty, Error (retry) and Offline (banner) — and every screen follows that scenario.

### Real backend

Set `EXPO_PUBLIC_USE_MOCK=0` and the four `EXPO_PUBLIC_*_URL` values. On a phone use the computer's LAN IP; on the Android emulator use `10.0.2.2`.

## Checks

```bash
npm run typecheck
npm test
npm run export:android   # bundles the Android JS with Metro to catch config errors
```
