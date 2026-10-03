import { readFileSync } from 'fs';

const words: string[] = readFileSync(0, 'utf8').trim().split(/\s+/).filter((w) => w.length > 0);
const counts = new Map<string, number>();
for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);

let bestWord = '';
let bestCount = 0;
for (const [word, count] of counts) {
  if (count > bestCount || (count === bestCount && word < bestWord)) {
    bestWord = word;
    bestCount = count;
  }
}
console.log(`${bestWord} ${bestCount}`);
