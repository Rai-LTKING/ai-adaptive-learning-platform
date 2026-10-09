/**
 * Markdown tối giản cho câu trả lời của AI Tutor: tiêu đề, đoạn văn, danh sách (lồng 1 cấp), khối code,
 * bảng, đường kẻ, in đậm / nghiêng / code và trích dẫn [n]. Trả về cây dữ liệu để React dựng phần tử:
 * không dùng innerHTML nên nội dung từ LLM không thể chèn HTML / script. Văn bản đang stream dở
 * (thiếu dấu đóng ** hay ```) vẫn hiển thị được.
 */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: Inline[] }
  | { type: 'italic'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'cite'; n: number };

export interface ListItem {
  content: Inline[];
  children: Block[];
}

export type Block =
  | { type: 'heading'; level: number; content: Inline[] }
  | { type: 'paragraph'; content: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { type: 'code'; lang: string; text: string }
  | { type: 'table'; header: Inline[][]; rows: Inline[][][] }
  | { type: 'hr' };

const INLINE = /(\*\*|__)(?=\S)(.+?)(?<=\S)\1|`([^`\n]+)`|\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]|(?<![\w*])\*(?![\s*])([^*\n]+?)\*(?!\*)|(?<![\w_])_(?![\s_])([^_\n]+?)_(?![\w_])/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let cursor = 0;
  const push = (value: string) => {
    if (!value) return;
    const last = out[out.length - 1];
    if (last?.type === 'text') last.text += value;
    else out.push({ type: 'text', text: value });
  };
  const pattern = new RegExp(INLINE.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    push(text.slice(cursor, match.index));
    if (match[2] !== undefined) out.push({ type: 'bold', children: parseInline(match[2]) });
    else if (match[3] !== undefined) out.push({ type: 'code', text: match[3] });
    else if (match[4] !== undefined) match[4].split(',').forEach((n: string) => out.push({ type: 'cite', n: Number(n.trim()) }));
    else out.push({ type: 'italic', children: parseInline(match[5] ?? match[6] ?? '') });
    cursor = match.index + match[0].length;
  }
  push(text.slice(cursor));
  return out;
}

const FENCE = /^\s*```\s*([\w+-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const LIST_ITEM = /^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function tableCells(line: string): Inline[][] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => parseInline(cell.trim()));
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { block: Extract<Block, { type: 'list' }>; indent: number } | null = null;

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', content: parseInline(paragraph.join('\n')) });
    paragraph = [];
  };
  const closeList = () => {
    list = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const fence = FENCE.exec(line);
    if (fence) {
      flushParagraph();
      closeList();
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++]);
      blocks.push({ type: 'code', lang: fence[1], text: body.join('\n') });
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      continue; // danh sách vẫn tiếp tục nếu dòng sau là mục danh sách
    }

    const item = LIST_ITEM.exec(line);
    if (item && !RULE.test(line)) {
      flushParagraph();
      const indent = item[1].replace(/\t/g, '    ').length;
      const ordered = /\d/.test(item[2]);
      const entry: ListItem = { content: parseInline(item[3]), children: [] };
      const current = list as { block: Extract<Block, { type: 'list' }>; indent: number } | null;
      if (current && indent > current.indent && current.block.items.length) {
        const parent = current.block.items[current.block.items.length - 1];
        const nested = parent.children[parent.children.length - 1];
        if (nested?.type === 'list') nested.items.push(entry);
        else parent.children.push({ type: 'list', ordered, start: ordered ? parseInt(item[2], 10) : 1, items: [entry] });
      } else if (current && current.block.ordered === ordered) {
        current.block.items.push(entry);
      } else {
        const block: Extract<Block, { type: 'list' }> = { type: 'list', ordered, start: ordered ? parseInt(item[2], 10) : 1, items: [entry] };
        blocks.push(block);
        list = { block, indent };
      }
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph();
      closeList();
      blocks.push({ type: 'heading', level: heading[1].length, content: parseInline(heading[2]) });
      continue;
    }

    if (RULE.test(line)) {
      flushParagraph();
      closeList();
      blocks.push({ type: 'hr' });
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && TABLE_DIVIDER.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      flushParagraph();
      closeList();
      const header = tableCells(line);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(tableCells(lines[i++]));
      i--;
      blocks.push({ type: 'table', header, rows });
      continue;
    }

    const open = list as { block: Extract<Block, { type: 'list' }>; indent: number } | null;
    if (open && /^\s+/.test(line) && !paragraph.length) {
      // dòng tiếp nối của mục danh sách (thụt lề)
      const last = open.block.items[open.block.items.length - 1];
      last.content.push({ type: 'text', text: '\n' }, ...parseInline(line.trim()));
      continue;
    }
    closeList();
    paragraph.push(line.trim());
  }
  flushParagraph();
  return blocks;
}

/** Số trích dẫn xuất hiện trong câu trả lời (theo thứ tự, không trùng). */
export function citedNumbers(text: string): number[] {
  const seen: number[] = [];
  const pattern = /\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    match[1].split(',').forEach((part: string) => {
      const n = Number(part.trim());
      if (!seen.includes(n)) seen.push(n);
    });
  }
  return seen;
}
