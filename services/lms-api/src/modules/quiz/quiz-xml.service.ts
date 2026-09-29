import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser';

export const QUIZ_XML_SCHEMA_VERSION = '1.0';
export const MAX_XML_BYTES = 25 * 1024 * 1024;
export const MAX_XML_ELEMENTS = 100_000;

export interface QuizXmlQuestion {
  id?: string;
  type: string;
  orderIndex: number;
  points: number;
  content: string;
  contentBlocks?: unknown;
  options?: unknown;
  interactionConfig?: unknown;
  answerKey?: unknown;
  gradingConfig?: unknown;
  explanation?: string | null;
  taxonomy?: {
    topicCode?: string | null;
    topicName?: string | null;
    outcomeCode?: string | null;
    outcomeDescription?: string | null;
    bloomLevel?: string | null;
    difficulty?: string | null;
  };
}

export interface QuizPackageDocument {
  schemaVersion: string;
  metadata: {
    id?: string;
    title: string;
    description?: string;
    subject?: string;
    author?: string;
    generatedAt?: string;
  };
  settings: Record<string, unknown>;
  blueprint: {
    title?: string | null;
    notes?: string | null;
    rows: Array<Record<string, unknown>>;
  };
  questions: QuizXmlQuestion[];
  media: Array<{ url: string; kind: string; alt?: string }>;
}

const builder = new XMLBuilder({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  format: true,
  suppressEmptyNode: true,
  cdataPropName: '__cdata',
});

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: false,
  parseTagValue: false,
  parseAttributeValue: false,
  cdataPropName: '__cdata',
  processEntities: true,
});

const arrayOf = <T>(value: T | T[] | undefined | null): T[] => value === undefined || value === null ? [] : Array.isArray(value) ? value : [value];

function jsonNode(value: unknown): { '@_encoding': 'json'; __cdata: string } | undefined {
  if (value === undefined || value === null) return undefined;
  return { '@_encoding': 'json', __cdata: JSON.stringify(value) };
}

function readJsonNode(value: any, fallback: unknown = null): any {
  if (value === undefined || value === null) return fallback;
  const raw = typeof value === 'string' ? value : value.__cdata ?? value['#text'];
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Quiz XML contains an invalid JSON data node.');
  }
}

function collectMedia(questions: QuizXmlQuestion[]): QuizPackageDocument['media'] {
  const found = new Map<string, { url: string; kind: string; alt?: string }>();
  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) return value.forEach(visit);
    const record = value as Record<string, unknown>;
    for (const [key, child] of Object.entries(record)) {
      if ((key === 'url' || key === 'imageUrl' || key === 'fileUrl') && typeof child === 'string' && /^https:\/\//i.test(child)) {
        found.set(child, { url: child, kind: key === 'fileUrl' ? 'file' : 'image', alt: typeof record.alt === 'string' ? record.alt : undefined });
      } else {
        visit(child);
      }
    }
  };
  questions.forEach((question) => {
    visit(question.contentBlocks);
    visit(question.options);
    visit(question.interactionConfig);
  });
  return [...found.values()];
}

export function buildQuizPackageXml(document: QuizPackageDocument): string {
  const generatedAt = document.metadata.generatedAt || new Date().toISOString();
  const media = document.media.length ? document.media : collectMedia(document.questions);
  return builder.build({
    quizPackage: {
      '@_schemaVersion': QUIZ_XML_SCHEMA_VERSION,
      '@_generatedAt': generatedAt,
      metadata: {
        id: document.metadata.id,
        title: document.metadata.title,
        description: document.metadata.description,
        subject: document.metadata.subject,
        author: document.metadata.author,
      },
      settings: jsonNode(document.settings),
      blueprint: {
        title: document.blueprint.title,
        notes: document.blueprint.notes,
        rows: { row: document.blueprint.rows.map((row, index) => ({ '@_index': index, data: jsonNode(row) })) },
      },
      questions: {
        question: document.questions.map((question, index) => ({
          '@_id': question.id,
          '@_type': question.type,
          '@_orderIndex': question.orderIndex ?? index,
          '@_points': question.points,
          content: { text: question.content, blocks: jsonNode(question.contentBlocks) },
          options: jsonNode(question.options),
          interaction: jsonNode(question.interactionConfig),
          answerKey: jsonNode(question.answerKey),
          grading: jsonNode(question.gradingConfig),
          explanation: question.explanation,
          taxonomy: jsonNode(question.taxonomy),
        })),
      },
      media: { asset: media.map((asset) => ({ '@_url': asset.url, '@_kind': asset.kind, '@_alt': asset.alt })) },
    },
  });
}

export function buildBlueprintXml(document: QuizPackageDocument): string {
  return builder.build({
    quizBlueprint: {
      '@_schemaVersion': QUIZ_XML_SCHEMA_VERSION,
      '@_generatedAt': document.metadata.generatedAt || new Date().toISOString(),
      metadata: document.metadata,
      blueprint: {
        title: document.blueprint.title,
        notes: document.blueprint.notes,
        rows: { row: document.blueprint.rows.map((row, index) => ({ '@_index': index, data: jsonNode(row) })) },
      },
    },
  });
}

function assertSafeXml(xml: string | Buffer): string {
  const text = Buffer.isBuffer(xml) ? xml.toString('utf8') : xml;
  if (Buffer.byteLength(text) > MAX_XML_BYTES) throw new Error('Quiz XML exceeds the 25 MB limit.');
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('DTD and external entities are not allowed in quiz XML.');
  const elementCount = (text.match(/<[^!?/][^>]*>/g) || []).length;
  if (elementCount > MAX_XML_ELEMENTS) throw new Error('Quiz XML contains too many elements.');
  const validation = XMLValidator.validate(text, { allowBooleanAttributes: false });
  if (validation !== true) throw new Error(`Invalid quiz XML: ${validation.err.msg}`);
  return text;
}

export function parseQuizPackageXml(xml: string | Buffer): QuizPackageDocument {
  const parsed = parser.parse(assertSafeXml(xml));
  const root = parsed.quizPackage;
  if (!root) throw new Error('Expected a <quizPackage> root element.');
  if (root['@_schemaVersion'] !== QUIZ_XML_SCHEMA_VERSION) {
    throw new Error(`Unsupported quiz XML schema version: ${root['@_schemaVersion'] || 'missing'}.`);
  }

  const rows = arrayOf(root.blueprint?.rows?.row).map((row: any) => readJsonNode(row.data, {}));
  const questions = arrayOf(root.questions?.question).map((question: any, index) => ({
    id: question['@_id'],
    type: question['@_type'],
    orderIndex: Number(question['@_orderIndex'] ?? index),
    points: Number(question['@_points'] ?? 1),
    content: String(question.content?.text ?? ''),
    contentBlocks: readJsonNode(question.content?.blocks),
    options: readJsonNode(question.options, []),
    interactionConfig: readJsonNode(question.interaction, {}),
    answerKey: readJsonNode(question.answerKey, {}),
    gradingConfig: readJsonNode(question.grading, {}),
    explanation: question.explanation ? String(question.explanation) : null,
    taxonomy: readJsonNode(question.taxonomy, {}),
  }));

  if (!String(root.metadata?.title || '').trim()) throw new Error('Quiz XML metadata.title is required.');
  if (!questions.length) throw new Error('Quiz XML must contain at least one question.');

  return {
    schemaVersion: QUIZ_XML_SCHEMA_VERSION,
    metadata: {
      id: root.metadata?.id ? String(root.metadata.id) : undefined,
      title: String(root.metadata.title),
      description: root.metadata?.description ? String(root.metadata.description) : undefined,
      subject: root.metadata?.subject ? String(root.metadata.subject) : undefined,
      author: root.metadata?.author ? String(root.metadata.author) : undefined,
      generatedAt: root['@_generatedAt'],
    },
    settings: readJsonNode(root.settings, {}),
    blueprint: {
      title: root.blueprint?.title ? String(root.blueprint.title) : null,
      notes: root.blueprint?.notes ? String(root.blueprint.notes) : null,
      rows,
    },
    questions,
    media: arrayOf(root.media?.asset).map((asset: any) => ({ url: asset['@_url'], kind: asset['@_kind'], alt: asset['@_alt'] })),
  };
}
