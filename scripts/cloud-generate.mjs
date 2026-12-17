import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const mode = process.argv.includes('--evening') ? 'evening' : 'morning';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
if (!GEMINI_API_KEY) {
  console.error('Missing GEMINI_API_KEY environment variable.');
  process.exit(1);
}

const catalogPath = path.join(ROOT, 'data', 'catalog.json');
const progressPath = path.join(ROOT, 'data', 'progress.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const progress = JSON.parse(fs.readFileSync(progressPath, 'utf8'));

async function callGeminiJson(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.35,
      },
    }),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(`Gemini API error ${resp.status}: ${JSON.stringify(data)}`);
  }
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Empty response from Gemini API');
  return JSON.parse(text);
}

async function fetchChapterText(chapterId) {
  // 1. Local data/raw/<id>.txt (if present)
  const localRaw = path.join(ROOT, 'data', 'raw', `${chapterId}.txt`);
  if (fs.existsSync(localRaw)) {
    return fs.readFileSync(localRaw, 'utf8');
  }

  // 2. Private GitHub source repo (SOURCE_REPO e.g. "ajinkyawalzade3/cfa-raw-sources" + SOURCE_TOKEN)
  const sourceRepo = process.env.SOURCE_REPO;
  const sourceToken = process.env.SOURCE_TOKEN;
  if (sourceRepo && sourceToken) {
    const apiUrl = `https://api.github.com/repos/${sourceRepo}/contents/${chapterId}.txt`;
    const resp = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${sourceToken}`,
        Accept: 'application/vnd.github.raw+json',
        'User-Agent': 'cfa-daily-prep-bot',
      },
    });
    if (!resp.ok) {
      throw new Error(`Failed to fetch ${chapterId}.txt from ${sourceRepo}: ${resp.status} ${await resp.text()}`);
    }
    return await resp.text();
  }

  // 3. Google Drive direct file map (GDRIVE_FILES_JSON + GDRIVE_API_KEY)
  const gdriveMapRaw = process.env.GDRIVE_FILES_JSON;
  const gdriveKey = process.env.GDRIVE_API_KEY || GEMINI_API_KEY;
  if (gdriveMapRaw) {
    const map = JSON.parse(gdriveMapRaw);
    const fileId = map[chapterId];
    if (fileId) {
      const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&key=${encodeURIComponent(gdriveKey)}`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`Google Drive fetch failed for ${chapterId}: ${resp.status}`);
      return await resp.text();
    }
  }

  throw new Error(`No source found for ${chapterId}. Configure SOURCE_REPO + SOURCE_TOKEN (or GDRIVE_FILES_JSON) in GitHub Secrets.`);
}

async function runMorning() {
  const completed = new Set(progress.completedChapters || []);
  const next = catalog.find(c => !completed.has(c.id));
  if (!next) {
    console.log('All 65 chapters are already completed!');
    return;
  }

  console.log(`Generating Morning Notes for Day ${next.dayIndex}: ${next.id} - ${next.title}`);
  const rawText = await fetchChapterText(next.id);

  const prompt = `You are an expert CFA Level I tutor creating interactive, visually engaging, easy-to-understand daily study notes.
Read the ENTIRE SchweserNotes chapter text below carefully and return a single valid JSON object matching the exact schema.

Chapter Metadata:
- id: "${next.id}"
- dayIndex: ${next.dayIndex}
- bookNumber: ${next.bookNumber}
- bookLabel: "${next.bookLabel}"
- readingNumber: ${next.readingNumber}
- title: "${next.title}"

Requirements:
1. "glossary": Array of { "term": "...", "fullForm": "...", "meaning": "..." } covering EVERY acronym, abbreviation, and key term used in this chapter with its exact full form.
2. "los": Array of { "id": "XX.a", "text": "..." } covering EVERY Learning Outcome Statement in the chapter.
3. "diagrams": 1 to 2 Mermaid diagrams ({ "title": "...", "caption": "...", "mermaid": "flowchart TD\\n..." }) — use clear flowcharts or tree diagrams with short readable labels (quote labels with special chars).
4. "sections": Array of concept sections covering EVERY concept in the chapter (do not skip any part). Each section has:
   - "title": string
   - "points": array of crisp HTML-formatted bullet strings (use <strong> for key terms)
   - "tables": optional array of { "headers": [...], "rows": [[...]] } for comparisons
   - "callouts": optional array of { "type": "trap"|"formula"|"comparison", "label": "...", "text": "..." }
   - "example": { "title": "...", "scenario": "...", "solution": "..." } — include a worked example from the book (or grounded in the book's exact numbers/concepts) right after the theory!
5. "fillInTheBlanks": EXACTLY 5 items: { "prompt": "... ___ ...", "answers": ["exactWord"], "explanation": "..." } (number of ___ must match answers.length; use "|" for acceptable synonyms like "Sarbanes-Oxley|SOX").
6. "mcqs": EXACTLY 2 items: { "question": "...", "options": ["...", "...", "..."], "correctIndex": 0, "explanation": "..." }.
7. "openEndedQuestions": EXACTLY 5 thought-provoking questions with NO options: { "question": "...", "modelAnswer": "..." }.
8. "flashcards": [] (leave empty array for evening run).
9. Include "readTime" (e.g. "15 min read"), "publishedAt": "${new Date().toISOString()}", and "overview": "2-sentence summary".

Source Chapter Text:
${rawText.slice(0, 95000)}`;

  const chapterJson = await callGeminiJson(prompt);
  chapterJson.id = next.id;
  chapterJson.dayIndex = next.dayIndex;
  chapterJson.bookNumber = next.bookNumber;
  chapterJson.bookLabel = next.bookLabel;
  chapterJson.readingNumber = next.readingNumber;
  chapterJson.title = next.title;
  chapterJson.flashcards = [];
  chapterJson.publishedAt = new Date().toISOString();

  const outPath = path.join(ROOT, 'data', 'chapters', `${next.id}.json`);
  fs.writeFileSync(outPath, JSON.stringify(chapterJson, null, 2));

  progress.currentDay = next.dayIndex;
  progress.currentChapterId = next.id;
  progress.status = 'notes_published';
  progress.completedChapters = [...completed, next.id];
  progress.history = progress.history || [];
  progress.history.push({
    day: next.dayIndex,
    chapterId: next.id,
    notesPublishedAt: chapterJson.publishedAt,
    flashcardsPublishedAt: null,
  });
  fs.writeFileSync(progressPath, JSON.stringify(progress, null, 2));

  execSync('node scripts/build-site.mjs', { cwd: ROOT, stdio: 'inherit' });
  console.log(`Published Morning Notes for ${next.id}`);
}

async function runEvening() {
  const chId = progress.currentChapterId;
  if (!chId) {
    console.log('No currentChapterId in progress.json; skipping evening flashcards.');
    return;
  }
  const chPath = path.join(ROOT, 'data', 'chapters', `${chId}.json`);
  if (!fs.existsSync(chPath)) {
    console.error(`Chapter file not found: ${chPath}`);
    process.exit(1);
  }
  const chapter = JSON.parse(fs.readFileSync(chPath, 'utf8'));
  if (Array.isArray(chapter.flashcards) && chapter.flashcards.length > 0) {
    console.log(`Flashcards already exist for ${chId}; skipping.`);
    return;
  }

  console.log(`Generating Evening Flashcards for ${chId}: ${chapter.title}`);
  const prompt = `Create 14 high-yield CFA Level I revision flashcards for the chapter below.
Return a JSON object: { "flashcards": [ { "tag": "Concept|Formula|Exam Trap|Comparison|Example", "front": "...", "back": "..." } ] }.
Cover every key concept, full form, formula, comparison, and exam trap from this chapter. Keep fronts crisp and backs memorable.

Chapter JSON:
${JSON.stringify({ title: chapter.title, glossary: chapter.glossary, sections: chapter.sections }).slice(0, 65000)}`;

  const res = await callGeminiJson(prompt);
  if (!Array.isArray(res.flashcards) || res.flashcards.length === 0) {
    throw new Error('Gemini did not return flashcards array');
  }
  chapter.flashcards = res.flashcards;
  fs.writeFileSync(chPath, JSON.stringify(chapter, null, 2));

  const hist = (progress.history || []).find(h => h.chapterId === chId);
  if (hist) hist.flashcardsPublishedAt = new Date().toISOString();
  progress.status = 'flashcards_published';
  fs.writeFileSync(progressPath, JSON.stringify(progress, null, 2));

  execSync('node scripts/build-site.mjs', { cwd: ROOT, stdio: 'inherit' });
  console.log(`Published ${res.flashcards.length} Evening Flashcards for ${chId}`);
}

if (mode === 'evening') {
  await runEvening();
} else {
  await runMorning();
}
