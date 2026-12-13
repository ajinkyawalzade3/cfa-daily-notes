import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const dataDir = path.join(ROOT, 'data');
const chaptersDir = path.join(dataDir, 'chapters');
const docsDataDir = path.join(ROOT, 'docs', 'data');
const docsChaptersDir = path.join(docsDataDir, 'chapters');

fs.mkdirSync(chaptersDir, { recursive: true });
fs.mkdirSync(docsChaptersDir, { recursive: true });

const catalog = JSON.parse(fs.readFileSync(path.join(dataDir, 'catalog.json'), 'utf8'));
const progress = JSON.parse(fs.readFileSync(path.join(dataDir, 'progress.json'), 'utf8'));

const publishedChapters = [];
for (const entry of catalog) {
  const chFile = path.join(chaptersDir, `${entry.id}.json`);
  if (fs.existsSync(chFile)) {
    const chData = JSON.parse(fs.readFileSync(chFile, 'utf8'));
    fs.writeFileSync(path.join(docsChaptersDir, `${entry.id}.json`), JSON.stringify(chData, null, 2));
    publishedChapters.push({
      id: entry.id,
      dayIndex: entry.dayIndex,
      bookNumber: entry.bookNumber,
      bookLabel: entry.bookLabel,
      readingNumber: entry.readingNumber,
      title: entry.title,
      publishedAt: chData.publishedAt || null,
      hasFlashcards: Array.isArray(chData.flashcards) && chData.flashcards.length > 0,
      flashcardsCount: Array.isArray(chData.flashcards) ? chData.flashcards.length : 0,
      quizCount: (chData.mcqs?.length || 0) + (chData.fillInTheBlanks?.length || 0),
    });
  }
}

const indexPayload = {
  updatedAt: new Date().toISOString(),
  currentChapterId: progress.currentChapterId,
  totalCatalogChapters: catalog.length,
  publishedCount: publishedChapters.length,
  publishedChapters,
  upcomingChapters: catalog
    .filter(c => !publishedChapters.some(p => p.id === c.id))
    .slice(0, 10)
    .map(c => ({ id: c.id, dayIndex: c.dayIndex, bookNumber: c.bookNumber, readingNumber: c.readingNumber, title: c.title }))
};

fs.writeFileSync(path.join(docsDataDir, 'index.json'), JSON.stringify(indexPayload, null, 2));
console.log(`Site built: ${publishedChapters.length} published chapter(s) synced to docs/data/.`);
