/* Lustyx Docs — Copy, Open in Playground, TOC Sync, Quick Search */
(function () {
  'use strict';

  const rootPrefix = document.documentElement.dataset.root || './';
  const langRoot = document.documentElement.dataset.langRoot || rootPrefix;
  const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');
  const t = (ko, en) => (isEn ? en : ko);

  function printAliliConsoleBanner() {
    if (window.__LUSTYX_BANNER_SHOWN__ || typeof console === 'undefined' || typeof console.log !== 'function') {
      return;
    }
    window.__LUSTYX_BANNER_SHOWN__ = true;
    const title = '♥ Lustyx (.lx)  Alili Edition';
    const line1 = t(
      '여길 열어보다니 제법이네… 혹시 교수님은 아니시죠?',
      "Peeking under the hood already? You're not my professor, right?"
    );
    const line2 = t(
      '힌트: 문서 검색창(Ctrl+K)에 "교수님", "에르헤", "safeword", "import this"를 쳐 보세요.',
      'Hint: Try searching "professor", "alili", "safeword", or "import this" in Docs (Ctrl+K).'
    );
    console.log(
      `%c${title}%c\n${line1}\n%c${line2}`,
      'color:#fff;background:linear-gradient(90deg,#ff4d8d,#a970ff);padding:4px 10px;border-radius:5px;font-weight:700;font-size:13px;',
      'color:#c77dff;font-size:12px;line-height:1.6;',
      'color:#ff9ec0;background:#141117;padding:2px 6px;border-radius:4px;font-size:11px;'
    );
  }
  printAliliConsoleBanner();
  const announcer = document.getElementById('a11y-announcer');
  const THEME_STORAGE_KEY = 'lustyx-theme';
  const themeToggleBtn = document.getElementById('theme-toggle');
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  const brandLogoImgs = Array.from(document.querySelectorAll('.brand-logo-img'));

  function applyTheme(theme, opts) {
    const isLight = theme === 'light';
    if (isLight) {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isLight ? '#f5effa' : '#e86a92');
    }
    const logoSrc = `${rootPrefix}assets/${isLight ? 'lustyx-light.svg' : 'lustyx-dark.svg'}`;
    brandLogoImgs.forEach((img) => {
      img.setAttribute('src', logoSrc);
    });
    if (themeToggleBtn) {
      const label = isLight
        ? t('다크 모드로 전환', 'Switch to dark mode')
        : t('라이트 모드로 전환', 'Switch to light mode');
      themeToggleBtn.setAttribute('aria-pressed', String(isLight));
      themeToggleBtn.setAttribute('aria-label', label);
      themeToggleBtn.setAttribute('title', label);
    }
    if (opts && opts.persist) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, isLight ? 'light' : 'dark');
      } catch (_err) {}
    }
    if (opts && opts.announce) {
      announce(
        isLight
          ? t('라이트 모드로 전환되었습니다.', 'Switched to light mode.')
          : t('다크 모드로 전환되었습니다.', 'Switched to dark mode.')
      );
    }
  }

  applyTheme(
    document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
    { persist: false, announce: false }
  );

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const curLight = document.documentElement.getAttribute('data-theme') === 'light';
      applyTheme(curLight ? 'dark' : 'light', { persist: true, announce: true });
    });
  }

  function announce(message) {
    if (!announcer) return;
    announcer.textContent = '';
    requestAnimationFrame(() => {
      announcer.textContent = String(message || '');
    });
  }

  function toggleCensor(censorEl) {
    const revealed = censorEl.classList.toggle('is-revealed');
    const label = censorEl.getAttribute('data-censor-label') || censorEl.getAttribute('title') || t('스포일러', 'Spoiler');
    const textEl = censorEl.querySelector('.doc-censor-text');
    censorEl.setAttribute('aria-expanded', String(revealed));
    if (textEl) {
      textEl.setAttribute('aria-hidden', String(!revealed));
    }
    censorEl.setAttribute(
      'aria-label',
      revealed
        ? t(`${label} — 내용 표시됨 (클릭하여 숨기기)`, `${label} — revealed (click to hide)`)
        : t(`${label} (클릭하여 내용 보기)`, `${label} (click to reveal)`)
    );
    const revealedText = textEl ? (textEl.textContent || '').trim() : '';
    announce(
      revealed
        ? t(`${label} 내용 표시됨: ${revealedText}`, `${label} revealed: ${revealedText}`)
        : t(`${label} 숨겨짐`, `${label} hidden`)
    );
  }

  function base64UrlEncode(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  async function encodeSnippetForUrl(code) {
    const rawBytes = new TextEncoder().encode(code);
    if (typeof CompressionStream === 'function') {
      try {
        const cs = new CompressionStream('deflate-raw');
        const writer = cs.writable.getWriter();
        writer.write(rawBytes).catch(() => {});
        writer.close().catch(() => {});
        const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
        return 'z:' + base64UrlEncode(compressed);
      } catch (_err) {
        // fallback to plain base64url
      }
    }
    return 'b:' + base64UrlEncode(rawBytes);
  }

  // Copy, Run & Censor-bar buttons
  document.addEventListener('click', async (event) => {
    const censorEl = event.target.closest('.doc-censor');
    if (censorEl) {
      if (censorEl.classList.contains('is-revealed')) {
        const sel = window.getSelection ? window.getSelection().toString() : '';
        if (sel) return;
      }
      toggleCensor(censorEl);
      return;
    }

    const langLink = event.target.closest('.header-lang-btn');
    if (langLink) {
      const targetLang = langLink.getAttribute('data-target-lang');
      if (targetLang === 'ko' || targetLang === 'en') {
        try {
          window.localStorage.setItem('lustyx-lang', targetLang);
        } catch (_err) {}
      }
    }

    const copyLlmsBtn = event.target.closest('[data-action="copy-llms"]');
    if (copyLlmsBtn) {
      const url = copyLlmsBtn.getAttribute('data-llms-url') || `${langRoot}llms.txt`;
      const labelEl = copyLlmsBtn.querySelector('span') || copyLlmsBtn;
      const original = labelEl.dataset.origLabel || labelEl.textContent;
      labelEl.dataset.origLabel = original;
      if (labelEl._copyTimer) clearTimeout(labelEl._copyTimer);
      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const text = await resp.text();
        await navigator.clipboard.writeText(text);
        labelEl.textContent = t('복사됨 ✓', 'Copied ✓');
        announce(t('AGENTS.md 마크다운 원문이 클립보드에 복사되었습니다.', 'AGENTS.md Markdown source copied to clipboard.'));
        labelEl._copyTimer = setTimeout(() => {
          labelEl.textContent = original;
        }, 1600);
      } catch (_err) {
        labelEl.textContent = t('복사 실패', 'Copy failed');
        announce(t('마크다운 복사에 실패했습니다.', 'Failed to copy Markdown source.'));
        labelEl._copyTimer = setTimeout(() => {
          labelEl.textContent = original;
        }, 1600);
      }
      return;
    }

    const copyBtn = event.target.closest('[data-action="copy-code"]');
    if (copyBtn) {
      const block = copyBtn.closest('.code-block');
      const codeEl = block && block.querySelector('pre code');
      if (!codeEl) return;
      const original = copyBtn.dataset.origLabel || copyBtn.textContent;
      copyBtn.dataset.origLabel = original;
      if (copyBtn._copyTimer) clearTimeout(copyBtn._copyTimer);
      try {
        await navigator.clipboard.writeText(codeEl.textContent || '');
        copyBtn.textContent = t('복사됨 ✓', 'Copied ✓');
        announce(t('코드가 클립보드에 복사되었습니다.', 'Code copied to clipboard.'));
        copyBtn._copyTimer = setTimeout(() => {
          copyBtn.textContent = original;
        }, 1400);
      } catch (_err) {
        copyBtn.textContent = t('복사 실패', 'Copy failed');
        announce(t('코드 복사에 실패했습니다.', 'Failed to copy code.'));
        copyBtn._copyTimer = setTimeout(() => {
          copyBtn.textContent = original;
        }, 1400);
      }
      return;
    }

    const runBtn = event.target.closest('[data-action="run-code"]');
    if (runBtn) {
      const block = runBtn.closest('.code-block');
      const codeEl = block && block.querySelector('pre code');
      if (!codeEl) return;
      const code = (codeEl.textContent || '').replace(/\n$/, '');
      const encoded = await encodeSnippetForUrl(code);
      const langSuffix = isEn ? '&lang=en' : '';
      const targetUrl = `${rootPrefix}playground/index.html#code=${encodeURIComponent(encoded)}&autorun=1${langSuffix}`;
      if (event.ctrlKey || event.metaKey) {
        window.open(targetUrl, '_blank', 'noopener');
      } else {
        window.location.href = targetUrl;
      }
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const censorEl = event.target && event.target.closest && event.target.closest('.doc-censor');
    if (!censorEl) return;
    event.preventDefault();
    toggleCensor(censorEl);
  });

  // Mobile sidebar drawer
  const menuBtn = document.getElementById('menu-toggle');
  const backdrop = document.getElementById('sidebar-backdrop');
  const sidebarEl = document.getElementById('docs-sidebar');
  function closeSidebar(opts) {
    const wasOpen = document.body.classList.contains('sidebar-open');
    document.body.classList.remove('sidebar-open');
    if (menuBtn) {
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.setAttribute('aria-label', t('사이드바 메뉴 열기', 'Open sidebar menu'));
      if (opts && opts.restoreFocus && wasOpen) {
        menuBtn.focus();
      }
    }
  }
  if (menuBtn) {
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.addEventListener('click', () => {
      const open = document.body.classList.toggle('sidebar-open');
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? t('사이드바 메뉴 닫기', 'Close sidebar menu') : t('사이드바 메뉴 열기', 'Open sidebar menu'));
    });
  }
  if (backdrop) {
    backdrop.addEventListener('click', closeSidebar);
  }
  if (sidebarEl) {
    sidebarEl.addEventListener('click', (e) => {
      if (e.target.closest('a')) closeSidebar();
    });
  }

  // Right-side TOC active heading tracking
  const tocLinks = Array.from(document.querySelectorAll('.toc-link'));
  if (tocLinks.length > 0 && 'IntersectionObserver' in window) {
    const headingEls = tocLinks
      .map((a) => document.getElementById(decodeURIComponent((a.getAttribute('href') || '').slice(1))))
      .filter(Boolean);

    const byId = new Map(
      tocLinks.map((a) => [decodeURIComponent((a.getAttribute('href') || '').slice(1)), a])
    );

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            tocLinks.forEach((l) => l.classList.remove('active'));
            const match = byId.get(entry.target.id);
            if (match) match.classList.add('active');
            break;
          }
        }
      },
      { rootMargin: '-72px 0px -70% 0px', threshold: 0 }
    );

    headingEls.forEach((el) => observer.observe(el));
  }

  // Quick Search Modal (Ctrl+K or /) — Full-Text Heading & Body Content Search
  const searchTrigger = document.getElementById('search-trigger');
  const searchBackdrop = document.getElementById('search-backdrop');
  const searchClose = document.getElementById('search-close');
  const searchInput = document.getElementById('search-input');
  const searchStatus = document.getElementById('search-status');
  const searchResults = document.getElementById('search-results');
  let searchIndex = null;
  let selectedIdx = 0;
  let lastFocusedBeforeSearch = null;

  async function ensureSearchIndex() {
    if (searchIndex) return searchIndex;
    try {
      const resp = await fetch(`${langRoot}search-index.json`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const raw = await resp.json();
      searchIndex = Array.isArray(raw)
        ? raw.map((item, idx) => {
            const title = String(item.title || '');
            const pageTitle = String(item.pageTitle || '');
            const sectionPath = String(item.sectionPath || pageTitle);
            const keywords = String(item.keywords || '');
            const content = String(item.content || '');
            const titleLower = title.toLowerCase();
            const metaLower = `${pageTitle} ${sectionPath}`.toLowerCase();
            const keywordsLower = keywords.toLowerCase();
            const contentLower = content.toLowerCase();
            return {
              ...item,
              _idx: idx,
              title,
              pageTitle,
              sectionPath,
              keywords,
              content,
              _title: titleLower,
              _meta: metaLower,
              _keywords: keywordsLower,
              _content: contentLower,
              _all: `${titleLower}\n${metaLower}\n${keywordsLower}\n${contentLower}`,
            };
          })
        : [];
    } catch (_err) {
      return [];
    }
    return searchIndex;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function highlightMatches(text, terms) {
    if (!text) return '';
    if (!terms || !terms.length) return escapeHtml(text);
    const ordered = [...terms].sort((a, b) => b.length - a.length);
    const re = new RegExp(ordered.map(escapeRegex).join('|'), 'gi');
    let out = '';
    let lastIndex = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
      if (match.index > lastIndex) {
        out += escapeHtml(text.slice(lastIndex, match.index));
      }
      out += `<mark class="search-mark">${escapeHtml(match[0])}</mark>`;
      lastIndex = match.index + match[0].length;
      if (match[0].length === 0) re.lastIndex++;
    }
    if (lastIndex < text.length) {
      out += escapeHtml(text.slice(lastIndex));
    }
    return out;
  }

  function countOccurrences(haystack, needle, maxCount) {
    if (!needle) return 0;
    let count = 0;
    let pos = 0;
    while (count < maxCount) {
      const idx = haystack.indexOf(needle, pos);
      if (idx === -1) break;
      count++;
      pos = idx + needle.length;
    }
    return count;
  }

  function scoreSearchItem(item, fullQuery, terms) {
    for (let i = 0; i < terms.length; i++) {
      if (!item._all.includes(terms[i])) return null;
    }

    let score = 0;
    let matchedContent = false;

    if (item._title === fullQuery) {
      score += 160;
    } else if (item._title.startsWith(fullQuery)) {
      score += 110;
    } else if (item._title.includes(fullQuery)) {
      score += 80;
    }

    let titleTermHits = 0;
    for (const term of terms) {
      if (item._title.includes(term)) {
        titleTermHits++;
        score += 24;
      }
      if (item._meta.includes(term)) {
        score += 10;
      }
      if (item._keywords.includes(term)) {
        score += 8;
      }
      const contentHits = countOccurrences(item._content, term, 5);
      if (contentHits > 0) {
        matchedContent = true;
        score += 14 + Math.min(contentHits - 1, 4) * 3;
      }
    }

    if (terms.length > 1 && titleTermHits === terms.length) {
      score += 40;
    }
    if (item._meta.includes(fullQuery)) {
      score += 24;
    }
    if (item._content.includes(fullQuery)) {
      matchedContent = true;
      score += 42;
      const firstPos = item._content.indexOf(fullQuery);
      if (firstPos >= 0 && firstPos < 180) {
        score += 8;
      }
    }

    // Slight tie-breaker toward higher-level headings when scores are equal
    score += Math.max(0, 5 - (item.level || 3)) * 0.4;

    return { score, matchedContent };
  }

  function buildSnippet(content, fullQuery, terms) {
    if (!content) return '';
    const lower = content.toLowerCase();
    let matchIdx = fullQuery ? lower.indexOf(fullQuery) : -1;
    if (matchIdx === -1 && terms.length) {
      for (const term of terms) {
        const idx = lower.indexOf(term);
        if (idx !== -1 && (matchIdx === -1 || idx < matchIdx)) {
          matchIdx = idx;
        }
      }
    }

    const maxLen = 148;
    if (matchIdx === -1) {
      if (content.length <= 116) return content;
      return content.slice(0, 116).trimEnd() + '…';
    }

    let start = Math.max(0, matchIdx - 44);
    let end = Math.min(content.length, start + maxLen);
    if (end - start < maxLen && start > 0) {
      start = Math.max(0, end - maxLen);
    }

    if (start > 0) {
      const nextSpace = content.indexOf(' ', start);
      if (nextSpace !== -1 && nextSpace - start <= 14 && nextSpace < matchIdx) {
        start = nextSpace + 1;
      }
    }
    if (end < content.length) {
      const prevSpace = content.lastIndexOf(' ', end);
      if (prevSpace > matchIdx + 12 && end - prevSpace <= 16) {
        end = prevSpace;
      }
    }

    const prefix = start > 0 ? '…' : '';
    const suffix = end < content.length ? '…' : '';
    return prefix + content.slice(start, end).trim() + suffix;
  }

  const SECRET_SEARCH_ITEMS = [
    {
      triggers: ['교수님', 'professor', 'prof'],
      badge: 'SECRET',
      title: () => t('🚨 비상! 교수님 접근 감지', '🚨 Alert! Professor Detected'),
      meta: () => t('긴급 은폐 프로토콜', 'Emergency Cover Protocol'),
      snippet: () =>
        t(
          '교수님 제발 보지 마세요… 이건 그냥 순수 Python 표준 라이브러리 기반 트리 워킹 인터프리터 연구 과제입니다(아마도).',
          'Professor, please look away… this is strictly a zero-dependency Python tree-walking interpreter research project (probably).'
        ),
      href: () => `${langRoot}docs/01-basics.html`,
    },
    {
      triggers: ['safeword'],
      badge: 'EASTER EGG',
      title: () => t('💜 세이프워드 발동 — 휴식 시간', '💜 Safeword Invoked — Take a Breather'),
      meta: () => 'Aftercare Protocol',
      snippet: () =>
        t(
          '반복문만 빠져나오는 게 아니라 가끔은 코딩도 잠깐 멈추고 물 한 잔 마시고 와요. 애프터케어는 중요하니까.',
          "Breaking out of loops isn't enough—step away from the keyboard for a moment and grab some water. Aftercare matters."
        ),
      href: () => `${langRoot}docs/02-control-and-functions.html`,
    },
    {
      triggers: ['alili', 'erxe', '알릴리', '에르헤'],
      badge: 'MASCOT',
      title: () => t('♥ 에르헤 알릴리 (Erxe Alili) — ⴻⵔⵅⴻ ⴰⵍⵉⵍⵉ', '♥ Erxe Alili — ⴻⵔⵅⴻ ⴰⵍⵉⵍⵉ'),
      meta: () => t('Lustyx 공식 마스코트 · 언어의 화신', 'Official Mascot · Incarnation of Lustyx'),
      snippet: () =>
        t(
          '"죽고 나서까지 내가 만든 언어 유지보수하게 될 줄은 몰랐는데… 프로필 볼래?"',
          '"Didn\'t expect to keep maintaining my own esolang in the afterlife… want to see my profile?"'
        ),
      href: () => `${langRoot}docs/mascot.html`,
    },
    {
      triggers: ['import this', 'python', '파이썬'],
      badge: 'SECRET',
      title: () => t('🐍 여긴 파이썬이 아니야…', "🐍 This Isn't Python…"),
      meta: () => t('Lustyx 문법 규칙', 'Lustyx Syntax Rules'),
      snippet: () =>
        t(
          'if 말고 probe, return 말고 climax, .append() 말고 .slidein() — 그리고 foreplay 뒤엔 꼭 aftercare를 챙길 것.',
          'probe over if, climax over return, .slidein() over .append() — and never skip aftercare after foreplay.'
        ),
      href: () => `${langRoot}docs/01-basics.html`,
    },
    {
      triggers: ['42', 'konami', 'iddqd', 'xyzzy'],
      badge: 'CHEAT',
      title: () => t('✨ 숨겨진 치트 코드 발견', '✨ Hidden Cheat Code Discovered'),
      meta: () => 'Lustyx · --no-limits',
      snippet: () =>
        t(
          '삶과 우주, 그리고 모든 것의 해답은 42 — 하지만 Lustyx에선 foreplay { moan(40 + 2) } aftercare 로 증명해야 인정해 줘.',
          'The answer to life, the universe, and everything is 42 — in Lustyx, prove it with foreplay { moan(40 + 2) } aftercare.'
        ),
      href: () => `${rootPrefix}playground/index.html${isEn ? '?lang=en' : ''}`,
    },
  ];

  function findSecretSearchItem(normalizedQuery) {
    if (!normalizedQuery) return null;
    for (const entry of SECRET_SEARCH_ITEMS) {
      if (entry.triggers.includes(normalizedQuery)) {
        return entry;
      }
    }
    return null;
  }

  function renderResults(query) {
    if (!searchResults || !searchIndex) return;
    const raw = query.trim();
    const q = raw.toLowerCase();
    const terms = Array.from(new Set(q.split(/\s+/).filter(Boolean)));
    const secretItem = terms.length > 0 ? findSecretSearchItem(q) : null;

    let itemsToShow = [];
    let totalMatches = 0;

    if (terms.length > 0) {
      const scored = [];
      for (const item of searchIndex) {
        const res = scoreSearchItem(item, q, terms);
        if (res && res.score > 0) {
          scored.push({ item, score: res.score, matchedContent: res.matchedContent });
        }
      }
      scored.sort((a, b) => b.score - a.score || a.item._idx - b.item._idx);
      totalMatches = scored.length;
      itemsToShow = scored.slice(0, 25);
    } else {
      itemsToShow = searchIndex
        .filter((item) => item.level <= 2)
        .slice(0, 14)
        .map((item) => ({ item, score: 1, matchedContent: false }));
    }

    selectedIdx = 0;
    if (searchStatus) {
      if (!terms.length) {
        searchStatus.textContent = t(
          '제목과 본문 내용 전체를 검색합니다 · ↑↓ 이동 · Enter 열기',
          'Search headings and full content · ↑↓ to navigate · Enter to open'
        );
      } else if (secretItem && totalMatches === 0) {
        searchStatus.textContent = t('✨ 숨겨진 항목 발견', '✨ Secret entry discovered');
      } else if (totalMatches === 0) {
        searchStatus.textContent = t('검색 결과 0건', '0 results');
      } else if (totalMatches > itemsToShow.length) {
        searchStatus.textContent =
          t(
            `검색 결과 ${totalMatches}건 중 상위 ${itemsToShow.length}건 표시`,
            `Showing top ${itemsToShow.length} of ${totalMatches} results`
          ) + (secretItem ? ' (+ ✨ 1)' : '');
      } else {
        searchStatus.textContent =
          t(
            `검색 결과 ${totalMatches}건`,
            `${totalMatches} ${totalMatches === 1 ? 'result' : 'results'}`
          ) + (secretItem ? ' (+ ✨ 1)' : '');
      }
    }

    if (!secretItem && itemsToShow.length === 0) {
      searchResults.innerHTML = `<div class="search-empty">${t(
        `"${escapeHtml(raw)}"에 해당하는 제목 또는 본문 내용이 없습니다.`,
        `No headings or content matched "${escapeHtml(raw)}".`
      )}</div>`;
      if (searchInput) searchInput.removeAttribute('aria-activedescendant');
      return;
    }

    const secretHtml = secretItem
      ? `
          <a id="search-option-0" class="search-item search-item-secret selected" role="option" aria-selected="true" href="${escapeHtml(secretItem.href())}">
            <div class="search-item-top">
              <span class="search-item-title">${escapeHtml(secretItem.title())}</span>
              <span class="search-match-badge is-secret">${escapeHtml(secretItem.badge)}</span>
            </div>
            <span class="search-item-meta">${escapeHtml(secretItem.meta())}</span>
            <span class="search-item-snippet">${escapeHtml(secretItem.snippet())}</span>
          </a>
        `
      : '';

    const offset = secretItem ? 1 : 0;
    const regularHtml = itemsToShow
      .map(({ item, matchedContent }, idx) => {
        const optionIdx = idx + offset;
        const isFirst = optionIdx === 0;
        const titleHtml = highlightMatches(item.title, terms);
        const metaText = item.sectionPath || item.pageTitle || '';
        const metaHtml = highlightMatches(metaText, terms);
        const snippetRaw = terms.length
          ? buildSnippet(item.content, q, terms)
          : item.content
          ? buildSnippet(item.content, '', [])
          : '';
        const snippetHtml = snippetRaw
          ? `<span class="search-item-snippet">${highlightMatches(snippetRaw, terms)}</span>`
          : '';
        const badgeHtml =
          terms.length && matchedContent
            ? `<span class="search-match-badge">${t('본문 일치', 'Content match')}</span>`
            : '';

        return `
          <a id="search-option-${optionIdx}" class="search-item${isFirst ? ' selected' : ''}" role="option" aria-selected="${isFirst ? 'true' : 'false'}" href="${langRoot}${item.url}">
            <div class="search-item-top">
              <span class="search-item-title">${titleHtml}</span>
              ${badgeHtml}
            </div>
            <span class="search-item-meta">${metaHtml}</span>
            ${snippetHtml}
          </a>
        `;
      })
      .join('');

    searchResults.innerHTML = secretHtml + regularHtml;
    if (searchInput && (secretItem || itemsToShow.length > 0)) {
      searchInput.setAttribute('aria-activedescendant', 'search-option-0');
    }
  }

  async function openSearch() {
    if (!searchBackdrop || !searchInput) return;
    if (!searchBackdrop.classList.contains('open')) {
      lastFocusedBeforeSearch = document.activeElement;
    }
    closeSidebar();
    searchBackdrop.classList.add('open');
    searchBackdrop.setAttribute('aria-hidden', 'false');
    await ensureSearchIndex();
    if (!searchBackdrop.classList.contains('open')) return;
    renderResults(searchInput.value);
    setTimeout(() => {
      if (searchBackdrop.classList.contains('open')) searchInput.focus();
    }, 10);
  }

  function closeSearch(opts) {
    if (!searchBackdrop) return;
    const wasOpen = searchBackdrop.classList.contains('open');
    searchBackdrop.classList.remove('open');
    searchBackdrop.setAttribute('aria-hidden', 'true');
    const shouldRestore = !opts || opts.restoreFocus !== false;
    if (wasOpen && shouldRestore && lastFocusedBeforeSearch && typeof lastFocusedBeforeSearch.focus === 'function') {
      lastFocusedBeforeSearch.focus();
      lastFocusedBeforeSearch = null;
    }
  }

  if (searchTrigger) searchTrigger.addEventListener('click', openSearch);
  if (searchClose) searchClose.addEventListener('click', closeSearch);
  if (searchBackdrop) {
    searchBackdrop.addEventListener('click', (e) => {
      if (e.target === searchBackdrop) closeSearch();
    });
  }
  if (searchResults) {
    searchResults.addEventListener('click', (e) => {
      const link = e.target.closest('.search-item');
      if (!link) return;
      closeSearch();
      closeSidebar();
      // If navigating to an anchor on the same page, ensure smooth scroll even if hash didn't change
      try {
        const target = new URL(link.href, window.location.href);
        if (target.pathname === window.location.pathname && target.hash) {
          const el = document.getElementById(decodeURIComponent(target.hash.slice(1)));
          if (el) {
            setTimeout(() => {
              el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 20);
          }
        }
      } catch (_err) {}
    });
  }
  if (searchInput) {
    searchInput.addEventListener('input', () => renderResults(searchInput.value));
    searchInput.addEventListener('keydown', (e) => {
      const items = Array.from(searchResults.querySelectorAll('.search-item'));
      if (e.key === 'Escape') {
        closeSearch();
        return;
      }
      if (!items.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectedIdx = (selectedIdx + 1) % items.length;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectedIdx = (selectedIdx - 1 + items.length) % items.length;
      } else if (e.key === 'Enter') {
        e.preventDefault();
        items[selectedIdx].click();
        return;
      } else {
        return;
      }
      items.forEach((el, i) => {
        const isSelected = i === selectedIdx;
        el.classList.toggle('selected', isSelected);
        el.setAttribute('aria-selected', String(isSelected));
      });
      if (items[selectedIdx].id) {
        searchInput.setAttribute('aria-activedescendant', items[selectedIdx].id);
      }
      items[selectedIdx].scrollIntoView({ block: 'nearest' });
    });
  }

  if (searchBackdrop) {
    searchBackdrop.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || !searchBackdrop.classList.contains('open')) return;
      const modal = searchBackdrop.querySelector('.search-modal');
      if (!modal) return;
      const focusables = Array.from(
        modal.querySelectorAll('input, button, a[href], [tabindex]:not([tabindex="-1"])')
      ).filter((el) => !el.disabled && el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  const skipLink = document.querySelector('.skip-link');
  if (skipLink) {
    skipLink.addEventListener('click', (e) => {
      const href = skipLink.getAttribute('href') || '';
      if (!href.startsWith('#')) return;
      const target = document.getElementById(href.slice(1));
      if (!target) return;
      e.preventDefault();
      if (document.body.classList.contains('sidebar-open')) {
        closeSidebar({ restoreFocus: false });
      }
      if (typeof target.focus === 'function') {
        target.focus({ preventScroll: true });
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (searchBackdrop && searchBackdrop.classList.contains('open')) {
        closeSearch();
      } else {
        openSearch();
      }
    } else if (
      e.key === '/' &&
      document.activeElement &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) &&
      !document.activeElement.isContentEditable
    ) {
      e.preventDefault();
      openSearch();
    } else if (e.key === 'Escape') {
      if (searchBackdrop && searchBackdrop.classList.contains('open')) {
        closeSearch();
      } else if (document.body.classList.contains('sidebar-open')) {
        closeSidebar({ restoreFocus: true });
      }
    }
  });
})();
