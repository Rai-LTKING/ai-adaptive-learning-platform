import React from 'react';
import { normalizeQuestionContentBlocks, QuestionContentBlock } from '../lib/quiz-types';

interface Props {
  content?: string;
  blocks?: QuestionContentBlock[] | null;
  className?: string;
}

export default function QuestionContentRenderer({ content = '', blocks, className = '' }: Props) {
  const normalized = normalizeQuestionContentBlocks(content, blocks);
  if (!normalized.length) return null;

  return (
    <div className={`space-y-3 ${className}`}>
      {normalized.map((block) => {
        if (block.type === 'text') {
          return <p key={block.id} className="whitespace-pre-wrap font-semibold text-sm sm:text-base leading-relaxed text-slate-900">{block.text}</p>;
        }
        if (block.type === 'image') {
          return <figure key={block.id} className="space-y-1.5"><img src={block.url} alt={block.alt || 'Hình minh họa câu hỏi'} className="max-h-96 max-w-full rounded-2xl border border-slate-200 bg-white object-contain" />{block.alt && <figcaption className="text-xs text-slate-500">{block.alt}</figcaption>}</figure>;
        }
        return <div key={block.id} className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950"><div className="px-3 py-1.5 border-b border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-400">{block.language}</div><pre className="overflow-x-auto p-4 text-xs leading-relaxed text-emerald-300"><code>{block.code}</code></pre></div>;
      })}
    </div>
  );
}
