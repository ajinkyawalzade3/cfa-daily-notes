import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PDFParse } from 'pdf-parse';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const BOOKS_DIR = path.resolve(ROOT, '..');

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'catalog.json'), 'utf8'));
const outDir = path.join(ROOT, 'data', 'raw');
fs.mkdirSync(outDir, { recursive: true });

const byBook = {};
for (const ch of catalog) {
  byBook[ch.bookFile] = byBook[ch.bookFile] || [];
  byBook[ch.bookFile].push(ch);
}

let count = 0;
for (const [bookFile, chapters] of Object.entries(byBook)) {
  const pdfPath = path.join(BOOKS_DIR, bookFile);
  const buf = fs.readFileSync(pdfPath);
  const parser = new PDFParse({ data: buf });
  for (const ch of chapters) {
    const pages = [];
    for (let p = ch.startPage; p <= ch.endPage; p++) pages.push(p);
    const res = await parser.getText({ partial: pages });
    const clean = res.text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    fs.writeFileSync(path.join(outDir, `${ch.id}.txt`), clean, 'utf8');
    count++;
  }
  await parser.destroy();
}

console.log(`Extracted all ${count} chapters into data/raw/`);
