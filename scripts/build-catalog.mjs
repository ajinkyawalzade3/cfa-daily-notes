import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PDFParse } from 'pdf-parse';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOOKS = [
  { bookNumber: 2, file: '../CFA 2026 Level I SchweserNotes Book 2.pdf', label: 'Book 2: Financial Statement Analysis & Equity' },
  { bookNumber: 3, file: '../CFA 2026 Level I SchweserNotes Book 3.pdf', label: 'Book 3: Fixed Income & Derivatives' },
  { bookNumber: 4, file: '../CFA 2026 Level I SchweserNotes Book 4.pdf', label: 'Book 4: Alternatives, Portfolio Mgmt & Ethics' },
];

async function scanBook(book) {
  const pdfPath = path.resolve(__dirname, '..', book.file);
  const buf = fs.readFileSync(pdfPath);
  const parser = new PDFParse({ data: buf });
  const info = await parser.getInfo();
  const totalPages = info.total;

  // Extract all pages with page markers
  const res = await parser.getText();
  await parser.destroy();

  // pdf-parse v2 outputs `-- X of Y --` markers or we can check res.pages
  const pages = res.pages || [];
  const readings = [];

  for (let i = 0; i < pages.length; i++) {
    const pageNum = pages[i].num || (i + 1);
    const text = (pages[i].text || '').trim();
    // Skip TOC/LOS pages (usually first ~12 pages)
    if (pageNum < 8) continue;

    // Match READING XX at the start of a page
    const match = text.match(/^READING\s+(\d+)\s*\n([^\n]+(?:\n[^\n]+)?)/m);
    if (match && text.indexOf(match[0]) < 80) {
      const readingNum = parseInt(match[1], 10);
      // Avoid duplicates if a header repeats
      if (readings.some(r => r.readingNumber === readingNum)) continue;

      // Clean up title: take lines after READING XX until MODULE or INTRODUCTION or LOS or LEARNING
      const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
      const rIdx = lines.findIndex(l => /^READING\s+\d+$/.test(l));
      const titleLines = [];
      for (let j = rIdx + 1; j < lines.length && j < rIdx + 5; j++) {
        if (/^(MODULE|INTRODUCTION|LOS|LEARNING|The candidate)/i.test(lines[j])) break;
        titleLines.push(lines[j]);
      }
      const rawTitle = titleLines.join(' ').replace(/\s+/g, ' ').trim();
      // Title case
      const title = rawTitle
        .toLowerCase()
        .replace(/\b\w/g, c => c.toUpperCase())
        .replace(/\b(I|Ii|Iii|Iv|U\.s\.|Gaap|Ifrs|Eps|Esg|Cfa)\b/g, m => m.toUpperCase());

      readings.push({
        id: `b${book.bookNumber}-r${readingNum}`,
        bookNumber: book.bookNumber,
        bookFile: path.basename(pdfPath),
        bookLabel: book.label,
        readingNumber: readingNum,
        title,
        startPage: pageNum,
        endPage: totalPages,
      });
    }
  }

  for (let i = 0; i < readings.length - 1; i++) {
    readings[i].endPage = readings[i + 1].startPage - 1;
  }

  return { bookNumber: book.bookNumber, totalPages, readings };
}

(async () => {
  const catalog = [];
  for (const book of BOOKS) {
    console.log(`Scanning Book ${book.bookNumber}...`);
    const result = await scanBook(book);
    console.log(`  Found ${result.readings.length} readings (${result.totalPages} pages)`);
    catalog.push(...result.readings);
  }

  // Add sequential day index
  catalog.forEach((item, idx) => {
    item.dayIndex = idx + 1;
  });

  const dataDir = path.resolve(__dirname, '..', 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'catalog.json'), JSON.stringify(catalog, null, 2));

  const progressPath = path.join(dataDir, 'progress.json');
  if (!fs.existsSync(progressPath)) {
    fs.writeFileSync(progressPath, JSON.stringify({
      currentDay: 0,
      currentChapterId: null,
      status: 'not_started',
      completedChapters: [],
      history: []
    }, null, 2));
  }

  console.log(`\nTotal chapters indexed across Books 2, 3, 4: ${catalog.length}`);
  console.log('First 5:', catalog.slice(0, 5).map(c => `${c.id}: ${c.title} (pp. ${c.startPage}-${c.endPage})`));
})();
