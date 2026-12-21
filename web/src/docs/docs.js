/* Lustyx Docs — Copy, Open in Playground, TOC Sync, Quick Search */
(function () {
  'use strict';

  const rootPrefix = document.documentElement.dataset.root || './';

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
        writer.write(rawBytes);
        writer.close();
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
      const revealed = censorEl.classList.toggle('is-revealed');
      censorEl.setAttribute('aria-expanded', String(revealed));
      return;
    }

    const copyBtn = event.target.closest('[data-action="copy-code"]');
    if (copyBtn) {
      const block = copyBtn.closest('.code-block');
      const codeEl = block && block.querySelector('pre code');
      if (!codeEl) return;
      try {
        await navigator.clipboard.writeText(codeEl.textContent || '');
        const original = copyBtn.textContent;
        copyBtn.textContent = '복사됨 ✓';
        setTimeout(() => {
          copyBtn.textContent = original;
        }, 1400);
      } catch (_err) {
        copyBtn.textContent = '복사 실패';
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
      const targetUrl = `${rootPrefix}playground/index.html#code=${encodeURIComponent(encoded)}&autorun=1`;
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
    const revealed = censorEl.classList.toggle('is-revealed');
    censorEl.setAttribute('aria-expanded', String(revealed));
  });

  // Mobile sidebar drawer
  const menuBtn = document.getElementById('menu-toggle');
  const backdrop = document.getElementById('sidebar-backdrop');
  const sidebarEl = document.querySelector('.docs-sidebar');
  function closeSidebar() {
    document.body.classList.remove('sidebar-open');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
  }
  if (menuBtn) {
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.addEventListener('click', () => {
      const open = document.body.classList.toggle('sidebar-open');
      menuBtn.setAttribute('aria-expanded', String(open));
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

  async function ensureSearchIndex() {
    if (searchIndex) return searchIndex;
    try {
      const resp = await fetch(`${rootPrefix}search-index.json`);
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
      searchIndex = [];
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

  function renderResults(query) {
    if (!searchResults || !searchIndex) return;
    const raw = query.trim();
    const q = raw.toLowerCase();
    const terms = Array.from(new Set(q.split(/\s+/).filter(Boolean)));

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
        searchStatus.textContent = '제목과 본문 내용 전체를 검색합니다 · ↑↓ 이동 · Enter 열기';
      } else if (totalMatches === 0) {
        searchStatus.textContent = '검색 결과 0건';
      } else if (totalMatches > itemsToShow.length) {
        searchStatus.textContent = `검색 결과 ${totalMatches}건 중 상위 ${itemsToShow.length}건 표시`;
      } else {
        searchStatus.textContent = `검색 결과 ${totalMatches}건`;
      }
    }

    if (itemsToShow.length === 0) {
      searchResults.innerHTML = `<div class="search-empty">"${escapeHtml(raw)}"에 해당하는 제목 또는 본문 내용이 없습니다.</div>`;
      return;
    }

    searchResults.innerHTML = itemsToShow
      .map(({ item, matchedContent }, idx) => {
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
            ? '<span class="search-match-badge">본문 일치</span>'
            : '';

        return `
          <a class="search-item${idx === 0 ? ' selected' : ''}" href="${rootPrefix}${item.url}">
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
  }

  async function openSearch() {
    if (!searchBackdrop || !searchInput) return;
    closeSidebar();
    searchBackdrop.classList.add('open');
    await ensureSearchIndex();
    renderResults(searchInput.value);
    setTimeout(() => searchInput.focus(), 10);
  }

  function closeSearch() {
    if (!searchBackdrop) return;
    searchBackdrop.classList.remove('open');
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
      items.forEach((el, i) => el.classList.toggle('selected', i === selectedIdx));
      items[selectedIdx].scrollIntoView({ block: 'nearest' });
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
      !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)
    ) {
      e.preventDefault();
      openSearch();
    } else if (e.key === 'Escape') {
      closeSearch();
      closeSidebar();
    }
  });
})();
