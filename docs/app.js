const state = {
  index: null,
  currentChapter: null,
  activeTab: 'notes',
  bookFilter: 'all',
  fcIndex: 0,
  fcFlipped: false,
  mcqSelections: {},
  theme: localStorage.getItem('cfa_theme') || 'warm',
  masteredCards: JSON.parse(localStorage.getItem('cfa_mastered') || '{}'),
  geminiKey: localStorage.getItem('cfa_gemini_key') || '',
};

function initMermaid() {
  if (!window.mermaid) return;
  window.mermaid.initialize({
    startOnLoad: false,
    theme: state.theme === 'dusk' ? 'dark' : 'neutral',
    securityLevel: 'loose',
    fontFamily: 'Plus Jakarta Sans, sans-serif',
    themeVariables: { fontSize: '17px' },
    flowchart: { nodeSpacing: 48, rankSpacing: 58, padding: 18, useMaxWidth: false },
  });
}

document.documentElement.setAttribute('data-theme', state.theme);
initMermaid();

const el = {
  main: document.getElementById('mainContent'),
  drawer: document.getElementById('chapterDrawer'),
  backdrop: document.getElementById('drawerBackdrop'),
  publishedList: document.getElementById('publishedList'),
  upcomingList: document.getElementById('upcomingList'),
  streakPill: document.getElementById('streakPill'),
  fcDot: document.getElementById('fcDot'),
  progressBar: document.getElementById('readingProgress'),
  doubtDock: document.getElementById('doubtDock'),
  doubtMessages: document.getElementById('doubtMessages'),
  doubtInput: document.getElementById('doubtInput'),
  doubtKeyBox: document.getElementById('doubtKeyBox'),
  doubtChapterLabel: document.getElementById('doubtChapterLabel'),
};

if (window.innerWidth >= 1180) {
  el.doubtDock.classList.add('open');
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function asArray(val) {
  if (Array.isArray(val)) return val;
  if (val && typeof val === 'object') return [val];
  return [];
}

function toggleDrawer(open) {
  el.drawer.classList.toggle('open', open);
  el.backdrop.classList.toggle('open', open);
}

document.getElementById('menuBtn').addEventListener('click', () => toggleDrawer(true));
document.getElementById('closeDrawerBtn').addEventListener('click', () => toggleDrawer(false));
el.backdrop.addEventListener('click', () => toggleDrawer(false));

document.getElementById('themeBtn').addEventListener('click', () => {
  state.theme = state.theme === 'warm' ? 'dusk' : 'warm';
  localStorage.setItem('cfa_theme', state.theme);
  document.documentElement.setAttribute('data-theme', state.theme);
  initMermaid();
  renderCurrentTab();
});

document.querySelectorAll('.nav-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.activeTab = btn.dataset.tab;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderCurrentTab();
  });
});

document.getElementById('bookFilters').addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-chip');
  if (!btn) return;
  document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  state.bookFilter = btn.dataset.book;
  renderDrawerLists();
});

window.addEventListener('scroll', () => {
  const docH = document.documentElement.scrollHeight - window.innerHeight;
  const pct = docH > 0 ? Math.min(100, (window.scrollY / docH) * 100) : 0;
  el.progressBar.style.width = `${pct}%`;
});

/* Floating Right-Side AI Doubt Solver */
document.getElementById('doubtFab').addEventListener('click', () => {
  el.doubtDock.classList.add('open');
  el.doubtInput.focus();
});
document.getElementById('doubtCloseBtn').addEventListener('click', () => {
  el.doubtDock.classList.remove('open');
});
document.getElementById('doubtKeyBtn').addEventListener('click', () => {
  el.doubtKeyBox.classList.toggle('hidden');
  document.getElementById('geminiKeyInput').value = state.geminiKey;
});
document.getElementById('saveKeyBtn').addEventListener('click', () => {
  const val = document.getElementById('geminiKeyInput').value.trim();
  state.geminiKey = val;
  localStorage.setItem('cfa_gemini_key', val);
  el.doubtKeyBox.classList.add('hidden');
  appendDoubtMsg('bot', val ? 'Gemini API key saved! Ask me any question about this chapter.' : 'API key cleared.');
});

function appendDoubtMsg(role, htmlText) {
  const div = document.createElement('div');
  div.className = `doubt-msg ${role}`;
  div.innerHTML = htmlText;
  el.doubtMessages.appendChild(div);
  el.doubtMessages.scrollTop = el.doubtMessages.scrollHeight;
}

function buildChapterContext() {
  const ch = state.currentChapter;
  if (!ch) return '';
  const parts = [`Chapter: ${ch.title} (Book ${ch.bookNumber}, Reading ${ch.readingNumber})`];
  if (ch.overview) parts.push(`Overview: ${ch.overview}`);
  if (ch.glossary && ch.glossary.length) {
    parts.push('\nGlossary:');
    ch.glossary.forEach(g => parts.push(`- ${g.term} (${g.fullForm}): ${g.meaning || ''}`));
  }
  (ch.sections || []).forEach(s => {
    parts.push(`\n## ${s.title}`);
    (s.points || []).forEach(p => parts.push(`- ${p.replace(/<[^>]+>/g, '')}`));
    if (s.example) {
      parts.push(`Example (${s.example.title}): ${s.example.scenario} -> ${s.example.solution.replace(/<[^>]+>/g, '')}`);
    }
  });
  return parts.join('\n');
}

async function askGemini(question) {
  const sendBtn = document.getElementById('doubtSendBtn');
  sendBtn.disabled = true;
  sendBtn.textContent = 'Asking Gemini...';

  try {
    const prompt = `You are a clear, patient CFA Level I tutor. A student is reading this chapter and has a doubt. Explain it step-by-step in simple, intuitive language with a concrete example if helpful, grounded in this chapter:\n\n${buildChapterContext()}\n\nStudent's question: ${question}`;
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(state.geminiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    });
    const data = await resp.json();
    const answer = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (answer) {
      const formatted = escapeHtml(answer)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>');
      appendDoubtMsg('bot', formatted);
    } else {
      appendDoubtMsg('bot', `Gemini API error: ${escapeHtml(data?.error?.message || 'No response received. Check your API key in ⚙.')}`);
    }
  } catch (err) {
    appendDoubtMsg('bot', `Network error reaching Gemini: ${escapeHtml(err.message)}`);
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = 'Ask Gemini →';
  }
}

document.getElementById('doubtForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const question = el.doubtInput.value.trim();
  if (!question) return;

  if (!state.geminiKey) {
    el.doubtKeyBox.classList.remove('hidden');
    appendDoubtMsg('bot', 'Please paste your Gemini API key above (in ⚙) and click Save—every doubt is sent directly to Gemini for a full explanation.');
    document.getElementById('geminiKeyInput').focus();
    return;
  }

  el.doubtInput.value = '';
  appendDoubtMsg('user', escapeHtml(question));
  await askGemini(question);
});

async function init() {
  try {
    const res = await fetch('./data/index.json?v=' + Date.now());
    state.index = await res.json();
    el.streakPill.textContent = `${state.index.publishedCount} / ${state.index.totalCatalogChapters}`;

    const hashId = window.location.hash.replace('#', '');
    const targetId =
      (hashId && state.index.publishedChapters.some(c => c.id === hashId) && hashId) ||
      state.index.currentChapterId ||
      state.index.publishedChapters[state.index.publishedChapters.length - 1]?.id;

    renderDrawerLists();
    if (targetId) {
      await loadChapter(targetId);
    } else {
      el.main.innerHTML = `<div class="empty-fc"><h2>No Chapters Published Yet</h2><p>Run the morning workflow to publish Day 1!</p></div>`;
    }
  } catch (err) {
    el.main.innerHTML = `<div class="empty-fc"><h2>Could not load chapters</h2><p>${escapeHtml(err.message)}</p></div>`;
  }
}

function renderDrawerLists() {
  if (!state.index) return;
  const filter = state.bookFilter;

  const pub = state.index.publishedChapters.filter(c => filter === 'all' || String(c.bookNumber) === filter);
  el.publishedList.innerHTML = pub.map(c => `
    <li class="chapter-item ${state.currentChapter?.id === c.id ? 'active' : ''}" data-id="${c.id}">
      <div class="chapter-item-meta">
        <span>Day ${c.dayIndex} · Book ${c.bookNumber} · R${c.readingNumber}</span>
        <span>${c.hasFlashcards ? '⚡ Cards' : '📖 Notes'}</span>
      </div>
      <div class="chapter-item-title">${escapeHtml(c.title)}</div>
    </li>
  `).join('') || '<li class="chapter-item">No published chapters in this book yet.</li>';

  el.publishedList.querySelectorAll('.chapter-item[data-id]').forEach(item => {
    item.addEventListener('click', () => {
      toggleDrawer(false);
      loadChapter(item.dataset.id);
    });
  });

  const up = state.index.upcomingChapters.filter(c => filter === 'all' || String(c.bookNumber) === filter);
  el.upcomingList.innerHTML = up.map(c => `
    <li class="chapter-item">
      <div class="chapter-item-meta"><span>Day ${c.dayIndex} · Book ${c.bookNumber} · R${c.readingNumber}</span><span>Upcoming</span></div>
      <div class="chapter-item-title">${escapeHtml(c.title)}</div>
    </li>
  `).join('');
}

async function loadChapter(id) {
  el.main.innerHTML = `<div class="loading-state"><div class="spinner"></div><p>Opening chapter...</p></div>`;
  try {
    const res = await fetch(`./data/chapters/${id}.json?v=` + Date.now());
    if (!res.ok) throw new Error(`HTTP ${res.status} loading ${id}.json`);
    state.currentChapter = await res.json();
    state.fcIndex = 0;
    state.fcFlipped = false;
    state.mcqSelections = {};
    window.location.hash = id;
    el.doubtChapterLabel.textContent = `R${state.currentChapter.readingNumber}: ${state.currentChapter.title}`;

    const hasCards = Array.isArray(state.currentChapter.flashcards) && state.currentChapter.flashcards.length > 0;
    el.fcDot.classList.toggle('hidden', !hasCards);

    renderDrawerLists();
    renderCurrentTab();
  } catch (err) {
    el.main.innerHTML = `<div class="empty-fc"><h2>Could not load chapter</h2><p>${escapeHtml(err.message)}</p></div>`;
  }
}

function renderCurrentTab() {
  if (!state.currentChapter) return;
  try {
    if (state.activeTab === 'notes') renderNotes();
    else renderFlashcards();
  } catch (err) {
    el.main.innerHTML = `<div class="empty-fc"><h2>Render Error</h2><p>${escapeHtml(err.message)}</p></div>`;
  }
}

function buildPracticeHtml(ch) {
  const fitbs = ch.fillInTheBlanks || [];
  const mcqs = ch.mcqs || [];
  const openQs = ch.openEndedQuestions || [];

  const fitbHtml = fitbs.map((item, idx) => {
    let blankCounter = 0;
    const formatted = escapeHtml(item.prompt).replace(/___/g, () => {
      const bIdx = blankCounter++;
      return `<input type="text" class="blank-input" data-fitb="${idx}" data-blank="${bIdx}" placeholder="type here..." autocomplete="off" />`;
    });
    return `
      <div class="fitb-card" id="fitb-card-${idx}">
        <div class="fitb-prompt"><strong>${idx + 1}.</strong> ${formatted}</div>
        <div class="quiz-feedback" id="fitb-fb-${idx}"></div>
      </div>
    `;
  }).join('');

  const mcqHtml = mcqs.map((q, idx) => `
    <div class="mcq-card" id="mcq-card-${idx}">
      <div><strong>Q${idx + 1}.</strong> ${escapeHtml(q.question)}</div>
      <div class="mcq-options">
        ${q.options.map((opt, oIdx) => `
          <button class="mcq-option" data-q="${idx}" data-opt="${oIdx}">
            <strong>${String.fromCharCode(65 + oIdx)}.</strong> ${escapeHtml(opt)}
          </button>
        `).join('')}
      </div>
      <div class="quiz-feedback" id="mcq-fb-${idx}"></div>
    </div>
  `).join('');

  const openHtml = openQs.map((q, idx) => `
    <div class="open-card" id="open-card-${idx}">
      <div><strong>Think Q${idx + 1}.</strong> ${escapeHtml(q.question)}</div>
      <textarea class="open-textarea" placeholder="Write your reasoning here before revealing the model answer..."></textarea>
      <button type="button" class="open-reveal-btn" data-open="${idx}">Check / Reveal Model Answer</button>
      <div class="open-model-answer" id="open-ans-${idx}">
        <strong>Model Answer:</strong> ${escapeHtml(q.modelAnswer)}
      </div>
    </div>
  `).join('');

  return `
    <div class="practice-divider" id="practiceSection">
      <div class="hero-card">
        <div class="hero-tags"><span class="tag day">Interactive Knowledge Check</span></div>
        <h2 style="font-size: 1.5rem; margin-bottom: 6px;">Test Your Understanding</h2>
        <p class="hero-summary">5 Fill-in-the-Blanks, 2 MCQs, and 5 Think-Without-Options questions.</p>
      </div>

      ${fitbs.length ? `<h2 class="quiz-section-title">✍️ Fill in the Blanks (${fitbs.length})</h2>${fitbHtml}` : ''}
      ${mcqs.length ? `<h2 class="quiz-section-title">🎯 Multiple Choice (${mcqs.length})</h2>${mcqHtml}` : ''}

      <button class="btn-primary" id="submitQuizBtn">Grade Fill-in-the-Blanks & MCQs</button>
      <div id="quizScoreArea"></div>

      ${openQs.length ? `<h2 class="quiz-section-title">💭 Think & Explain — No Options (${openQs.length})</h2>${openHtml}` : ''}
    </div>
  `;
}

function wirePracticeHandlers(ch) {
  const fitbs = ch.fillInTheBlanks || [];
  const mcqs = ch.mcqs || [];

  el.main.querySelectorAll('.mcq-option').forEach(btn => {
    btn.addEventListener('click', () => {
      const qIdx = btn.dataset.q;
      el.main.querySelectorAll(`.mcq-option[data-q="${qIdx}"]`).forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      state.mcqSelections[qIdx] = Number(btn.dataset.opt);
    });
  });

  el.main.querySelectorAll('.open-reveal-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = btn.dataset.open;
      const box = document.getElementById(`open-ans-${idx}`);
      box.classList.toggle('show');
      btn.textContent = box.classList.contains('show') ? 'Hide Model Answer' : 'Check / Reveal Model Answer';
    });
  });

  document.getElementById('submitQuizBtn')?.addEventListener('click', () => {
    let total = 0, correct = 0;

    fitbs.forEach((item, idx) => {
      const inputs = el.main.querySelectorAll(`.blank-input[data-fitb="${idx}"]`);
      let allOk = true;
      inputs.forEach((inp, bIdx) => {
        total++;
        const expected = (item.answers[bIdx] || '').trim().toLowerCase();
        const acceptable = expected.split('|').map(s => s.trim());
        const userVal = inp.value.trim().toLowerCase();
        if (acceptable.includes(userVal)) {
          inp.classList.remove('wrong');
          inp.classList.add('correct');
          correct++;
        } else {
          inp.classList.remove('correct');
          inp.classList.add('wrong');
          allOk = false;
        }
      });
      const fb = document.getElementById(`fitb-fb-${idx}`);
      fb.className = `quiz-feedback show ${allOk ? 'ok' : 'err'}`;
      fb.innerHTML = allOk
        ? `✅ Exact match! ${escapeHtml(item.explanation || '')}`
        : `❌ Answer: <strong>${escapeHtml(item.answers.map(a => a.split('|')[0]).join(', '))}</strong>. ${escapeHtml(item.explanation || '')}`;
    });

    mcqs.forEach((q, idx) => {
      total++;
      const chosen = state.mcqSelections[idx];
      const isRight = chosen === q.correctIndex;
      if (isRight) correct++;
      el.main.querySelectorAll(`.mcq-option[data-q="${idx}"]`).forEach(btn => {
        const oIdx = Number(btn.dataset.opt);
        btn.classList.remove('correct', 'wrong');
        if (oIdx === q.correctIndex) btn.classList.add('correct');
        else if (oIdx === chosen && !isRight) btn.classList.add('wrong');
      });
      const fb = document.getElementById(`mcq-fb-${idx}`);
      fb.className = `quiz-feedback show ${isRight ? 'ok' : 'err'}`;
      fb.innerHTML = `${isRight ? '✅ Correct!' : '❌ Incorrect.'} ${escapeHtml(q.explanation || '')}`;
    });

    const pct = total ? Math.round((correct / total) * 100) : 0;
    document.getElementById('quizScoreArea').innerHTML = `
      <div class="score-banner">🎯 Auto-Graded Score: ${correct} / ${total} (${pct}%)</div>
    `;
  });
}

async function renderNotes() {
  const ch = state.currentChapter;
  const diagramsHtml = asArray(ch.diagrams).map((d, i) => `
    <div class="diagram-card">
      <h3>📊 ${escapeHtml(d.title)}</h3>
      <p class="diagram-caption">${escapeHtml(d.caption || '')}</p>
      <div class="mermaid-wrap">
        <pre class="mermaid" id="mermaid-${i}">${d.mermaid}</pre>
      </div>
    </div>
  `).join('');

  const sectionsHtml = asArray(ch.sections).map((sec, idx) => `
    <section class="concept-card">
      <div class="concept-header">
        <div class="concept-num">${idx + 1}</div>
        <h2>${escapeHtml(sec.title)}</h2>
      </div>
      <ul class="theory-points">
        ${asArray(sec.points).map(p => `<li>${p}</li>`).join('')}
      </ul>
      ${asArray(sec.tables).filter(t => t && Array.isArray(t.headers) && Array.isArray(t.rows)).map(t => `
        <div class="table-wrap">
          <table>
            <thead><tr>${t.headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
            <tbody>${t.rows.map(r => `<tr>${asArray(r).map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        </div>
      `).join('')}
      ${asArray(sec.callouts).map(c => `
        <div class="callout ${escapeHtml(c.type || 'trap')}">
          <div class="callout-title">${escapeHtml(c.label || c.type)}</div>
          <div>${c.text}</div>
        </div>
      `).join('')}
      ${sec.example ? `
        <div class="example-box">
          <span class="example-badge">📘 Book Example</span>
          <div class="example-title">${escapeHtml(sec.example.title)}</div>
          <div class="example-scenario">${sec.example.scenario}</div>
          <div class="example-solution"><strong>Walkthrough:</strong> ${sec.example.solution}</div>
        </div>
      ` : ''}
    </section>
  `).join('');

  el.main.innerHTML = `
    <div class="hero-card">
      <div class="hero-tags">
        <span class="tag day">Day ${ch.dayIndex}</span>
        <span class="tag">Book ${ch.bookNumber} · Reading ${ch.readingNumber}</span>
        <span class="tag time">⏱ ${escapeHtml(ch.readTime || '15 min read')}</span>
      </div>
      <h1>${escapeHtml(ch.title)}</h1>
      <p class="hero-summary">${escapeHtml(ch.overview || '')}</p>
    </div>

    ${ch.los && ch.los.length ? `
      <div class="los-box">
        <h3>🎯 Learning Outcome Statements</h3>
        <ul class="los-list">
          ${ch.los.map(l => `<li><span class="los-id">${escapeHtml(l.id)}</span><span>${escapeHtml(l.text)}</span></li>`).join('')}
        </ul>
      </div>
    ` : ''}

    ${ch.glossary && ch.glossary.length ? `
      <div class="glossary-box">
        <h3>📖 Glossary &amp; Full Forms</h3>
        <div class="glossary-grid">
          ${ch.glossary.map(g => `
            <div class="glossary-item">
              <div class="glossary-term">${escapeHtml(g.term)}</div>
              <div class="glossary-full">${escapeHtml(g.fullForm)}</div>
              ${g.meaning ? `<div class="glossary-meaning">${escapeHtml(g.meaning)}</div>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    ${diagramsHtml}
    ${sectionsHtml}
    ${buildPracticeHtml(ch)}
  `;

  wirePracticeHandlers(ch);

  try {
    if (window.mermaid) {
      initMermaid();
      await window.mermaid.run({ nodes: document.querySelectorAll('.mermaid') });
    } else {
      const waitMermaid = setInterval(async () => {
        if (window.mermaid) {
          clearInterval(waitMermaid);
          initMermaid();
          try { await window.mermaid.run({ nodes: document.querySelectorAll('.mermaid') }); } catch {}
        }
      }, 250);
      setTimeout(() => clearInterval(waitMermaid), 10000);
    }
  } catch (e) {
    console.warn('Mermaid render warning:', e);
  }
}

function renderFlashcards() {
  const ch = state.currentChapter;
  const cards = ch.flashcards || [];
  if (!cards.length) {
    el.main.innerHTML = `
      <div class="empty-fc">
        <h2>🌆 Evening Flashcards Coming at 5:00 PM</h2>
        <p style="color: var(--text-muted); margin-top: 8px;">
          Read today's notes & complete the practice questions first. At 5:00 PM IST, revision flashcards for <strong>${escapeHtml(ch.title)}</strong> will appear here!
        </p>
      </div>
    `;
    return;
  }

  const card = cards[state.fcIndex];
  const cardKey = `${ch.id}-${state.fcIndex}`;
  const isMastered = !!state.masteredCards[cardKey];

  el.main.innerHTML = `
    <div class="hero-card">
      <div class="hero-tags">
        <span class="tag day">Evening Revision</span>
        <span class="tag">${cards.length} Flashcards</span>
      </div>
      <h1>${escapeHtml(ch.title)}</h1>
    </div>

    <div class="fc-progress">
      <span>Card ${state.fcIndex + 1} of ${cards.length}</span>
      <span>${isMastered ? '✅ Mastered' : '🔄 In Review'}</span>
    </div>

    <div class="fc-wrapper">
      <div class="fc-card ${state.fcFlipped ? 'flipped' : ''}" id="fcCard">
        <div class="fc-face fc-front">
          <span class="fc-tag">${escapeHtml(card.tag || 'Concept')}</span>
          <h3 style="font-size: 1.15rem; line-height: 1.4;">${escapeHtml(card.front)}</h3>
          <span class="fc-hint">Tap card to flip</span>
        </div>
        <div class="fc-face fc-back">
          <span class="fc-tag">Answer</span>
          <p style="font-size: 0.98rem; line-height: 1.55;">${card.back}</p>
          <span class="fc-hint">Tap card to flip back</span>
        </div>
      </div>
    </div>

    <div class="fc-controls">
      <button class="btn-secondary" id="prevFcBtn">← Prev</button>
      <button class="btn-secondary" id="masterFcBtn">${isMastered ? 'Unmark Mastered' : '✓ Got It'}</button>
      <button class="btn-secondary" id="nextFcBtn">Next →</button>
    </div>
  `;

  document.getElementById('fcCard').addEventListener('click', () => {
    state.fcFlipped = !state.fcFlipped;
    document.getElementById('fcCard').classList.toggle('flipped', state.fcFlipped);
  });

  document.getElementById('prevFcBtn').addEventListener('click', () => {
    state.fcIndex = (state.fcIndex - 1 + cards.length) % cards.length;
    state.fcFlipped = false;
    renderFlashcards();
  });

  document.getElementById('nextFcBtn').addEventListener('click', () => {
    state.fcIndex = (state.fcIndex + 1) % cards.length;
    state.fcFlipped = false;
    renderFlashcards();
  });

  document.getElementById('masterFcBtn').addEventListener('click', () => {
    if (state.masteredCards[cardKey]) delete state.masteredCards[cardKey];
    else state.masteredCards[cardKey] = true;
    localStorage.setItem('cfa_mastered', JSON.stringify(state.masteredCards));
    renderFlashcards();
  });
}

init();
