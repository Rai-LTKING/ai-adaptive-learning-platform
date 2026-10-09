'use client';

import React, { useMemo } from 'react';
import { parseMarkdown, type Block, type Inline } from '../../lib/ai-markdown';

interface Props {
  text: string;
  /** Số nguồn hợp lệ -> tiêu đề hiển thị khi rê chuột; số không có trong danh sách hiển thị như chữ thường. */
  citations?: Record<number, string>;
  onCite?: (n: number) => void;
}

/** Hiển thị Markdown của AI Tutor bằng phần tử React (không dùng innerHTML). */
export default function AiMarkdown({ text, citations, onCite }: Props) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-slate-800 break-words">
      {blocks.map((block, index) => (
        <BlockView key={index} block={block} citations={citations} onCite={onCite} />
      ))}
    </div>
  );
}

function BlockView({ block, citations, onCite }: { block: Block } & Omit<Props, 'text'>) {
  const inline = (items: Inline[]) => <InlineView items={items} citations={citations} onCite={onCite} />;
  switch (block.type) {
    case 'heading':
      return <p className={block.level <= 2 ? 'text-sm font-black text-slate-900 pt-1' : 'font-bold text-slate-900 pt-1'}>{inline(block.content)}</p>;
    case 'paragraph':
      return <p className="whitespace-pre-line">{inline(block.content)}</p>;
    case 'hr':
      return <hr className="border-slate-200" />;
    case 'code':
      return (
        <pre className="bg-slate-900 text-slate-100 rounded-xl p-3 text-xs overflow-x-auto">
          <code>{block.text}</code>
        </pre>
      );
    case 'table':
      return (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs">
            <thead className="bg-slate-50">
              <tr>{block.header.map((cell, i) => <th key={i} className="px-2.5 py-1.5 text-left font-bold text-slate-700">{inline(cell)}</th>)}</tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-t border-slate-100">
                  {row.map((cell, i) => <td key={i} className="px-2.5 py-1.5 align-top">{inline(cell)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'list': {
      const ListTag = block.ordered ? 'ol' : 'ul';
      return (
        <ListTag start={block.ordered ? block.start : undefined} className={`${block.ordered ? 'list-decimal' : 'list-disc'} pl-5 space-y-1 marker:text-slate-400`}>
          {block.items.map((item, i) => (
            <li key={i} className="whitespace-pre-line">
              {inline(item.content)}
              {item.children.length > 0 && (
                <div className="mt-1 space-y-1">
                  {item.children.map((child, c) => <BlockView key={c} block={child} citations={citations} onCite={onCite} />)}
                </div>
              )}
            </li>
          ))}
        </ListTag>
      );
    }
  }
}

function InlineView({ items, citations, onCite }: { items: Inline[] } & Omit<Props, 'text'>) {
  return (
    <>
      {items.map((item, index) => {
        switch (item.type) {
          case 'text':
            return <React.Fragment key={index}>{item.text}</React.Fragment>;
          case 'bold':
            return <strong key={index} className="font-bold text-slate-900"><InlineView items={item.children} citations={citations} onCite={onCite} /></strong>;
          case 'italic':
            return <em key={index}><InlineView items={item.children} citations={citations} onCite={onCite} /></em>;
          case 'code':
            return <code key={index} className="px-1 py-0.5 rounded bg-slate-100 text-[12px] text-rose-700">{item.text}</code>;
          case 'cite':
            if (!citations?.[item.n]) return <React.Fragment key={index}>[{item.n}]</React.Fragment>;
            return (
              <button
                key={index}
                type="button"
                onClick={() => onCite?.(item.n)}
                title={citations[item.n]}
                className="inline-flex items-center justify-center min-w-[1.15rem] h-[1.05rem] px-1 mx-0.5 rounded-md bg-violet-100 text-violet-700 text-[10px] font-black align-[1px] hover:bg-violet-200"
              >
                {item.n}
              </button>
            );
        }
      })}
    </>
  );
}
