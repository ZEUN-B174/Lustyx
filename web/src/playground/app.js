/* Lustyx Web Playground — Main Controller */
(function () {
  'use strict';

  const SAB_SIZE = 65536;
  const textEncoder = new TextEncoder();

  // DOM References
  const exampleSelect = document.getElementById('example-select');
  const runBtn = document.getElementById('run-btn');
  const stopBtn = document.getElementById('stop-btn');
  const quietToggle = document.getElementById('quiet-toggle');
  const saveBtn = document.getElementById('save-btn');
  const shareBtn = document.getElementById('share-btn');
  const fileTabsBar = document.getElementById('file-tabs-bar');
  const editorHost = document.getElementById('editor-host');
  const runtimeDot = document.getElementById('runtime-dot');
  const runtimeStatus = document.getElementById('runtime-status');
  const sabBadge = document.getElementById('sab-badge');
  const diagSummary = document.getElementById('diag-summary');
  const cursorPos = document.getElementById('cursor-pos');

  const panelTabs = Array.from(document.querySelectorAll('.panel-tab'));
  const panelViews = {
    console: document.getElementById('panel-console'),
    repl: document.getElementById('panel-repl'),
    inspector: document.getElementById('panel-inspector'),
  };
  const consoleOutput = document.getElementById('console-output');
  const consoleCount = document.getElementById('console-count');
  const elapsedLabel = document.getElementById('elapsed-label');
  const clearConsoleBtn = document.getElementById('clear-console-btn');
  const resetReplBtn = document.getElementById('reset-repl-btn');

  const stdinBar = document.getElementById('stdin-bar');
  const stdinPromptLabel = document.getElementById('stdin-prompt-label');
  const stdinForm = document.getElementById('stdin-form');
  const stdinInput = document.getElementById('stdin-input');
  const prestdinBox = document.getElementById('prestdin-box');
  const prestdinTextarea = document.getElementById('prestdin-textarea');

  const replOutput = document.getElementById('repl-output');
  const replMultilineBar = document.getElementById('repl-multiline-bar');
  const replMultilineText = document.getElementById('repl-multiline-text');
  const replCancelBtn = document.getElementById('repl-cancel-btn');
  const replForm = document.getElementById('repl-form');
  const replPrompt = document.getElementById('repl-prompt');
  const replInput = document.getElementById('repl-input');
  const replSubmit = document.getElementById('repl-submit');
  const replHint = document.getElementById('repl-hint');

  const workersSummary = document.getElementById('workers-summary');
  const workersBody = document.getElementById('workers-body');
  const safewordsSummary = document.getElementById('safewords-summary');
  const safewordsBody = document.getElementById('safewords-body');
  const globalsSummary = document.getElementById('globals-summary');
  const globalsBody = document.getElementById('globals-body');
  const toastEl = document.getElementById('toast');
  const mobileViewTabs = Array.from(document.querySelectorAll('.mobile-view-tab'));
  const mobileOutputBadge = document.getElementById('mobile-output-badge');
  const splitter = document.getElementById('pg-splitter');
  const workspaceEl = document.getElementById('pg-workspace');
  const editorPane = document.getElementById('editor-pane');
  const outputPane = document.getElementById('output-pane');
  const langToggleBtn = document.getElementById('lang-toggle');
  const langToggleLabel = document.getElementById('lang-toggle-label');
  const themeToggleBtn = document.getElementById('theme-toggle');
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  const brandLogoImgs = Array.from(document.querySelectorAll('.brand-logo-img'));
  const docHomeLinks = Array.from(document.querySelectorAll('.pg-header-left .brand-link, .pg-header-left .pg-back-link'));

  // Theme (dark default / light)
  const { THEME_STORAGE_KEY, LANG_STORAGE_KEY, UI_STRINGS, EXAMPLE_NOTES_EN, resolveInitialLang } = window.LustyxPgI18n;
  const { encodePayload, decodePayload, buildZipBlob, sanitizeDownloadName, triggerBlobDownload } = window.LustyxPgCodec;
  let currentTheme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';

  function syncThemeButtonLabel() {
    if (!themeToggleBtn) return;
    const isLight = currentTheme === 'light';
    const label = isLight
      ? tr('다크 모드로 전환', 'Switch to dark mode')
      : tr('라이트 모드로 전환', 'Switch to light mode');
    themeToggleBtn.setAttribute('aria-pressed', String(isLight));
    themeToggleBtn.setAttribute('aria-label', label);
    themeToggleBtn.title = label;
  }

  function applyTheme(theme, opts) {
    const isLight = theme === 'light';
    currentTheme = isLight ? 'light' : 'dark';
    if (isLight) {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isLight ? '#f5effa' : '#e86a92');
    }
    const logoSrc = `../assets/${isLight ? 'lustyx-light.svg' : 'lustyx-dark.svg'}`;
    brandLogoImgs.forEach((img) => {
      img.setAttribute('src', logoSrc);
    });
    syncThemeButtonLabel();
    if (editor && typeof editor.setTheme === 'function') {
      editor.setTheme(currentTheme);
    }
    if (opts && opts.persist) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, currentTheme);
      } catch (_err) {}
    }
  }

  // UI i18n (ko / en)
  let currentLang = resolveInitialLang();
  window.LustyxUiLang = currentLang;

  function tr(ko, en) {
    return currentLang === 'en' ? en : ko;
  }

  function renderSabBadge(hasSab) {
    if (hasSab) {
      sabBadge.innerHTML =
        '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg><span>' +
        tr('실시간 swallow() 지원', 'Live swallow() ready') +
        '</span>';
      sabBadge.style.color = 'var(--mint)';
    } else {
      sabBadge.textContent = tr('사전 stdin 모드', 'Preloaded stdin mode');
      sabBadge.style.color = 'var(--amber)';
    }
  }

  function renderDiagnosticsSummary(markers) {
    currentDiagnostics = markers || [];
    const errs = currentDiagnostics.filter((m) => m.severity >= 8).length;
    const warns = currentDiagnostics.length - errs;
    if (currentDiagnostics.length === 0) {
      diagSummary.innerHTML =
        '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg><span>' +
        tr('문제 없음', 'No issues') +
        '</span>';
      diagSummary.style.color = 'var(--mint)';
    } else {
      diagSummary.textContent = tr(
        `오류 ${errs} · 경고 ${warns}`,
        `${errs} ${errs === 1 ? 'error' : 'errors'} · ${warns} ${warns === 1 ? 'warning' : 'warnings'}`
      );
      diagSummary.style.color = errs > 0 ? 'var(--coral)' : 'var(--amber)';
    }
  }

  function applyUiLanguage(lang, opts) {
    const options = opts || {};
    currentLang = lang === 'en' ? 'en' : 'ko';
    window.LustyxUiLang = currentLang;
    document.documentElement.lang = currentLang;

    const dict = UI_STRINGS[currentLang] || UI_STRINGS.ko;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (dict[key] !== undefined) el.textContent = dict[key];
    });
    document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const key = el.getAttribute('data-i18n-html');
      if (dict[key] !== undefined) el.innerHTML = dict[key];
    });
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      const key = el.getAttribute('data-i18n-aria');
      if (dict[key] !== undefined) el.setAttribute('aria-label', dict[key]);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.getAttribute('data-i18n-title');
      if (dict[key] !== undefined) el.title = dict[key];
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (dict[key] !== undefined) el.placeholder = dict[key];
    });

    const docsTarget = currentLang === 'en' ? '../en/index.html' : '../index.html';
    docHomeLinks.forEach((link) => {
      link.setAttribute('href', docsTarget);
    });

    if (langToggleBtn) {
      if (currentLang === 'en') {
        if (langToggleLabel) langToggleLabel.textContent = 'English';
        langToggleBtn.title = 'Switch language (English / 한국어)';
        langToggleBtn.setAttribute('aria-label', 'English — 한국어로 전환');
      } else {
        if (langToggleLabel) langToggleLabel.textContent = '한국어';
        langToggleBtn.title = '언어 전환 (한국어 / English)';
        langToggleBtn.setAttribute('aria-label', '한국어 — Switch to English');
      }
    }
    syncThemeButtonLabel();

    readyStatusText = tr(`Lustyx ${lastLustyxVersion} 준비 완료`, `Lustyx ${lastLustyxVersion} ready`);
    if (engineReady && !isRunning) {
      const pyPrefix = lastPythonVersion ? `Python ${lastPythonVersion} · ` : '';
      setRuntimeUiState('ready', `${pyPrefix}${readyStatusText}`);
    } else if (!engineReady && !isRunning) {
      runtimeStatus.textContent = tr('Pyodide 런타임 준비 중...', 'Preparing Pyodide runtime...');
    }

    renderSabBadge(typeof SharedArrayBuffer !== 'undefined' && window.crossOriginIsolated);
    renderDiagnosticsSummary(currentDiagnostics);
    if (Object.keys(files).length > 0) {
      renderFileTabs();
    }
    if (lastInspector) {
      renderInspector(lastInspector);
    } else {
      workersSummary.textContent = tr('0개', '0');
      globalsSummary.textContent = tr('0개', '0');
    }
    renderReplMultilineUi();

    if (editor && typeof editor.setLang === 'function') {
      editor.setLang(currentLang);
    }
    if (worker && !options.skipWorkerSync) {
      worker.postMessage({ type: 'set_lang', lang: currentLang });
    }
    if (options.persist) {
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, currentLang);
      } catch (_err) {}
    }
  }

  // Application State
  const EXAMPLES = window.LUSTYX_EXAMPLES || {};
  let files = {};
  let currentExampleKey = null;
  let activeFile = 'main.lx';
  let editor = null;
  let suppressEditorChange = false;
  let currentDiagnostics = [];
  let activePanel = 'console';
  let mobileView = 'editor'; // 'editor' | 'output' | 'split' (active <= 768px)

  let worker = null;
  let sab = null;
  let ctrl = null;
  let dataBuf = null;
  let engineReady = false;
  let isRunning = false;
  let activeRunMode = 'console'; // 'console' | 'repl'
  let logCount = 0;
  let pendingAutorun = false;
  let lastLustyxVersion = 'v0.1';
  let lastPythonVersion = '';
  let lastInspector = null;
  let readyStatusText = tr('Lustyx v0.1 준비 완료', 'Lustyx v0.1 ready');

  const replHistory = [];
  let replHistoryIdx = -1;
  let replAllowTabEscape = false;
  let replTabMovesFocus = false;
  let replState = { needsMore: false, bufferedLines: 0, expectedClosers: [], unclosedKind: null };
  let replPendingBlock = [];

  function autoResizeReplInput() {
    if (!replInput) return;
    replInput.style.height = 'auto';
    const nextHeight = Math.min(Math.max(replInput.scrollHeight, 36), 144);
    replInput.style.height = `${nextHeight}px`;
  }

  function formatExpectedClosers(closers, unclosedKind) {
    if (Array.isArray(closers) && closers.length > 0) {
      return closers.join(' ');
    }
    if (unclosedKind === 'comment') return '*/';
    if (unclosedKind === 'moan_expr') return '}';
    if (unclosedKind === 'string' || unclosedKind === 'moan_string') return '"';
    return '}';
  }

  function resetReplMultilineState() {
    replState = { needsMore: false, bufferedLines: 0, expectedClosers: [], unclosedKind: null };
    replPendingBlock = [];
  }

  function renderReplMultilineUi() {
    const dict = UI_STRINGS[currentLang] || UI_STRINGS.ko;
    const isMulti = Boolean(replState.needsMore);
    if (replForm) replForm.classList.toggle('is-multiline', isMulti);
    if (replPrompt) {
      replPrompt.classList.toggle('is-multiline', isMulti);
      replPrompt.textContent = isMulti ? '...' : 'lx>';
    }
    if (replMultilineBar) {
      replMultilineBar.hidden = !isMulti;
    }
    if (replMultilineText && isMulti) {
      const lines = Math.max(1, Number(replState.bufferedLines) || replPendingBlock.length || 1);
      const closersStr = formatExpectedClosers(replState.expectedClosers, replState.unclosedKind);
      replMultilineText.textContent = tr(
        `여러 줄 입력 대기 중 (${lines}줄 · 닫힘 대기: ${closersStr})`,
        `Multi-line input (${lines} ${lines === 1 ? 'line' : 'lines'} buffered · waiting for ${closersStr})`
      );
    }
    if (replInput) {
      replInput.placeholder = isMulti
        ? (dict.repl_placeholder_cont || '')
        : (dict.repl_placeholder || '');
    }
    if (replSubmit) {
      replSubmit.textContent = isMulti
        ? (dict.btn_repl_append || dict.btn_send)
        : dict.btn_send;
    }
    if (replHint) {
      const baseHint = isMulti
        ? (dict.repl_hint_cont || '')
        : (dict.repl_hint_normal || '');
      replHint.textContent = replTabMovesFocus
        ? (dict.repl_hint_tab_focus || baseHint)
        : baseHint;
    }
  }

  function appendReplEcho(rawText, isContinuation) {
    const lines = String(rawText).replace(/\r\n/g, '\n').split('\n');
    lines.forEach((ln, idx) => {
      const cont = isContinuation || idx > 0;
      const echo = document.createElement('div');
      echo.className = cont ? 'log-line log-repl-in log-repl-cont' : 'log-line log-repl-in';
      echo.textContent = `${cont ? '...' : 'lx>'} ${ln}`;
      replOutput.appendChild(echo);
    });
    replOutput.scrollTop = replOutput.scrollHeight;
  }

  function cancelReplMultiline() {
    if (!engineReady || isRunning || !worker || !replState.needsMore) return;
    isRunning = true;
    activeRunMode = 'repl';
    setRuntimeUiState('running', tr('여러 줄 입력 취소 중...', 'Cancelling multi-line input...'));
    worker.postMessage({ type: 'repl_cancel', debug: !quietToggle.checked, lang: currentLang });
  }

  // Helpers
  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }


  // Mobile View Switching (<= 768px)
  function isMobileLayout() {
    return window.innerWidth <= 768;
  }

  function syncMobileOutputBadge(hasAlert) {
    if (!mobileOutputBadge) return;
    mobileOutputBadge.textContent = String(logCount);
    if (hasAlert === true) {
      mobileOutputBadge.classList.add('danger');
    } else if (hasAlert === false) {
      mobileOutputBadge.classList.remove('danger');
    }
  }

  function setMobileView(view) {
    mobileView = view;
    if (workspaceEl) {
      workspaceEl.dataset.mobileView = view;
    }
    mobileViewTabs.forEach((btn) => {
      const active = btn.dataset.mobileView === view;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    if (view !== 'split') {
      editorPane.style.flex = '';
      outputPane.style.flex = '';
    }
    if (editor && (view === 'editor' || view === 'split')) {
      requestAnimationFrame(() => editor.layout());
    }
  }

  mobileViewTabs.forEach((btn) => {
    btn.addEventListener('click', () => setMobileView(btn.dataset.mobileView));
  });

  // Panel Switching
  function setActivePanel(name) {
    activePanel = name;
    panelTabs.forEach((btn) => {
      const active = btn.dataset.panel === name;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    Object.entries(panelViews).forEach(([k, el]) => {
      el.classList.toggle('active', k === name);
    });
    clearConsoleBtn.style.display = name === 'console' ? '' : 'none';
    resetReplBtn.style.display = name === 'repl' ? '' : 'none';
    if (name === 'repl') {
      setTimeout(() => replInput.focus(), 20);
    }
  }

  panelTabs.forEach((btn) => {
    btn.addEventListener('click', () => setActivePanel(btn.dataset.panel));
  });

  // Keyboard navigation for tablists (ArrowLeft/ArrowRight/Home/End)
  document.querySelectorAll('[role="tablist"]').forEach((tablist) => {
    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
    if (!tabs.length) return;
    tablist.addEventListener('keydown', (e) => {
      const idx = tabs.indexOf(document.activeElement);
      if (idx === -1) return;
      let nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      else return;
      e.preventDefault();
      tabs[nextIdx].focus();
      tabs[nextIdx].click();
    });
  });

  // Multi-file Workspace Management
  function hasPathCollision(existingPaths, candidatePath) {
    return existingPaths.some(
      (existing) =>
        existing === candidatePath ||
        candidatePath.startsWith(`${existing}/`) ||
        existing.startsWith(`${candidatePath}/`)
    );
  }

  function setWorkspace(newFiles, entryName) {
    const nextFiles = Object.create(null);
    if (newFiles && typeof newFiles === 'object') {
      for (const k of Object.keys(newFiles)) {
        nextFiles[k] = newFiles[k];
      }
    }
    files = nextFiles;
    const names = Object.keys(files);
    activeFile =
      entryName && Object.prototype.hasOwnProperty.call(files, entryName)
        ? entryName
        : names[0] || 'main.lx';
    renderFileTabs();
    if (editor) {
      suppressEditorChange = true;
      editor.setValue(files[activeFile] || '');
      suppressEditorChange = false;
    }
  }

  function renderFileTabs() {
    const names = Object.keys(files);
    fileTabsBar.innerHTML = '';
    names.forEach((name) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'file-tab' + (name === activeFile ? ' active' : '');
      tab.innerHTML = `<span>${escapeHtml(name)}</span>`;
      tab.addEventListener('click', () => {
        if (name === activeFile) return;
        if (editor) files[activeFile] = editor.getValue();
        activeFile = name;
        renderFileTabs();
        if (editor) {
          suppressEditorChange = true;
          editor.setValue(files[activeFile] || '');
          suppressEditorChange = false;
          editor.focus();
        }
      });

      if (names.length > 1) {
        const close = document.createElement('span');
        close.className = 'file-tab-close';
        close.textContent = '×';
        close.title = tr(`${name} 삭제`, `Delete ${name}`);
        close.addEventListener('click', (e) => {
          e.stopPropagation();
          delete files[name];
          if (activeFile === name) {
            activeFile = Object.keys(files)[0];
            if (editor) {
              suppressEditorChange = true;
              editor.setValue(files[activeFile] || '');
              suppressEditorChange = false;
            }
          }
          renderFileTabs();
        });
        tab.appendChild(close);
      }

      fileTabsBar.appendChild(tab);
    });

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'file-tab-add';
    addBtn.textContent = tr('+ 새 파일', '+ New File');
    addBtn.title = tr('invite로 불러올 새 .lx 모듈 파일 추가', 'Add a new .lx module file to import with invite');
    addBtn.addEventListener('click', () => {
      let raw = window.prompt(tr('새 파일 이름을 입력하세요 (예: helper.lx):', 'Enter a new filename (e.g. helper.lx):'), 'helper.lx');
      if (!raw) return;
      raw = raw.trim().replace(/^\/+/, '');
      if (
        !raw ||
        raw.endsWith('/') ||
        raw.includes('\\') ||
        raw.split('/').some((seg) => !seg || seg === '.' || seg === '..')
      ) {
        showToast(tr('올바른 파일 이름을 입력하세요.', 'Please enter a valid filename.'));
        return;
      }
      if (!raw.endsWith('.lx')) raw += '.lx';
      if (Object.prototype.hasOwnProperty.call(files, raw)) {
        showToast(tr(`'${raw}' 파일이 이미 존재합니다.`, `File '${raw}' already exists.`));
        return;
      }
      if (hasPathCollision(Object.keys(files), raw)) {
        showToast(tr(`'${raw}' 경로가 기존 파일 또는 디렉터리와 충돌합니다.`, `Path '${raw}' collides with an existing file or directory.`));
        return;
      }
      if (editor) files[activeFile] = editor.getValue();
      files[raw] = tr(
        `// ${raw} — invite "./${raw}" 로 불러올 수 있습니다.\nchastity GREETING = "Hello"\n\npose greet(name) {\n    climax m"{GREETING}, {name}!"\n}\n`,
        `// ${raw} — import via invite "./${raw}"\nchastity GREETING = "Hello"\n\npose greet(name) {\n    climax m"{GREETING}, {name}!"\n}\n`
      );
      activeFile = raw;
      renderFileTabs();
      if (editor) {
        suppressEditorChange = true;
        editor.setValue(files[activeFile]);
        suppressEditorChange = false;
        editor.focus();
      }
    });
    fileTabsBar.appendChild(addBtn);

    if (names.length > 1) {
      const saveAllBtn = document.createElement('button');
      saveAllBtn.type = 'button';
      saveAllBtn.className = 'file-tab-add file-tab-save-all';
      saveAllBtn.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>' + tr('전체 (.zip)', 'All (.zip)') + '</span>';
      saveAllBtn.title = tr('워크스페이스의 모든 .lx 파일을 ZIP으로 저장', 'Download all workspace .lx files as a ZIP archive');
      saveAllBtn.addEventListener('click', saveWorkspaceZip);
      fileTabsBar.appendChild(saveAllBtn);
    }
  }

  function getPresetFiles(preset, lang) {
    if (!preset) return {};
    return lang === 'en' && preset.files_en ? preset.files_en : preset.files;
  }

  function isWorkspaceMatchingPreset(key, lang) {
    const preset = Object.prototype.hasOwnProperty.call(EXAMPLES, key) ? EXAMPLES[key] : null;
    if (!preset) return false;
    const expected = getPresetFiles(preset, lang);
    const currentSnapshot = { ...files };
    if (editor && activeFile) {
      currentSnapshot[activeFile] = editor.getValue();
    }
    const expKeys = Object.keys(expected).sort();
    const curKeys = Object.keys(currentSnapshot).sort();
    if (expKeys.length !== curKeys.length) return false;
    return expKeys.every((k, i) => k === curKeys[i] && currentSnapshot[k] === expected[k]);
  }

  function loadExample(key, opts) {
    const options = opts || {};
    const hasKey = Object.prototype.hasOwnProperty.call(EXAMPLES, key);
    const preset = hasKey ? EXAMPLES[key] : EXAMPLES.hello_world;
    if (!preset) return;
    currentExampleKey = hasKey ? key : 'hello_world';
    if (exampleSelect.querySelector(`option[value="${currentExampleKey}"]`)) {
      exampleSelect.value = currentExampleKey;
    }
    setWorkspace(getPresetFiles(preset, currentLang), preset.entry);
    if (!options.silent) {
      const noteText =
        currentLang === 'en'
          ? (preset.note_en || EXAMPLE_NOTES_EN[currentExampleKey] || preset.note)
          : preset.note;
      if (noteText) showToast(noteText);
    }
  }

  exampleSelect.addEventListener('change', () => {
    loadExample(exampleSelect.value);
  });

  // Console & REPL Output Rendering
  function clearConsole() {
    consoleOutput.innerHTML = '';
    logCount = 0;
    consoleCount.textContent = '0';
    syncMobileOutputBadge(false);
    elapsedLabel.textContent = '';
  }

  function openFileAndHighlightLine(fileName, line) {
    if (!editor || !line) return;
    if (
      fileName &&
      Object.prototype.hasOwnProperty.call(files, fileName) &&
      fileName !== activeFile
    ) {
      files[activeFile] = editor.getValue();
      activeFile = fileName;
      renderFileTabs();
      suppressEditorChange = true;
      editor.setValue(files[activeFile] || '');
      suppressEditorChange = false;
    }
    editor.highlightErrorLine(line);
  }

  function appendLogEvent(targetContainer, evt, countOutput) {
    if (countOutput && logCount === 0) {
      consoleOutput.innerHTML = '';
    }
    const row = document.createElement('div');
    const kind = evt.kind || 'moan';
    row.className = `log-line log-${kind}`;

    const addTag = (label) => {
      const tag = document.createElement('span');
      tag.className = 'log-tag';
      tag.textContent = label;
      row.appendChild(tag);
    };

    const body = document.createElement('span');
    body.style.flex = '1';

    if (kind === 'whisper') {
      addTag('whisper');
      body.textContent = evt.text || '';
    } else if (kind === 'whimper') {
      addTag('whimper');
      body.textContent = evt.text || '';
    } else if (kind === 'warning') {
      addTag(evt.name || 'WARNING');
      body.textContent = evt.text || '';
    } else if (kind === 'error') {
      addTag(evt.errorType || 'ERROR');
      body.textContent = evt.text || evt.message || '';
      row.appendChild(body);
      const canJump =
        evt.line &&
        editor &&
        (countOutput || (evt.file && Object.prototype.hasOwnProperty.call(files, evt.file)));
      if (canJump) {
        const jump = document.createElement('button');
        jump.type = 'button';
        jump.className = 'jump-line-btn';
        jump.textContent =
          evt.file && evt.file !== activeFile
            ? tr(`${evt.file}:L${evt.line} 이동 →`, `Go to ${evt.file}:L${evt.line} →`)
            : tr(`L${evt.line} 이동 →`, `Go to L${evt.line} →`);
        jump.addEventListener('click', () => {
          if (isMobileLayout() && mobileView === 'output') {
            setMobileView('editor');
          }
          requestAnimationFrame(() => openFileAndHighlightLine(evt.file, evt.line));
        });
        row.appendChild(jump);
      }
      targetContainer.appendChild(row);
      targetContainer.scrollTop = targetContainer.scrollHeight;
      if (countOutput) {
        logCount++;
        consoleCount.textContent = String(logCount);
        syncMobileOutputBadge(true);
      }
      return;
    } else if (kind === 'stdin_echo') {
      addTag('swallow');
      body.textContent = `${evt.prompt || ''}${evt.text || ''}`;
    } else {
      body.textContent = evt.text ?? '';
    }

    row.appendChild(body);
    targetContainer.appendChild(row);
    targetContainer.scrollTop = targetContainer.scrollHeight;
    if (countOutput) {
      logCount++;
      consoleCount.textContent = String(logCount);
      syncMobileOutputBadge(kind === 'warning' ? true : undefined);
    }
  }

  clearConsoleBtn.addEventListener('click', clearConsole);

  // Runtime Inspector Rendering
  function renderInspector(inspector) {
    if (!inspector) return;
    lastInspector = inspector;
    const workers = inspector.workers || [];
    const safewords = inspector.safewords || null;
    const globals = inspector.globals || [];

    // Workers (Partner / Orgy)
    workersSummary.textContent = tr(`${workers.length}개`, String(workers.length));
    if (workers.length === 0) {
      workersBody.innerHTML = '<div class="inspector-empty">' + tr('실행된 partner/orgy 워커가 없습니다.', 'No partner/orgy workers have been executed.') + '</div>';
    } else {
      workersBody.innerHTML =
        '<div class="worker-list">' +
        workers
          .map((w) => {
            const badgeClass =
              w.status === 'satisfied' || w.status === 'finished'
                ? 'satisfied'
                : w.status === 'ruined'
                  ? 'ruined'
                  : 'active';
            const detailText =
              w.kind === 'orgy' && typeof w.pendingTasks === 'number'
                ? tr(
                    `작업 대기 ${w.pendingTasks}건`,
                    `${w.pendingTasks} pending ${w.pendingTasks === 1 ? 'task' : 'tasks'}`
                  )
                : w.detail;
            return `
          <div class="worker-row">
            <span>#${escapeHtml(w.id)} <strong>${escapeHtml(w.name)}</strong>${
              detailText ? ` <span style="color:var(--text-muted)">→ ${escapeHtml(detailText)}</span>` : ''
            }</span>
            <span class="worker-badge ${badgeClass}">${escapeHtml(w.status)}</span>
          </div>
        `;
          })
          .join('') +
        '</div>';
    }

    // Safewords / Runtime Limits
    if (!safewords) {
      safewordsSummary.textContent = 'v0.1';
      safewordsBody.innerHTML = '<div class="inspector-empty">' + tr('아직 실행 기록이 없습니다.', 'No execution history yet.') + '</div>';
    } else {
      safewordsSummary.textContent = `v${safewords.version || '0.1.2'} · ${safewords.platform || 'web'}`;
      const rows = [
        ['max_thrust', safewords.max_thrust === 0 ? tr('무제한 (0)', 'Unlimited (0)') : String(safewords.max_thrust)],
        ['max_depth', String(safewords.max_depth)],
        ['max_range', safewords.max_range === 0 ? tr('무제한 (0)', 'Unlimited (0)') : String(safewords.max_range)],
      ];
      safewordsBody.innerHTML = `
        <table class="globals-table">
          <thead><tr><th>${tr('항목', 'Setting')}</th><th>${tr('현재 상한', 'Current Limit')}</th></tr></thead>
          <tbody>
            ${rows
              .map(
                ([k, v]) =>
                  `<tr><td><strong>${escapeHtml(k)}</strong></td><td style="color:var(--mint)">${escapeHtml(v)}</td></tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    // Globals
    globalsSummary.textContent = tr(`${globals.length}개`, String(globals.length));
    if (globals.length === 0) {
      globalsBody.innerHTML = '<div class="inspector-empty">' + tr('최상위 변수가 없습니다.', 'No top-level symbols declared.') + '</div>';
    } else {
      globalsBody.innerHTML = `
        <table class="globals-table">
          <thead><tr><th>${tr('구분', 'Kind')}</th><th>${tr('이름', 'Name')}</th><th>${tr('타입', 'Type')}</th><th>${tr('값', 'Value')}</th></tr></thead>
          <tbody>
            ${globals
              .map(
                (g) => `
              <tr>
                <td style="color:${g.kind === 'chastity' ? 'var(--purple-num)' : 'var(--accent-rose)'}">${escapeHtml(g.kind)}</td>
                <td><strong>${escapeHtml(g.name)}</strong></td>
                <td style="color:var(--mint)">${escapeHtml(g.type)}</td>
                <td>${escapeHtml(g.value)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }
  }

  // Pyodide Web Worker Lifecycle
  function setRuntimeUiState(state, text) {
    runtimeDot.className = 'status-dot' + (state ? ' ' + state : '');
    runtimeStatus.textContent = text;
    runBtn.disabled = !engineReady || isRunning;
    stopBtn.disabled = !isRunning;
    replSubmit.disabled = !engineReady || isRunning;
    if (replCancelBtn) replCancelBtn.disabled = !engineReady || isRunning;
  }

  function hideStdinBar() {
    stdinBar.classList.remove('active');
    stdinInput.value = '';
  }

  function spawnWorker() {
    if (worker) {
      worker.terminate();
      worker = null;
    }
    engineReady = false;
    isRunning = false;
    hideStdinBar();
    resetReplMultilineState();
    renderReplMultilineUi();
    setRuntimeUiState('', tr('Pyodide 런타임 초기화 중...', 'Initializing Pyodide runtime...'));

    const hasSab = typeof SharedArrayBuffer !== 'undefined' && window.crossOriginIsolated;
    if (hasSab) {
      sab = new SharedArrayBuffer(SAB_SIZE);
      ctrl = new Int32Array(sab, 0, 4);
      dataBuf = new Uint8Array(sab, 16);
      renderSabBadge(true);
    } else {
      sab = null;
      ctrl = null;
      dataBuf = null;
      renderSabBadge(false);
      if (!isMobileLayout()) {
        prestdinBox.open = true;
      }
    }

    worker = new Worker('./worker.js');
    worker.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === 'status') {
        setRuntimeUiState('', msg.message);
      } else if (msg.type === 'ready') {
        engineReady = true;
        lastLustyxVersion = msg.lustyxVersion ? `v${msg.lustyxVersion}` : 'v0.1';
        lastPythonVersion = msg.pythonVersion || '';
        readyStatusText = tr(`Lustyx ${lastLustyxVersion} 준비 완료`, `Lustyx ${lastLustyxVersion} ready`);
        setRuntimeUiState('ready', `Python ${lastPythonVersion} · ${readyStatusText}`);
        if (pendingAutorun) {
          pendingAutorun = false;
          runCurrentWorkspace();
        }
      } else if (msg.type === 'event') {
        const target = activeRunMode === 'repl' ? replOutput : consoleOutput;
        appendLogEvent(target, msg.event, activeRunMode === 'console');
      } else if (msg.type === 'stdin_request') {
        if (isMobileLayout() && mobileView === 'editor') {
          setMobileView('output');
        }
        setActivePanel('console');
        stdinPromptLabel.textContent = msg.prompt || tr('swallow() 입력 대기 중:', 'Waiting for swallow() input:');
        stdinBar.classList.add('active');
        stdinInput.value = '';
        setTimeout(() => stdinInput.focus(), 10);
      } else if (msg.type === 'run_done') {
        isRunning = false;
        hideStdinBar();
        const res = msg.result || {};
        elapsedLabel.textContent = typeof res.elapsedMs === 'number' ? `${res.elapsedMs} ms` : '';
        if (res.inspector) renderInspector(res.inspector);
        if (res.ok) {
          const exitCode = typeof res.exitCode === 'number' ? res.exitCode : 0;
          if (exitCode !== 0) {
            setRuntimeUiState('error', tr(`종료 코드 ${exitCode} (${res.elapsedMs} ms)`, `Exit code ${exitCode} (${res.elapsedMs} ms)`));
            appendLogEvent(
              consoleOutput,
              {
                kind: 'warning',
                name: 'ExitCode',
                text: tr(`프로그램이 종료 코드 ${exitCode}(으)로 종료되었습니다.`, `Program exited with code ${exitCode}.`),
              },
              true
            );
          } else {
            setRuntimeUiState('ready', tr(`실행 완료 (${res.elapsedMs} ms)`, `Finished (${res.elapsedMs} ms)`));
            if (logCount === 0) {
              appendLogEvent(consoleOutput, { kind: 'system', text: tr('출력 없이 정상 종료되었습니다.', 'Finished cleanly with no output.') }, true);
            }
          }
        } else {
          setRuntimeUiState('error', tr(`${res.errorType || 'LustError'} 발생`, `${res.errorType || 'LustError'} raised`));
          if (res.line && editor) {
            openFileAndHighlightLine(res.file, res.line);
          }
        }
      } else if (msg.type === 'repl_done') {
        isRunning = false;
        hideStdinBar();
        const res = msg.result || {};
        if (res.inspector) renderInspector(res.inspector);
        if (msg.reset) {
          replOutput.innerHTML =
            '<div class="log-line log-system">' + tr('REPL 세션이 초기화되었습니다.', 'REPL session has been reset.') + '</div>';
          resetReplMultilineState();
          renderReplMultilineUi();
        } else if (msg.cancelled) {
          resetReplMultilineState();
          renderReplMultilineUi();
          const row = document.createElement('div');
          row.className = 'log-line log-system';
          row.textContent = tr(
            '여러 줄 입력을 취소했습니다. (세션 변수 유지)',
            'Multi-line input cancelled (session preserved).'
          );
          replOutput.appendChild(row);
          replOutput.scrollTop = replOutput.scrollHeight;
        } else {
          if (res.needsMore) {
            replState = {
              needsMore: true,
              bufferedLines: Number(res.bufferedLines) || replPendingBlock.length || 1,
              expectedClosers: Array.isArray(res.expectedClosers) ? res.expectedClosers : [],
              unclosedKind: res.unclosedKind || null,
            };
          } else {
            const combined = replPendingBlock.join('\n');
            if (combined.trim()) {
              replHistory.push(combined);
              replHistoryIdx = replHistory.length;
            }
            resetReplMultilineState();
          }
          renderReplMultilineUi();
          if (res.ok && res.help) {
            const row = document.createElement('div');
            row.className = 'log-line log-repl-help';
            row.textContent = res.help;
            replOutput.appendChild(row);
            replOutput.scrollTop = replOutput.scrollHeight;
          }
          if (res.ok && res.reset) {
            const row = document.createElement('div');
            row.className = 'log-line log-system';
            row.textContent = tr('REPL 세션이 초기화되었습니다.', 'REPL session has been reset.');
            replOutput.appendChild(row);
            replOutput.scrollTop = replOutput.scrollHeight;
          }
          if (res.ok && res.value !== undefined) {
            const row = document.createElement('div');
            row.className = 'log-line log-repl-val';
            row.textContent = `=> ${res.value} (${res.valueType})`;
            replOutput.appendChild(row);
            replOutput.scrollTop = replOutput.scrollHeight;
          }
          if (res.ok && res.exited) {
            if (res.message) {
              const row = document.createElement('div');
              row.className = 'log-line log-system';
              row.textContent = res.message;
              replOutput.appendChild(row);
              replOutput.scrollTop = replOutput.scrollHeight;
            } else if (typeof res.exitCode === 'number') {
              if (res.exitCode !== 0) {
                appendLogEvent(
                  replOutput,
                  {
                    kind: 'warning',
                    name: 'ExitCode',
                    text: tr(
                      `종료 코드 ${res.exitCode}(으)로 종료되어 REPL 세션이 초기화되었습니다.`,
                      `Exited with code ${res.exitCode}; REPL session has been reset.`
                    ),
                  },
                  false
                );
              } else {
                const row = document.createElement('div');
                row.className = 'log-line log-system';
                row.textContent = tr(
                  '종료 코드 0으로 종료되어 REPL 세션이 초기화되었습니다.',
                  'Exited with code 0; REPL session has been reset.'
                );
                replOutput.appendChild(row);
                replOutput.scrollTop = replOutput.scrollHeight;
              }
            }
          }
        }
        setRuntimeUiState('ready', readyStatusText);
        replInput.focus();
      } else if (msg.type === 'fatal') {
        isRunning = false;
        hideStdinBar();
        setRuntimeUiState('error', tr('런타임 오류', 'Runtime error'));
        appendLogEvent(
          activeRunMode === 'repl' ? replOutput : consoleOutput,
          { kind: 'error', errorType: 'RuntimeError', text: msg.message },
          activeRunMode === 'console'
        );
      }
    };

    worker.onerror = (err) => {
      isRunning = false;
      setRuntimeUiState('error', tr('워커 로드 실패', 'Failed to load worker'));
      appendLogEvent(
        consoleOutput,
        { kind: 'error', errorType: 'WorkerError', text: err.message || tr('Web Worker 오류', 'Web Worker error') },
        true
      );
    };

    worker.postMessage({ type: 'init', sab, lang: currentLang });
  }

  // Interactive stdin submission
  stdinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!ctrl || !dataBuf) return;
    const text = stdinInput.value;
    const promptText = stdinPromptLabel.textContent;
    hideStdinBar();

    appendLogEvent(
      activeRunMode === 'repl' ? replOutput : consoleOutput,
      { kind: 'stdin_echo', prompt: promptText + ' ', text },
      activeRunMode === 'console'
    );

    const bytes = textEncoder.encode(text);
    const len = Math.min(bytes.length, dataBuf.length);
    dataBuf.set(bytes.subarray(0, len), 0);
    Atomics.store(ctrl, 1, len);
    Atomics.store(ctrl, 0, 1);
    Atomics.notify(ctrl, 0, 1);
    if (activeRunMode === 'repl') {
      setActivePanel('repl');
    }
  });

  // Execute Active Workspace
  function runCurrentWorkspace() {
    if (!engineReady || isRunning || !worker) return;
    if (editor) {
      files[activeFile] = editor.getValue();
      editor.clearErrorHighlight();
    }
    setActivePanel('console');
    if (isMobileLayout() && mobileView === 'editor') {
      setMobileView('output');
    }
    clearConsole();
    isRunning = true;
    activeRunMode = 'console';
    setRuntimeUiState('running', tr(`${activeFile} 실행 중...`, `Running ${activeFile}...`));

    const stdinLines = prestdinTextarea.value
      ? prestdinTextarea.value.replace(/\r\n/g, '\n').split('\n')
      : [];

    worker.postMessage({
      type: 'run',
      files,
      entryFile: activeFile,
      debug: !quietToggle.checked,
      stdinLines,
      lang: currentLang,
    });
  }

  runBtn.addEventListener('click', runCurrentWorkspace);

  // Force Stop Execution
  stopBtn.addEventListener('click', () => {
    if (!isRunning) return;
    const isRepl = activeRunMode === 'repl';
    appendLogEvent(
      isRepl ? replOutput : consoleOutput,
      { kind: 'warning', name: 'SafewordStop', text: tr('사용자 요청으로 실행을 강제 중단하고 런타임을 재시작합니다.', 'Execution stopped by user; restarting runtime.') },
      !isRepl
    );
    if (isRepl) {
      resetReplMultilineState();
      renderReplMultilineUi();
    } else if (replState.needsMore || replPendingBlock.length > 0) {
      appendLogEvent(
        replOutput,
        {
          kind: 'warning',
          name: 'SafewordStop',
          text: tr('런타임 재시작으로 대기 중인 REPL 입력이 초기화되었습니다.', 'Pending REPL input was cleared due to runtime restart.'),
        },
        false
      );
    }
    spawnWorker();
  });

  // Interactive REPL
  replForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!engineReady || isRunning || !worker) return;
    const line = replInput.value;
    const wasContinuation = Boolean(replState.needsMore);
    replInput.value = '';
    autoResizeReplInput();

    appendReplEcho(line, wasContinuation);
    replPendingBlock.push(line);

    if (editor) files[activeFile] = editor.getValue();
    isRunning = true;
    activeRunMode = 'repl';
    setRuntimeUiState('running', tr('REPL 평가 중...', 'Evaluating in REPL...'));
    const stdinLines = prestdinTextarea.value
      ? prestdinTextarea.value.replace(/\r\n/g, '\n').split('\n')
      : [];

    worker.postMessage({
      type: 'repl_eval',
      line,
      debug: !quietToggle.checked,
      files,
      stdinLines,
      lang: currentLang,
    });
  });

  if (replCancelBtn) {
    replCancelBtn.addEventListener('click', cancelReplMultiline);
  }

  replInput.addEventListener('input', autoResizeReplInput);

  replInput.addEventListener('blur', () => {
    replAllowTabEscape = false;
  });

  replInput.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      replTabMovesFocus = !replTabMovesFocus;
      replAllowTabEscape = false;
      renderReplMultilineUi();
      showToast(
        replTabMovesFocus
          ? tr('REPL: Tab 키가 이제 포커스 이동으로 동작합니다. (Ctrl+M으로 해제)', 'REPL: Tab now moves focus. (Press Ctrl+M to toggle back)')
          : tr('REPL: Tab 키가 이제 들여쓰기로 동작합니다. (Ctrl+M으로 포커스 이동)', 'REPL: Tab now indents. (Press Ctrl+M to move focus)')
      );
      return;
    }
    if (e.key === 'Escape') {
      if (replState.needsMore) {
        e.preventDefault();
        replAllowTabEscape = false;
        cancelReplMultiline();
      } else {
        replAllowTabEscape = true;
      }
      return;
    }
    if (e.key === 'Tab') {
      if (replTabMovesFocus || replAllowTabEscape) {
        replAllowTabEscape = false;
        return;
      }
      e.preventDefault();
      const val = replInput.value;
      const start = replInput.selectionStart ?? 0;
      const end = replInput.selectionEnd ?? 0;
      if (e.shiftKey) {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const block = val.slice(lineStart, end);
        const lines = block.split('\n');
        let removedBeforeStart = 0;
        let totalRemoved = 0;
        const nextLines = lines.map((ln, idx) => {
          const m = ln.match(/^(?: {1,4}|\t)/);
          if (!m) return ln;
          const r = m[0].length;
          totalRemoved += r;
          if (idx === 0) {
            removedBeforeStart = Math.min(r, Math.max(0, start - lineStart));
          }
          return ln.slice(r);
        });
        replInput.value = val.slice(0, lineStart) + nextLines.join('\n') + val.slice(end);
        replInput.selectionStart = Math.max(lineStart, start - removedBeforeStart);
        replInput.selectionEnd = Math.max(replInput.selectionStart, end - totalRemoved);
      } else {
        replInput.value = val.slice(0, start) + '    ' + val.slice(end);
        replInput.selectionStart = replInput.selectionEnd = start + 4;
      }
      autoResizeReplInput();
      return;
    }
    replAllowTabEscape = false;

    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      if (typeof replForm.requestSubmit === 'function') {
        replForm.requestSubmit();
      } else {
        replForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      const selStart = replInput.selectionStart ?? 0;
      const selEnd = replInput.selectionEnd ?? 0;
      const onFirstLine = selStart === selEnd && !replInput.value.slice(0, selStart).includes('\n');
      if (onFirstLine && replHistoryIdx > 0) {
        e.preventDefault();
        replHistoryIdx--;
        replInput.value = replHistory[replHistoryIdx];
        autoResizeReplInput();
      }
    } else if (e.key === 'ArrowDown') {
      const selStart = replInput.selectionStart ?? 0;
      const selEnd = replInput.selectionEnd ?? 0;
      const onLastLine = selStart === selEnd && !replInput.value.slice(selEnd).includes('\n');
      if (!onLastLine) return;
      if (replHistoryIdx < replHistory.length - 1) {
        e.preventDefault();
        replHistoryIdx++;
        replInput.value = replHistory[replHistoryIdx];
        autoResizeReplInput();
      } else if (replHistoryIdx === replHistory.length - 1) {
        e.preventDefault();
        replHistoryIdx = replHistory.length;
        replInput.value = '';
        autoResizeReplInput();
      }
    }
  });

  resetReplBtn.addEventListener('click', () => {
    if (!engineReady || isRunning || !worker) return;
    isRunning = true;
    activeRunMode = 'repl';
    setRuntimeUiState('running', tr('REPL 초기화 중...', 'Resetting REPL...'));
    worker.postMessage({ type: 'repl_reset', debug: !quietToggle.checked, lang: currentLang });
  });


  function saveCurrentFile() {
    if (editor) files[activeFile] = editor.getValue();
    const content = files[activeFile] ?? '';
    const downloadName = sanitizeDownloadName(activeFile);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, downloadName);
    showToast(tr(`'${downloadName}' 파일을 컴퓨터에 저장했습니다.`, `Saved '${downloadName}' to your computer.`));
  }

  function saveWorkspaceZip() {
    if (editor) files[activeFile] = editor.getValue();
    const names = Object.keys(files);
    if (names.length <= 1) {
      saveCurrentFile();
      return;
    }
    const zipBlob = buildZipBlob(files);
    const stem = sanitizeDownloadName(activeFile).replace(/\.lx$/i, '') || 'lustyx';
    const zipName = `${stem}-workspace.zip`;
    triggerBlobDownload(zipBlob, zipName);
    showToast(tr(`${names.length}개 파일을 '${zipName}'으로 저장했습니다.`, `Saved ${names.length} files to '${zipName}'.`));
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', saveCurrentFile);
  }

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveCurrentFile();
    }
  });

  // Share Code via URL Hash
  shareBtn.addEventListener('click', async () => {
    if (editor) files[activeFile] = editor.getValue();
    const fileKeys = Object.keys(files);
    let hash;
    if (fileKeys.length === 1 && fileKeys[0] === 'main.lx') {
      const enc = await encodePayload(files['main.lx']);
      hash = `#code=${encodeURIComponent(enc)}`;
    } else {
      const enc = await encodePayload(JSON.stringify({ entry: activeFile, files }));
      hash = `#ws=${encodeURIComponent(enc)}`;
    }
    if (currentLang === 'en') {
      hash += '&lang=en';
    }
    const shareUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, '', hash);
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(tr('공유 URL이 클립보드에 복사되었습니다!', 'Share URL copied to clipboard!'));
    } catch (_err) {
      showToast(tr('주소창의 URL을 복사해 공유하세요.', 'Copy the URL from the address bar to share.'));
    }
  });

  // Diagnostics Jump Button
  diagSummary.addEventListener('click', () => {
    if (!currentDiagnostics.length || !editor) return;
    if (isMobileLayout() && mobileView === 'output') {
      setMobileView('editor');
    }
    requestAnimationFrame(() => editor.highlightErrorLine(currentDiagnostics[0].startLineNumber));
  });

  // Resizable Split Pane (Mouse + Touch via Pointer Events)
  let dragging = false;
  let lastCompactViewport = window.innerWidth <= 900;

  splitter.addEventListener('pointerdown', (e) => {
    dragging = true;
    splitter.classList.add('dragging');
    if (splitter.setPointerCapture) {
      try {
        splitter.setPointerCapture(e.pointerId);
      } catch (_err) {}
    }
    e.preventDefault();
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const rect = workspaceEl.getBoundingClientRect();
    const isVertical = window.innerWidth <= 900;
    if (isVertical) {
      if (rect.height <= 0) return;
      const pct = Math.min(80, Math.max(20, ((e.clientY - rect.top) / rect.height) * 100));
      editorPane.style.flex = `0 0 ${pct}%`;
      outputPane.style.flex = `1 1 ${100 - pct}%`;
      splitter.setAttribute('aria-valuenow', String(Math.round(pct)));
    } else {
      if (rect.width <= 0) return;
      const pct = Math.min(78, Math.max(24, ((e.clientX - rect.left) / rect.width) * 100));
      editorPane.style.flex = `0 0 ${pct}%`;
      outputPane.style.flex = `1 1 ${100 - pct}%`;
      splitter.setAttribute('aria-valuenow', String(Math.round(pct)));
    }
    if (editor) editor.layout();
  });

  function stopDrag() {
    if (!dragging) return;
    dragging = false;
    splitter.classList.remove('dragging');
  }
  window.addEventListener('pointerup', stopDrag);
  window.addEventListener('pointercancel', stopDrag);

  splitter.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const rect = workspaceEl.getBoundingClientRect();
    const isVertical = window.innerWidth <= 900;
    const delta = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 4 : -4;
    if (isVertical) {
      if (rect.height <= 0) return;
      const curPct = (editorPane.getBoundingClientRect().height / rect.height) * 100;
      const pct = Math.min(80, Math.max(20, curPct + delta));
      editorPane.style.flex = `0 0 ${pct}%`;
      outputPane.style.flex = `1 1 ${100 - pct}%`;
      splitter.setAttribute('aria-valuenow', String(Math.round(pct)));
    } else {
      if (rect.width <= 0) return;
      const curPct = (editorPane.getBoundingClientRect().width / rect.width) * 100;
      const pct = Math.min(78, Math.max(24, curPct + delta));
      editorPane.style.flex = `0 0 ${pct}%`;
      outputPane.style.flex = `1 1 ${100 - pct}%`;
      splitter.setAttribute('aria-valuenow', String(Math.round(pct)));
    }
    e.preventDefault();
    if (editor) requestAnimationFrame(() => editor.layout());
  });

  window.addEventListener('resize', () => {
    const isCompact = window.innerWidth <= 900;
    if (isCompact !== lastCompactViewport) {
      lastCompactViewport = isCompact;
      editorPane.style.flex = '';
      outputPane.style.flex = '';
    }
    if (editor) {
      requestAnimationFrame(() => editor.layout());
    }
  });

  // Initialize from URL (?example=... or #code=... or #ws=...)
  async function resolveInitialWorkspace() {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);

    if (hashParams.get('autorun') === '1') {
      pendingAutorun = true;
    }

    const wsParam = hashParams.get('ws');
    if (wsParam) {
      try {
        const decoded = await decodePayload(wsParam);
        const parsed = JSON.parse(decoded);
        if (parsed && parsed.files && typeof parsed.files === 'object' && !Array.isArray(parsed.files)) {
          const cleanFiles = Object.create(null);
          for (const [rawName, content] of Object.entries(parsed.files)) {
            if (typeof rawName !== 'string' || typeof content !== 'string') continue;
            if (rawName.includes('\0') || /[\/\\]$/.test(rawName)) continue;
            const norm = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
            const parts = norm.split('/').filter((p) => p && p !== '.');
            if (
              !parts.length ||
              parts.some((p) => p === '..' || p.includes(':') || p === '__proto__')
            ) {
              continue;
            }
            const relPath = parts.join('/');
            if (hasPathCollision(Object.keys(cleanFiles), relPath)) continue;
            cleanFiles[relPath] = content;
          }
          const validKeys = Object.keys(cleanFiles);
          if (validKeys.length > 0) {
            const safeEntry =
              typeof parsed.entry === 'string' && Object.prototype.hasOwnProperty.call(cleanFiles, parsed.entry)
                ? parsed.entry
                : validKeys[0];
            setWorkspace(cleanFiles, safeEntry);
            return;
          }
        }
      } catch (_err) {}
    }

    const codeParam = hashParams.get('code');
    if (codeParam) {
      try {
        const decoded = await decodePayload(codeParam);
        if (decoded !== null) {
          setWorkspace({ 'main.lx': decoded }, 'main.lx');
          return;
        }
      } catch (_err) {}
    }

    const exParam = queryParams.get('example') || hashParams.get('example');
    if (exParam && Object.prototype.hasOwnProperty.call(EXAMPLES, exParam)) {
      loadExample(exParam);
      return;
    }

    loadExample('hello_world');
  }

  if (langToggleBtn) {
    langToggleBtn.addEventListener('click', () => {
      const prev = currentLang;
      const next = prev === 'en' ? 'ko' : 'en';
      const shouldSwapExample =
        currentExampleKey && isWorkspaceMatchingPreset(currentExampleKey, prev);
      applyUiLanguage(next, { persist: true });
      if (shouldSwapExample) {
        loadExample(currentExampleKey, { silent: true });
      }
      showToast(next === 'en' ? 'Switched to English mode.' : '한국어 모드로 전환했습니다.');
    });
  }

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const next = currentTheme === 'light' ? 'dark' : 'light';
      applyTheme(next, { persist: true });
      showToast(
        next === 'light'
          ? tr('라이트 모드로 전환했습니다.', 'Switched to light mode.')
          : tr('다크 모드로 전환했습니다.', 'Switched to dark mode.')
      );
    });
  }

  function printPlaygroundConsoleBanner() {
    if (window.__LUSTYX_BANNER_SHOWN__ || typeof console === 'undefined' || typeof console.log !== 'function') {
      return;
    }
    window.__LUSTYX_BANNER_SHOWN__ = true;
    const isEnLang = currentLang === 'en';
    const title = '♥ Lustyx (.lx)  Alili IDE';
    const line1 = isEnLang
      ? "Opening DevTools in the playground? You're not my professor, right?"
      : '플레이그라운드에서 개발자 도구를 열다니… 혹시 교수님은 아니시죠?';
    const line2 = isEnLang
      ? 'Try running: foreplay { moan("Hello, Lustyx!") } aftercare'
      : '에디터에서 한 번 실행해 보세요: foreplay { moan("Hello, Lustyx!") } aftercare';
    console.log(
      `%c${title}%c\n${line1}\n%c${line2}`,
      'color:#fff;background:linear-gradient(90deg,#ff4d8d,#a970ff);padding:4px 10px;border-radius:5px;font-weight:700;font-size:13px;',
      'color:#c77dff;font-size:12px;line-height:1.6;',
      'color:#ff9ec0;background:#141117;padding:2px 6px;border-radius:4px;font-size:11px;'
    );
  }

  async function bootstrap() {
    applyTheme(currentTheme, { persist: false });
    applyUiLanguage(currentLang, { skipWorkerSync: true });
    printPlaygroundConsoleBanner();
    await resolveInitialWorkspace();
    spawnWorker();

    editor = await window.LustEditorFactory.createLustEditor(editorHost, {
      value: files[activeFile] || '',
      onChange: (val) => {
        if (!suppressEditorChange) {
          files[activeFile] = val;
        }
      },
      onRunShortcut: runCurrentWorkspace,
      onSaveShortcut: saveCurrentFile,
      onCursorChange: (ln, col) => {
        cursorPos.textContent = `Ln ${ln}, Col ${col}`;
      },
      onDiagnostics: (markers) => {
        renderDiagnosticsSummary(markers);
      },
    });
    if (editor) {
      const latestCode = files[activeFile] || '';
      if (editor.getValue() !== latestCode) {
        suppressEditorChange = true;
        editor.setValue(latestCode);
        suppressEditorChange = false;
      }
      if (typeof editor.setLang === 'function') {
        editor.setLang(currentLang);
      }
      if (typeof editor.setTheme === 'function') {
        editor.setTheme(currentTheme);
      }
    }
  }

  if (typeof window !== 'undefined' && window.__LUSTYX_TEST_HOOKS__) {
    window.__LUSTYX_TEST_HOOKS__ = {
      hasPathCollision,
      setWorkspace,
      openFileAndHighlightLine,
      resolveInitialWorkspace,
      getState: () => ({ files, activeFile }),
    };
  }

  bootstrap();
})();
