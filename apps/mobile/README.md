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

With `EXPO_PUBLIC_USE_MOCK=1` (or, in a development build only, no `EXPO_PUBLIC_API_URL`) every screen reads typed fixtures from `src/mocks`, so the whole UI can be reviewed without Docker or the four services.

Demo sign-in (in mock mode any password of 8+ characters also works):

| Role | Identifier |
|---|---|
| Admin | `admin@lms.edu.vn` / `Admin@123456` |
| Instructor | `giangvien@lms.edu.vn` or `GV202601` / `Giangvien@123456` |
| Student | `22692271` or `sinhvien@lms.edu.vn` / `Sinhvien@123456` |
| Student, first login (password change + email OTP) | `22692272` / `123456789` |
| Instructor waiting for approval (mock only) | `gvmoi@lms.edu.vn` |

These are the same accounts the backend seed creates and the web login page fills in, so they also work against the real API. The login screen lists them as tap-to-fill cards.

Every OTP in mock mode is `123456`. In chats a classmate "types" and replies a moment after you send, and Profile → *Giả lập cuộc gọi họp nhóm* shows the incoming-meeting banner that opens the Jitsi room.

Open **Component Gallery** (`/dev/gallery`, also linked from Profile in dev builds) to switch the theme and the mock scenario — Normal, Slow (skeletons), Empty, Error (retry) and Offline (banner) — and every screen follows that scenario.

### Real backend (via API Gateway)

Set `EXPO_PUBLIC_USE_MOCK=0` and `EXPO_PUBLIC_GATEWAY_URL=http://<host>:8080` (or the individual `EXPO_PUBLIC_*_URL` values pointing to port `8080`). On a phone use the computer's LAN IP; on the Android emulator use `10.0.2.2`. A release build without `EXPO_PUBLIC_GATEWAY_URL` / `EXPO_PUBLIC_API_URL` shows a configuration error on the login screen instead of falling back to mock data.

After pulling changes to `babel.config.js` (per-icon lucide imports) start Metro with a clean cache: `npx expo start -c`.

To try the app against an isolated, seeded copy of the stack (database `lms_db_test`, never `lms_db`), from the repository root:

```bash
docker compose --env-file .env -f docker/docker-compose.yml up -d
node scripts/test-stack.mjs up        # creates + seeds lms_db_test, starts the 4 services
node scripts/test-stack.mjs sample    # optional: a semester of sample data (4 courses, ~90 students)
npm run e2e:mobile                    # mobile flows for all roles → docs/perf/e2e-mobile.md
node scripts/test-stack.mjs down
```

## Manual checklist on Expo Go (real backend)

Run through this on a phone after `npx expo start -c`, with the app pointed at the test stack above.

| # | Area | Steps | Expected |
|---|---|---|---|
| 1 | Sign-in | Log in as student `22692271`, instructor `giangvien@lms.edu.vn`, admin `admin@lms.edu.vn` | Each lands on its own home; no mock data |
| 2 | First login | Log in as `22692272` / `123456789` | Password change + email OTP steps, not the home screen |
| 3 | Student home | Open Home, pull to refresh | Hero, KPIs, courses and agenda load; streak/minutes appear |
| 4 | Offline start | Open the app once online, kill it, enable airplane mode, reopen | Courses, calendar and grades still show (cached), offline banner on |
| 5 | Lesson video | Play a lesson video for ~1 minute while watching the lms-api log | About one `video-progress` request every 8 s; seeking forward past watched time snaps back |
| 6 | Quiz | Start a quiz, answer, turn Wi-Fi off, answer more, turn it on, submit | Answers kept on device, "will sync" note while offline, submit succeeds; no animations or swipe-back on the quiz screen |
| 7 | Quiz timer | Watch the timer near the end | Only the timer ticks; typing an essay stays smooth; auto-submit at 0 |
| 8 | Chat | Open a conversation on two phones, send from one | Message appears on the other without refresh; typing indicator shows |
| 9 | Workspace | Open Chat tab then Kanban tab of the same group; move a task from the web | Kanban updates live after leaving the Chat tab |
| 10 | Reconnect | Put the app in background > 30 s, come back | Socket reconnects, notifications and chat list refresh |
| 11 | Reminder | Instructor sends a reminder to the student from the risk page | Student gets the notification live (bell badge updates) |
| 12 | Grading | Instructor → Chấm bài; grade a submission | Queue count drops by one; home KPI matches |
| 13 | Lock | Admin locks the student from the web or app | Student's next action shows the "account locked" sheet with the reason |
| 14 | Token refresh | Leave the student signed in past the access-token lifetime, then ask the AI Tutor | Answer streams normally (token refreshed, no sign-out) |
| 15 | Calendar | Open the calendar | Course names shown; only real meeting links get the "Trực tuyến" badge |
| 16 | Sign-out | Sign out and sign in as another role | No data from the previous account is visible |

## Checks

```bash
npm run typecheck
npm test
npm run export:android   # bundles the Android JS with Metro to catch config errors
```

`src/__tests__/fixtures/real/` holds responses captured from the real backend by `npm run e2e:mobile`; `real-fixtures.test.ts` checks the app's mappers against them.
