import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PDFParse } from 'pdf-parse';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const BOOKS_DIR = path.resolve(ROOT, '..');

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'catalog.json'), 'utf8'));
const progressPath = path.join(ROOT, 'data', 'progress.json');
const progress = JSON.parse(fs.readFileSync(progressPath, 'utf8'));

const arg = process.argv[2] || '--next';
let chapter;
if (arg === '--next') {
  const completed = new Set(progress.completedChapters || []);
  chapter = catalog.find(c => !completed.has(c.id));
  if (!chapter) {
    console.log('ALL_COMPLETED');
    process.exit(0);
  }
} else if (arg === '--current') {
  chapter = catalog.find(c => c.id === progress.currentChapterId);
} else {
  chapter = catalog.find(c => c.id === arg);
}

if (!chapter) {
  console.error(`Chapter not found for arg: ${arg}`);
  process.exit(1);
}

const pdfPath = path.join(BOOKS_DIR, chapter.bookFile);
const buf = fs.readFileSync(pdfPath);
const parser = new PDFParse({ data: buf });

const pageNumbers = [];
for (let p = chapter.startPage; p <= chapter.endPage; p++) {
  pageNumbers.push(p);
}

const res = await parser.getText({ partial: pageNumbers });
await parser.destroy();

const cleanText = res.text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
const outDir = path.join(ROOT, 'data', 'raw');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `${chapter.id}.txt`);
fs.writeFileSync(outFile, cleanText, 'utf8');

console.log(JSON.stringify({
  id: chapter.id,
  dayIndex: chapter.dayIndex,
  bookNumber: chapter.bookNumber,
  bookLabel: chapter.bookLabel,
  readingNumber: chapter.readingNumber,
  title: chapter.title,
  startPage: chapter.startPage,
  endPage: chapter.endPage,
  extractedPath: outFile,
  charCount: res.text.length
}, null, 2));
