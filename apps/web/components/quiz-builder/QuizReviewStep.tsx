'use client';

import React from 'react';
import { BookCopy, CheckCircle2, ChevronDown, Grid3x3, ListChecks, Loader2, Pencil, Rocket, Save } from 'lucide-react';
import { formatQuestionAnswerSummary, QuestionDraft } from '../../lib/quiz-types';
import QuestionContentRenderer from '../QuestionContentRenderer';
import QuizBlueprintEditor from '../QuizBlueprintEditor';
import { Badge, btnPrimary, btnSecondary, btnSuccess, Card, CardHeader, formatPoints, iconBtn, StatTile } from './ui';
import { ProgressRing } from '../ui';
import { BLOOM_LEVELS, DIFFICULTY_LEVELS, QUESTION_TYPE_LABEL, questionPreviewText, type QuizTaxonomy } from './taxonomy';
import { quizTypeLabel, type QuizSettings } from './QuizSettingsStep';
import type { QuestionTag } from './AiBlueprintDialog';

interface Props {
  settings: QuizSettings;
  isPublished: boolean;
  reviewIssues: string[];
  questions: QuestionDraft[];
  totalPoints: number;
  onEditQuestion: (clientKey: string) => void;
  onPublish: () => void;
  onSaveVersion: () => void;
  onSaveToBank: () => void;
  publishing: boolean;
  saving: boolean;
  quizId: string;
  taxonomy: QuizTaxonomy;
  onTaxonomyChanged: () => void | Promise<void>;
  onBeforeAiBlueprint: () => Promise<void>;
  onApplyQuestionTags: (tags: QuestionTag[]) => Promise<void>;
  onGenerateFromBlueprint: () => void;
}

const bloomLabel = new Map<string, string>(BLOOM_LEVELS);
const difficultyLabel = new Map<string, string>(DIFFICULTY_LEVELS);

export default function QuizReviewStep({ settings, isPublished, reviewIssues, questions, totalPoints, onEditQuestion, onPublish, onSaveVersion, onSaveToBank, publishing, saving, quizId, taxonomy, onTaxonomyChanged, onBeforeAiBlueprint, onApplyQuestionTags, onGenerateFromBlueprint }: Props) {
  const ready = reviewIssues.length === 0;
  const topicLabel = new Map(taxonomy.topics.map((topic) => [topic.id, topic.code || topic.name || '']));
  const outcomeLabel = new Map(taxonomy.outcomes.map((outcome) => [outcome.id, outcome.code || outcome.name || '']));

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        <div className="space-y-6 min-w-0">
          <Card className="p-6 space-y-4">
            <div className="flex items-center gap-4">
              <ProgressRing value={ready ? 100 : Math.max(0, 100 - reviewIssues.length * 10)} tone={ready ? 'success' : 'warning'} label={ready ? 'Sẵn sàng' : `${reviewIssues.length} vấn đề`}>
                {ready ? <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden /> : reviewIssues.length}
              </ProgressRing>
              <div>
                <h2 className="text-base font-bold text-slate-900">{ready ? (isPublished ? 'Phiên bản mới hợp lệ' : 'Sẵn sàng phát hành') : `${reviewIssues.length} vấn đề cần sửa`}</h2>
                <p className="text-xs text-slate-500">{questions.length} câu · {formatPoints(totalPoints)} điểm</p>
              </div>
            </div>
            {!ready ? <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-900">{reviewIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul> : null}
          </Card>

          <Card className="overflow-hidden">
            <div className="p-6 pb-4"><CardHeader icon={ListChecks} title="Nội dung đề" /></div>
            {questions.length === 0 ? <p className="mx-6 mb-6 rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-xs font-semibold text-slate-500">Chưa có câu hỏi.</p> : (
              <ol className="divide-y divide-slate-100 border-t border-slate-100">
                {questions.map((question, index) => {
                  const answer = formatQuestionAnswerSummary(question);
                  const tags = [topicLabel.get(question.topic_id || ''), outcomeLabel.get(question.learning_outcome_id || ''), bloomLabel.get(question.bloom_level || ''), difficultyLabel.get(question.difficulty || '')].filter(Boolean) as string[];
                  return (
                    <li key={question.client_key}>
                      <details className="group">
                        <summary className="flex cursor-pointer list-none items-center gap-3 px-6 py-3.5 hover:bg-slate-50/80">
                          <span className="w-8 h-8 shrink-0 rounded-xl bg-slate-100 text-slate-600 grid place-items-center text-xs font-bold">{index + 1}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-slate-800">{questionPreviewText(question) || QUESTION_TYPE_LABEL.get(question.type)}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-1.5">
                              <Badge tone="brand">{QUESTION_TYPE_LABEL.get(question.type) || question.type}</Badge>
                              <Badge>{formatPoints(Number(question.points || 0))} điểm</Badge>
                              {tags.map((tag) => <Badge key={tag} tone="violet">{tag}</Badge>)}
                            </span>
                          </span>
                          <span className="hidden md:block max-w-[34%] truncate rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800" title={answer}>Đáp án: {answer}</span>
                          <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); onEditQuestion(question.client_key); }} className={iconBtn} title="Sửa câu hỏi" aria-label={`Sửa câu ${index + 1}`}><Pencil className="w-4 h-4" /></button>
                          <ChevronDown className="w-4 h-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="space-y-3 bg-slate-50/60 px-6 py-4 border-t border-slate-100">
                          <QuestionContentRenderer content={question.content} blocks={question.content_blocks} />
                          {question.options.length > 0 && ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'IMAGE_CHOICE'].includes(question.type) && (
                            <ol className="grid gap-2 sm:grid-cols-2">
                              {question.options.map((option, optionIndex) => (
                                <li key={option.id || optionIndex} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"><strong>{String.fromCharCode(65 + optionIndex)}.</strong> {option.text}</li>
                              ))}
                            </ol>
                          )}
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"><strong>Đáp án:</strong> {answer}</div>
                          {question.explanation && <p className="text-xs text-slate-600"><strong>Giải thích:</strong> {question.explanation}</p>}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>

        </div>

        <aside className="lg:sticky lg:top-40 space-y-4">
          <Card className="p-5 space-y-4" as="div">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Tổng quan</h3>
              <Badge tone={isPublished ? 'emerald' : 'amber'}>{isPublished ? 'Đã phát hành' : 'Bản nháp'}</Badge>
            </div>
            <p className="text-sm font-bold text-slate-900 leading-snug">{settings.title.trim() || <span className="italic font-semibold text-slate-500">Chưa có tiêu đề</span>}</p>
            <div className="grid grid-cols-2 gap-2.5">
              <StatTile label="Số câu" value={settings.questionLimit ? `${settings.questionLimit}/${questions.length}` : questions.length} />
              <StatTile label="Tổng điểm" value={formatPoints(totalPoints)} />
              <StatTile label="Thời gian" value={`${settings.timeLimit} phút`} />
              <StatTile label="Điểm đạt" value={`${settings.passPercentage}%`} />
              <StatTile label="Loại" value={quizTypeLabel(settings.quizType)} tone="brand" />
              <StatTile label="Lượt làm" value={!settings.allowRetake ? '1' : settings.maxAttempts > 0 ? String(settings.maxAttempts) : '∞'} />
            </div>
            {isPublished
              ? <button type="button" disabled={saving || !ready} onClick={onSaveVersion} className={`${btnPrimary} w-full py-3 text-sm`}><Save className="w-4 h-4" /> Lưu phiên bản mới</button>
              : <button type="button" disabled={publishing || saving || !ready} onClick={onPublish} className={`${btnSuccess} w-full py-3 text-sm`}>{publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />} Phát hành quiz</button>}
            <button type="button" disabled={saving} onClick={onSaveToBank} className={`${btnSecondary} w-full`}><BookCopy className="w-4 h-4" /> Lưu vào ngân hàng</button>
          </Card>
        </aside>
      </div>

      <Card className="p-6 space-y-5">
        <CardHeader icon={Grid3x3} tone="violet" title="Ma trận đề" />
        {quizId
          ? <QuizBlueprintEditor quizId={quizId} questions={questions} taxonomy={taxonomy} onTaxonomyChanged={onTaxonomyChanged} onBeforeAiBlueprint={onBeforeAiBlueprint} onApplyQuestionTags={onApplyQuestionTags} onGenerateFromBlueprint={onGenerateFromBlueprint} />
          : <p className="text-xs text-slate-500">Cần tiêu đề (từ 3 ký tự) để lưu bản nháp trước.</p>}
      </Card>
    </div>
  );
}
