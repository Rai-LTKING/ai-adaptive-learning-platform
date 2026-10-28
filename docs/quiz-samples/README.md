# Bộ file quiz mẫu để import

| File | Định dạng | Nội dung | Import ở đâu |
|---|---|---|---|
| `01-de-mau-18-loai-cau-hoi.xml` | `quizPackage` 1.0 | 18 câu, đủ **18 loại câu hỏi**, 33 điểm, có ma trận đề | Ngân hàng đề XML |
| `02-de-mau-lap-trinh-code.xml` | `quizPackage` 1.0 | 28 câu, 84 điểm: 17 câu đọc hiểu mã nguồn + **11 câu Code** cho đủ 10 ngôn ngữ | Ngân hàng đề XML |
| `03-trac-nghiem-mau.txt` | TXT | 8 câu một lựa chọn, đủ các kiểu đánh dấu đáp án | Nút **Import tệp** trong trình soạn quiz |
| `04-trac-nghiem-mau.csv` | CSV (UTF-8 BOM) | 6 câu một lựa chọn, có giải thích | Nút **Import tệp** |
| `05-trac-nghiem-mau.json` | JSON | 5 câu một lựa chọn, có cả tên trường thay thế | Nút **Import tệp** |
| `06-de-co-so-du-lieu-it3090.xml` | `quizPackage` 1.0 | Giữa kỳ IT3090: 11 câu, 18 điểm, 10 loại câu (SQL, chuẩn hóa, giao dịch; có 1 câu tự luận chấm tay) | Ngân hàng đề XML |
| `07-de-mang-may-tinh-nt1050.xml` | `quizPackage` 1.0 | Thường xuyên NT1050: 10 câu, 14 điểm, 9 loại câu (OSI/TCP-IP, chia mạng con, cổng dịch vụ) | Ngân hàng đề XML |
| `08-de-python-numpy-ds1010.xml` | `quizPackage` 1.0 | Luyện tập DS1010: 8 câu, 11 điểm, 7 loại câu (list/tuple, NumPy) | Ngân hàng đề XML |
| `testcase-csv/*.csv` | CSV test case | Test case cho từng câu Code (khớp với XML) | Nút nhập CSV trong editor câu Code |
| `loi-giai-code/*` | Mã nguồn | Lời giải mẫu để thử nộp bài và xem chấm 100% | Dán vào ô làm bài khi thử quiz |

> Các đề 06–08 sinh bằng `npm run build:quiz-samples` (scripts/build-quiz-samples.mjs); `npm run seed:quiz-templates` nạp mọi file XML ở đây vào Thư viện đề (đề công khai, đứng tên giảng viên phụ trách môn).
>
> Chỉ XML giữ được đủ 18 loại câu, đáp án, quy tắc chấm, ảnh, khối mã và test case.
> TXT/CSV/JSON/DOCX chỉ tạo câu **một lựa chọn A–D**.

## Cách import

**XML (đủ loại câu):** Giảng viên → *Ngân hàng đề XML* (`/instructor/quiz-library`) → **Import XML** → chọn file → chọn quyền
(PRIVATE/RESTRICTED/PUBLIC) → lưu. Sau đó bấm **Dùng đề** / **Tạo quiz từ đề XML** để tạo quiz nháp trong khóa học.
Luồng này tạo cả chủ đề (`topicCode`), chuẩn đầu ra (`outcomeCode`), Bloom, độ khó và ma trận đề.

Có thể gọi API trực tiếp để nhập vào một quiz nháp có sẵn (chỉ nhận câu hỏi, không nhận ma trận/chủ đề):

```bash
curl -X POST http://localhost:4000/api/quizzes/<QUIZ_ID>/import-xml -H "Authorization: Bearer <TOKEN>" -F "file=@docs/quiz-samples/01-de-mau-18-loai-cau-hoi.xml" -F "mode=append"
```

**TXT/CSV/JSON:** Mở trình soạn quiz → **Import tệp** → chọn file → kiểm tra lại đáp án được nhận diện.

**Test case Code:** Trong editor câu Code → **Mẫu CSV** / nhập CSV → chọn file trong `testcase-csv/`.

## Câu Code và bộ chấm

| Câu | Ngôn ngữ | Bài | Lời giải | Đã chạy thử |
|---|---|---|---|---|
| 01 – câu 17 | python | Tổng các số chẵn | `code-00-tong-so-chan.py` | Docker runner ✅ |
| 02 – câu 18 | python | Tổng chữ số số lớn | `code-01-tong-chu-so.py` | Docker runner ✅ |
| 02 – câu 19 | javascript | Chuỗi đối xứng | `code-02-chuoi-doi-xung.js` | Docker runner ✅ |
| 02 – câu 20 | typescript | Từ xuất hiện nhiều nhất | `code-03-tu-xuat-hien-nhieu-nhat.ts` | esbuild + node ✅ |
| 02 – câu 21 | java | FizzBuzz | `code-04-fizzbuzz.java` (lớp `Main`) | Docker runner ✅ |
| 02 – câu 22 | c | Số nguyên tố | `code-05-so-nguyen-to.c` | Docker runner ✅ |
| 02 – câu 23 | cpp | Sắp xếp + loại trùng | `code-06-sap-xep-loai-trung.cpp` | Docker runner ✅ |
| 02 – câu 24 | csharp | Giai thừa | `code-07-giai-thua.cs` | dotnet build ✅ |
| 02 – câu 25 | go | ƯCLN, BCNN | `code-08-ucln-bcnn.go` | chưa chạy (thiếu image) |
| 02 – câu 26 | rust | Fibonacci mod 10^9+7 | `code-09-fibonacci-mod.rs` | chưa chạy (thiếu image) |
| 02 – câu 27 | kotlin | Đếm nguyên âm | `code-10-dem-nguyen-am.kt` | chưa chạy (thiếu image) |
| 02 – câu 28 | cả 10 ngôn ngữ | Max và min | `code-11-max-min.py`, `.cpp` | Docker runner ✅ |

Mỗi câu có test công khai và test ẩn (`hidden: true`) với trọng số khác nhau. Bộ chấm cần chạy
`npm.cmd run setup:code-worker` và `npm.cmd run dev:code-worker` (xem `docs/QUIZ_SYSTEM.md`).

## Cấu trúc XML

```xml
<quizPackage schemaVersion="1.0" generatedAt="2026-10-03T00:00:00.000Z">
  <metadata><title>Bắt buộc</title><description/><subject/><author/></metadata>
  <settings encoding="json"><![CDATA[{"timeLimit":60,"passPercentage":50,"quizType":"REGULAR","shuffleOptions":true,"allowRetake":true,"maxAttempts":3}]]></settings>
  <blueprint><title/><notes/><rows><row index="0"><data encoding="json"><![CDATA[{...}]]></data></row></rows></blueprint>
  <questions>
    <question type="SINGLE_CHOICE" orderIndex="0" points="1">
      <content>
        <text>Nội dung chính (một dòng, không dùng CDATA)</text>
        <blocks encoding="json"><![CDATA[[{"id":"text-1","type":"text","text":"..."},{"id":"code-1","type":"code","language":"python","code":"..."}]]]></blocks>
      </content>
      <options encoding="json">...</options>       <!-- chỉ cho SINGLE/MULTIPLE/IMAGE_CHOICE -->
      <interaction encoding="json">...</interaction>
      <answerKey encoding="json">...</answerKey>
      <grading encoding="json">...</grading>
      <explanation>Giải thích (văn bản thường)</explanation>
      <taxonomy encoding="json"><![CDATA[{"topicCode":"OOP","topicName":"...","outcomeCode":"CLO1","outcomeDescription":"...","bloomLevel":"APPLY","difficulty":"MEDIUM"}]]></taxonomy>
    </question>
  </questions>
  <media/>
</quizPackage>
```

- `quizType`: `PRACTICE` | `REGULAR` | `MIDTERM` | `FINAL`. `bloomLevel`: `REMEMBER` … `CREATE`. `difficulty`: `EASY` | `MEDIUM` | `HARD`.
- Khối nội dung (`blocks`): `text`, `image` (`url` https, `alt`), `code` (`language`, `code`).
- Dòng ma trận: `topicCode`, `outcomeCode`, `bloomLevel`, `difficulty`, `questionType`, `targetCount`, `pointsPerQuestion` (bỏ trống trường nào thì không lọc theo trường đó).

### Dữ liệu theo từng loại câu

| Loại | `interaction` | `answerKey` | `grading` |
|---|---|---|---|
| SINGLE_CHOICE | `{}` + `options: [{id,text}]` | `{"optionId":"A"}` | `{}` |
| MULTIPLE_CHOICE | `{}` + `options` | `{"optionIds":["A","C"]}` | `{"mode":"ALL_OR_NOTHING" \| "PARTIAL_NO_PENALTY" \| "PARTIAL_WITH_PENALTY"}` |
| TRUE_FALSE | `{}` | `{"value":"true"}` / `"false"` | `{}` |
| YES_NO | `{}` | `{"value":"yes"}` / `"no"` | `{}` |
| SHORT_ANSWER | `{}` | `{"acceptedAnswers":["...","..."]}` | `{"caseSensitive":false,"accentSensitive":true,"collapseWhitespace":true}` |
| FILL_BLANK | `{"blanks":[{"id":"blank-1","text":"","label":"..."}]}` | `{"blanks":[{"id":"blank-1","acceptedAnswers":["..."]}]}` | như SHORT_ANSWER |
| ESSAY | `{"minWords":80,"maxWords":400}` | `{}` | `{"mode":"MANUAL","rubric":["..."]}` |
| NUMERIC | `{}` | `{"value":62}` (tùy chọn `"unit"`) | `{"absoluteTolerance":0,"relativeTolerance":0}` |
| MATCHING | `{"leftItems":[{id,text}],"rightItems":[{id,text}]}` | `{"pairs":[{"leftId","rightId"}]}` | `{"partialCredit":true}` |
| ORDERING | `{"items":[{id,text}]}` (liệt kê theo thứ tự xáo trộn) | `{"order":["id1","id2"]}` | `{"partialCredit":true}` |
| DROPDOWN | `{"blanks":[{"id","label","options":[{id,text}]}]}` | `{"selections":{"blank-1":"optionId"}}` | `{"partialCredit":true}` |
| RATING | `{"min":1,"max":5,"minLabel","maxLabel"}` | `{"value":5}` hoặc `{"scores":{"1":0,...}}` | `{"scored":false}` |
| LIKERT | `{"statements":[{id,text}],"levels":[{id,text}]}` | `{"scores":{"s1":{"5":1}}}` | `{"scored":false}` |
| IMAGE_CHOICE | `{"selectionMode":"SINGLE"\|"MULTIPLE"}` + `options: [{id,text,imageUrl}]` | `{"optionId"}` hoặc `{"optionIds"}` | `{"mode":"ALL_OR_NOTHING"}` |
| HOTSPOT | `{"imageUrl","imageAlt","selectionMode"}` | `{"regions":[{"id","shape":"rect","x","y","width","height"}]}` hoặc `shape:"polygon","points":[{x,y}]` (tọa độ 0–1) | `{"partialCredit":true}` |
| DRAG_DROP | `{"items":[{id,text}],"zones":[{id,text}]}` | `{"placements":[{"itemId","zoneId"}]}` | `{"partialCredit":true}` |
| CODE | `{"languages":["python",...],"starterCode":"..."}` | `{}` | `{"mode":"EXTERNAL","testCases":[{"stdin","expectedOutput","weight","hidden"}],"cpuLimitSeconds":3,"memoryLimitKb":262144}` |
| FILE_UPLOAD | `{"allowedExtensions":["pdf","zip"],"maxSizeMb":20}` | `{}` | `{"mode":"MANUAL","rubric":["..."]}` |

Ngôn ngữ Code: `javascript`, `typescript`, `python`, `java`, `c`, `cpp`, `csharp`, `go`, `rust`, `kotlin`
(tối đa 20 test/câu; Java/Kotlin phải dùng `Main`; `cpuLimitSeconds` ≤ 5).

## Lưu ý khi tự soạn file

- XML ≤ 25 MB; không được chứa chuỗi `<!DOCTYPE` hoặc `<!ENTITY`, kể cả trong khối mã (ví dụ đoạn HTML có `<!DOCTYPE html>` sẽ bị từ chối).
- Trong CDATA không được có `]]>`. `<text>` và `<explanation>` là văn bản thường: viết `&lt;` `&amp;` thay cho `<` `&`.
- Câu RATING dạng khảo sát vẫn cần `answerKey` khác rỗng thì Ngân hàng đề mới nhận (LIKERT thì không cần).
- TXT: dòng `Đáp án:` / `Giải thích:` đặt **sau** phương án D hiện bị parser gán sang câu kế tiếp. Hãy đánh dấu bằng
  `*`/`[x]` hoặc bảng đáp án cuối tệp như file mẫu; không đặt `*` trước phương án A; cụm "bảng đáp án" chỉ được xuất hiện ở cuối tệp.
- Ảnh trong đề mẫu lấy từ Wikimedia Commons; máy không có Internet sẽ không hiển thị ảnh. Có thể thay bằng URL Cloudinary.
