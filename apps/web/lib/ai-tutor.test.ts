import assert from 'node:assert/strict';
import test from 'node:test';
import { citedNumbers, parseInline, parseMarkdown } from './ai-markdown.ts';
import { createSseParser, pendingToMessage, quotaLabel, reduceTutorEvent, sourceLabels, startPending, type SseEvent, type TutorSource } from './ai-tutor-state.ts';

test('inline markdown: bold, italic, code and citations', () => {
  assert.deepEqual(parseInline('Gồm **năm thành phần** [1], xem `score` và *trọng số* [2, 3].'), [
    { type: 'text', text: 'Gồm ' },
    { type: 'bold', children: [{ type: 'text', text: 'năm thành phần' }] },
    { type: 'text', text: ' ' },
    { type: 'cite', n: 1 },
    { type: 'text', text: ', xem ' },
    { type: 'code', text: 'score' },
    { type: 'text', text: ' và ' },
    { type: 'italic', children: [{ type: 'text', text: 'trọng số' }] },
    { type: 'text', text: ' ' },
    { type: 'cite', n: 2 },
    { type: 'cite', n: 3 },
    { type: 'text', text: '.' },
  ]);
});

test('inline markdown leaves unfinished or literal markers as text', () => {
  assert.deepEqual(parseInline('đang stream **chưa đóng'), [{ type: 'text', text: 'đang stream **chưa đóng' }]);
  assert.deepEqual(parseInline('biến snake_case_name và 2 * 3 * 4'), [{ type: 'text', text: 'biến snake_case_name và 2 * 3 * 4' }]);
  assert.deepEqual(parseInline('<script>alert(1)</script>'), [{ type: 'text', text: '<script>alert(1)</script>' }]);
});

test('blocks: headings, nested lists, rules, code and tables', () => {
  const blocks = parseMarkdown([
    '### 1. Khái niệm',
    'Đoạn mở đầu',
    'dòng hai',
    '',
    '* **Học đều đặn** (25%) [1]',
    '  * số ngày có học',
    '  * chia cho 14',
    '* Nộp đúng hạn',
    '---',
    '1. Bước một',
    '2. Bước hai',
    '```python',
    'print("x")',
    '```',
    '| Thành phần | Trọng số |',
    '|---|---|',
    '| R | 25% |',
  ].join('\n'));
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'paragraph', 'list', 'hr', 'list', 'code', 'table']);
  assert.deepEqual(blocks[1], { type: 'paragraph', content: [{ type: 'text', text: 'Đoạn mở đầu\ndòng hai' }] });
  const bullets = blocks[2] as Extract<(typeof blocks)[number], { type: 'list' }>;
  assert.equal(bullets.items.length, 2);
  const nested = bullets.items[0].children[0] as Extract<(typeof blocks)[number], { type: 'list' }>;
  assert.equal(nested.items.length, 2);
  assert.equal((blocks[4] as any).ordered, true);
  assert.deepEqual(blocks[5], { type: 'code', lang: 'python', text: 'print("x")' });
  assert.equal((blocks[6] as any).rows.length, 1);
});

test('an unfinished code fence while streaming still renders as code', () => {
  assert.deepEqual(parseMarkdown('Ví dụ:\n```js\nconst a = 1;'), [
    { type: 'paragraph', content: [{ type: 'text', text: 'Ví dụ:' }] },
    { type: 'code', lang: 'js', text: 'const a = 1;' },
  ]);
});

test('cited numbers are unique and ordered', () => {
  assert.deepEqual(citedNumbers('A [2]. B [1, 2]. C [3][2]'), [2, 1, 3]);
});

test('sse parser handles events split across chunks and heartbeats', () => {
  const events: SseEvent[] = [];
  const parser = createSseParser((e) => events.push(e));
  parser.push(': ping\n\nevent: token\ndata: {"text":"Xin ');
  assert.equal(events.length, 0);
  parser.push('chào"}\n\nevent: done\r\ndata: {"mode":"ANSWER"}\r\n\r\n');
  assert.deepEqual(events, [
    { event: 'token', data: { text: 'Xin chào' } },
    { event: 'done', data: { mode: 'ANSWER' } },
  ]);
});

test('stream reducer builds the answer and keeps final citation flags', () => {
  const source = { n: 1, source_type: 'LESSON_CONTENT', material_id: null, lesson_id: 'l1', lesson_title: 'Bài 3', title: 'Nội dung bài', file_url: null, page: null, snippet: '...', similarity: 0.88, cited: false } as const;
  const steps: SseEvent[] = [
    { event: 'status', data: { stage: 'searching' } },
    { event: 'meta', data: { message_id: 'm1', mode: 'HINT', hint_assignment: 'Bài tập 3', title: 'Engagement', quota: { used_today: 3, daily_limit: 50, remaining_today: 47 } } },
    { event: 'sources', data: { sources: [source] } },
    { event: 'status', data: { stage: 'writing' } },
    { event: 'token', data: { text: 'Gợi ý ' } },
    { event: 'token', data: { text: '[1]' } },
    { event: 'done', data: { message_id: 'm1', mode: 'HINT', sources: [{ ...source, cited: true }], latency_ms: 4200 } },
  ];
  const final = steps.reduce(reduceTutorEvent, startPending('Giải bài 3'));
  assert.equal(final.stage, 'done');
  assert.equal(final.text, 'Gợi ý [1]');
  assert.equal(final.hintAssignment, 'Bài tập 3');
  assert.equal(final.sources[0].cited, true);
  assert.equal(quotaLabel(final.quota), 'Còn 47/50 câu hỏi hôm nay');
  const message = pendingToMessage(final, '2026-10-09T10:00:00Z');
  assert.equal(message.id, 'm1');
  assert.equal(message.status, 'COMPLETED');
});

test('stream errors keep the partial answer and mark it failed', () => {
  let state = startPending('q');
  state = reduceTutorEvent(state, { event: 'token', data: { text: 'Một phần' } });
  state = reduceTutorEvent(state, { event: 'error', data: { message: 'AI Tutor đang bận' } });
  assert.equal(state.stage, 'error');
  assert.equal(pendingToMessage(state, 'now').status, 'FAILED');
  assert.equal(quotaLabel({ used_today: 4, daily_limit: null, remaining_today: null }), null);
});

test('source labels number chunks that come from the same lesson', () => {
  const make = (n: number, extra: Partial<TutorSource>): TutorSource => ({ n, source_type: 'LESSON_CONTENT', material_id: null, lesson_id: 'l1', lesson_title: 'Bài 6', title: 'Nội dung bài', file_url: null, page: null, snippet: '', similarity: null, cited: true, ...extra });
  assert.deepEqual(
    sourceLabels([make(1, {}), make(2, { source_type: 'MATERIAL', title: 'slide.pdf', page: 4 }), make(3, {})]),
    { 1: 'Bài 6 · đoạn 1', 2: 'slide.pdf · trang 4', 3: 'Bài 6 · đoạn 2' },
  );
});
