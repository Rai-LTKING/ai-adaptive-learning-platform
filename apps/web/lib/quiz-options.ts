export interface PreparedQuizOption {
  id: string;
  originalIndex: number;
  displayLetter: string;
  rawText: string;
  cleanedText: string;
  imageUrl?: string;
}

export function cleanQuizOptionText(text: string): string {
  return text.replace(/^[A-Za-z][.)\-:\s]\s*/, '').trim();
}

function seedNumber(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function deterministicShuffle<T>(items: T[], seed: string): T[] {
  const shuffled = [...items];
  let state = seedNumber(seed) || 1;
  const random = () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  for (let index = shuffled.length - 1; index > 0; index--) {
    const target = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}

export function deterministicNonIdentityShuffle<T>(items: T[], seed: string): T[] {
  const shuffled = deterministicShuffle(items, seed);
  if (items.length > 1 && shuffled.every((item, index) => item === items[index])) {
    return [...shuffled.slice(1), shuffled[0]];
  }
  return shuffled;
}

export function prepareQuizOptions(rawOptions: unknown, optionImages?: Record<number, string>): PreparedQuizOption[] {
  const source = Array.isArray(rawOptions) ? rawOptions : [];
  return source.map((option, index) => {
    const objectOption = option && typeof option === 'object' && !Array.isArray(option) ? option as Record<string, unknown> : null;
    const rawText = objectOption ? String(objectOption.text || '') : String(option || '');
    return {
      id: objectOption?.id ? String(objectOption.id) : String.fromCharCode(65 + index),
      originalIndex: index,
      displayLetter: String.fromCharCode(65 + index),
      rawText,
      cleanedText: cleanQuizOptionText(rawText) || rawText,
      imageUrl: objectOption?.imageUrl ? String(objectOption.imageUrl) : optionImages?.[index],
    };
  });
}
