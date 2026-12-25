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
  const replForm = document.getElementById('repl-form');
  const replPrompt = document.getElementById('repl-prompt');
  const replInput = document.getElementById('repl-input');
  const replSubmit = document.getElementById('repl-submit');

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
  const THEME_STORAGE_KEY = 'lustyx-theme';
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
      themeColorMeta.setAttribute('content', isLight ? '#faf7fc' : '#e86a92');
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
  const LANG_STORAGE_KEY = 'lustyx-lang';
  const UI_STRINGS = {
    ko: {
      skip_to_editor: '에디터로 건너뛰기',
      docs_full: '공식 문서',
      docs_short: '문서',
      example_select_aria: '예제 프리셋 선택',
      ex_hello_world: '예제: hello_world.lx (풀 기능)',
      ex_hello: '예제: hello.lx (입문)',
      ex_velvet_trial: '예제: velvet_trial.lx (대화형 게임)',
      ex_demo: '예제: demo.lx (종합 데모)',
      ex_multifile: '예제: 멀티파일 invite 데모',
      ex_concurrency: '예제: 동시성 & 인스펙터 체험',
      btn_run: '실행',
      btn_stop: '중지',
      quiet_title: '--quiet: whisper() 디버그 로그 숨기기',
      save_title: '현재 파일을 컴퓨터에 저장 (Ctrl+S)',
      btn_save: '저장',
      share_title: '현재 코드를 URL로 공유',
      share_full: '공유 링크',
      share_short: '공유',
      mobile_tabs_aria: '모바일 작업 화면 전환',
      mobile_editor: '코드 에디터',
      mobile_output: '콘솔 · REPL',
      mobile_split: '분할',
      h1_title: 'Lustyx (.lx) 웹 플레이그라운드 — Alili IDE',
      editor_loading: 'Alili 에디터를 불러오는 중...',
      sab_title: 'SharedArrayBuffer 실시간 swallow() 입력 지원 상태',
      diag_title: '첫 번째 진단 항목으로 이동',
      splitter_aria: '에디터와 출력 패널 크기 조절',
      output_tabs_aria: '출력 패널 탭',
      tab_console: '콘솔',
      tab_inspector: '인스펙터',
      btn_clear: '지우기',
      btn_reset_repl: '세션 초기화',
      console_placeholder:
        '<strong>실행</strong> 버튼 또는 <code>Ctrl + Enter</code>로 Lustyx 코드를 브라우저에서 바로 실행하세요.<br />' +
        '<code>moan</code>, <code>whisper</code>, <code>whimper</code>, <code>WARNING</code>, <code>LustError</code>가 채널별로 실시간 표시됩니다.',
      stdin_waiting: 'swallow() 입력 대기 중...',
      stdin_aria: 'swallow 표준 입력',
      stdin_placeholder: '값을 입력하고 Enter를 누르세요...',
      btn_send: '전송',
      prestdin_summary: '사전 입력(stdin) 버퍼 — 실시간 입력 불가 환경 또는 자동 입력 테스트용',
      prestdin_aria: '사전 입력 stdin 버퍼',
      prestdin_placeholder: '줄 단위로 swallow()에 전달할 입력값을 미리 적어둘 수 있습니다.',
      repl_welcome:
        'Lustyx (.lx) 대화형 REPL — 변수와 함수가 세션 동안 유지됩니다. 도움말은 help, 초기화는 reset, 여러 줄 블록({ ... })도 자동 인식합니다.',
      repl_aria: 'REPL 명령 입력',
      repl_placeholder: '예: touch x = 21  또는  "velvet".scream()',
      inspector_note:
        '브라우저(Pyodide WASM) 환경에서는 OS 스레드 대신 싱글스레드 지연 순차 폴백으로 ' +
        '<code>partner</code>와 <code>orgy</code>를 실행합니다. ' +
        '코드 실행 후 동시성 워커, 실행 안전장치(<code>safewords</code>), 최상위 변수가 여기에 시각화됩니다.',
      inspector_workers_title: '동시성 워커 (Partner · Orgy)',
      inspector_workers_empty: '실행된 partner/orgy 워커가 없습니다.',
      inspector_safewords_title: '실행 안전장치 (chamber.safewords)',
      inspector_safewords_empty: '아직 실행 기록이 없습니다.',
      inspector_globals_title: '최상위 심볼 (global_env)',
      inspector_globals_empty: '선언된 최상위 심볼이 없습니다.',
    },
    en: {
      skip_to_editor: 'Skip to editor',
      docs_full: 'Docs',
      docs_short: 'Docs',
      example_select_aria: 'Select example preset',
      ex_hello_world: 'Example: hello_world.lx (Full features)',
      ex_hello: 'Example: hello.lx (Quick start)',
      ex_velvet_trial: 'Example: velvet_trial.lx (Interactive game)',
      ex_demo: 'Example: demo.lx (Full demo)',
      ex_multifile: 'Example: Multi-file invite demo',
      ex_concurrency: 'Example: Concurrency & Inspector',
      btn_run: 'Run',
      btn_stop: 'Stop',
      quiet_title: '--quiet: Hide whisper() debug logs',
      save_title: 'Save current file to disk (Ctrl+S)',
      btn_save: 'Save',
      share_title: 'Share current code via URL',
      share_full: 'Share Link',
      share_short: 'Share',
      mobile_tabs_aria: 'Switch mobile workspace view',
      mobile_editor: 'Editor',
      mobile_output: 'Console · REPL',
      mobile_split: 'Split',
      h1_title: 'Lustyx (.lx) Web Playground — Alili IDE',
      editor_loading: 'Loading Alili Editor...',
      sab_title: 'SharedArrayBuffer interactive swallow() input status',
      diag_title: 'Jump to first diagnostic',
      splitter_aria: 'Resize editor and output panes',
      output_tabs_aria: 'Output panel tabs',
      tab_console: 'Console',
      tab_inspector: 'Inspector',
      btn_clear: 'Clear',
      btn_reset_repl: 'Reset Session',
      console_placeholder:
        'Click <strong>Run</strong> or press <code>Ctrl + Enter</code> to execute Lustyx code right in your browser.<br />' +
        '<code>moan</code>, <code>whisper</code>, <code>whimper</code>, <code>WARNING</code>, and <code>LustError</code> stream live by channel.',
      stdin_waiting: 'Waiting for swallow() input...',
      stdin_aria: 'swallow standard input',
      stdin_placeholder: 'Type a value and press Enter...',
      btn_send: 'Send',
      prestdin_summary: 'Preloaded stdin buffer — for automated input or non-SAB environments',
      prestdin_aria: 'Preloaded stdin buffer',
      prestdin_placeholder: 'Enter line-by-line values to feed into swallow() calls.',
      repl_welcome:
        'Lustyx (.lx) Interactive REPL — variables and functions persist across commands. Type help for syntax, reset to clear session; multi-line blocks ({ ... }) are auto-detected.',
      repl_aria: 'REPL command input',
      repl_placeholder: 'e.g. touch x = 21  or  "velvet".scream()',
      inspector_note:
        'In browser (Pyodide WASM), <code>partner</code> and <code>orgy</code> run via a single-threaded deferred fallback instead of OS threads. ' +
        'After execution, concurrency workers, runtime limits (<code>safewords</code>), and top-level symbols appear here.',
      inspector_workers_title: 'Concurrency Workers (Partner · Orgy)',
      inspector_workers_empty: 'No partner/orgy workers have been executed.',
      inspector_safewords_title: 'Runtime Limits (chamber.safewords)',
      inspector_safewords_empty: 'No execution history yet.',
      inspector_globals_title: 'Top-Level Symbols (global_env)',
      inspector_globals_empty: 'No top-level symbols declared.',
    },
  };

  const EXAMPLE_NOTES_EN = {
    hello: 'Loaded hello.lx quick start example.',
    hello_world: 'Loaded hello_world.lx full feature example.',
    velvet_trial: 'Loaded velvet_trial.lx interactive game. Click Run and interact in the console!',
    demo: 'Loaded demo.lx comprehensive feature demo.',
    multifile: 'Loaded multi-file workspace (main.lx + atelier.lx).',
    concurrency_inspector: 'Run the code and open the Inspector tab to inspect workers, safewords, and globals!',
  };

  function resolveInitialLang() {
    const queryParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const fromUrl = (queryParams.get('lang') || hashParams.get('lang') || '').trim().toLowerCase();
    if (fromUrl === 'en' || fromUrl === 'ko') return fromUrl;
    try {
      const saved = (window.localStorage.getItem(LANG_STORAGE_KEY) || '').trim().toLowerCase();
      if (saved === 'en' || saved === 'ko') return saved;
    } catch (_err) {}
    return 'ko';
  }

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
  let lastLustyxVersion = 'v1.3';
  let lastPythonVersion = '';
  let lastInspector = null;
  let readyStatusText = tr('Lustyx v1.3 준비 완료', 'Lustyx v1.3 ready');

  const replHistory = [];
  let replHistoryIdx = -1;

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

  function base64UrlEncode(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function base64UrlDecode(str) {
    const pad = str.length % 4 ? '='.repeat(4 - (str.length % 4)) : '';
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function encodePayload(text) {
    const raw = textEncoder.encode(text);
    if (typeof CompressionStream === 'function') {
      try {
        const cs = new CompressionStream('deflate-raw');
        const writer = cs.writable.getWriter();
        writer.write(raw);
        writer.close();
        const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
        return 'z:' + base64UrlEncode(compressed);
      } catch (_err) {}
    }
    return 'b:' + base64UrlEncode(raw);
  }

  async function decodePayload(encoded) {
    if (!encoded) return null;
    if (encoded.startsWith('z:') && typeof DecompressionStream === 'function') {
      const bytes = base64UrlDecode(encoded.slice(2));
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const plain = new Uint8Array(await new Response(ds.readable).arrayBuffer());
      return new TextDecoder().decode(plain);
    }
    if (encoded.startsWith('b:')) {
      return new TextDecoder().decode(base64UrlDecode(encoded.slice(2)));
    }
    return decodeURIComponent(encoded);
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
  function setWorkspace(newFiles, entryName) {
    files = { ...newFiles };
    const names = Object.keys(files);
    activeFile = entryName && files[entryName] !== undefined ? entryName : names[0] || 'main.lx';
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
      if (!raw || raw.includes('..') || raw.includes('\\')) {
        showToast(tr('올바른 파일 이름을 입력하세요.', 'Please enter a valid filename.'));
        return;
      }
      if (!raw.endsWith('.lx')) raw += '.lx';
      if (files[raw] !== undefined) {
        showToast(tr(`'${raw}' 파일이 이미 존재합니다.`, `File '${raw}' already exists.`));
        return;
      }
      if (editor) files[activeFile] = editor.getValue();
      files[raw] = tr(
        `// ${raw} — invite "./${raw}" 로 불러올 수 있습니다.\nchastity GREETING = "Velvet"\n\npose greet(name) {\n    climax m"{GREETING}, {name}!"\n}\n`,
        `// ${raw} — import via invite "./${raw}"\nchastity GREETING = "Velvet"\n\npose greet(name) {\n    climax m"{GREETING}, {name}!"\n}\n`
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
    const preset = EXAMPLES[key];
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
    const preset = EXAMPLES[key] || EXAMPLES.hello_world;
    if (!preset) return;
    currentExampleKey = EXAMPLES[key] ? key : 'hello_world';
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
    if (fileName && files[fileName] !== undefined && fileName !== activeFile) {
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
      if (evt.line && editor) {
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
            return `
          <div class="worker-row">
            <span>#${escapeHtml(w.id)} <strong>${escapeHtml(w.name)}</strong>${
              w.detail ? ` <span style="color:var(--text-muted)">→ ${escapeHtml(w.detail)}</span>` : ''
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
      safewordsSummary.textContent = 'v1.3';
      safewordsBody.innerHTML = '<div class="inspector-empty">' + tr('아직 실행 기록이 없습니다.', 'No execution history yet.') + '</div>';
    } else {
      safewordsSummary.textContent = `v${safewords.version || '1.3.1'} · ${safewords.platform || 'web'}`;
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
        lastLustyxVersion = msg.lustyxVersion ? `v${msg.lustyxVersion}` : 'v1.3';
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
          replPrompt.textContent = 'lx>';
        } else {
          replPrompt.textContent = res.needsMore ? '...' : 'lx>';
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
      replPrompt.textContent = 'lx>';
    }
    spawnWorker();
  });

  // Interactive REPL
  replForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!engineReady || isRunning || !worker) return;
    const line = replInput.value;
    replInput.value = '';
    if (line.trim()) {
      replHistory.push(line);
      replHistoryIdx = replHistory.length;
    }

    const echo = document.createElement('div');
    echo.className = 'log-line log-repl-in';
    echo.textContent = `${replPrompt.textContent} ${line}`;
    replOutput.appendChild(echo);
    replOutput.scrollTop = replOutput.scrollHeight;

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

  replInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') {
      if (replHistoryIdx > 0) {
        e.preventDefault();
        replHistoryIdx--;
        replInput.value = replHistory[replHistoryIdx];
      }
    } else if (e.key === 'ArrowDown') {
      if (replHistoryIdx < replHistory.length - 1) {
        e.preventDefault();
        replHistoryIdx++;
        replInput.value = replHistory[replHistoryIdx];
      } else {
        replHistoryIdx = replHistory.length;
        replInput.value = '';
      }
    }
  });

  resetReplBtn.addEventListener('click', () => {
    if (!engineReady || isRunning || !worker) return;
    isRunning = true;
    activeRunMode = 'repl';
    worker.postMessage({ type: 'repl_reset', debug: !quietToggle.checked, lang: currentLang });
  });

  // Save File(s) to Local Computer (.lx / .zip)
  const CRC32_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildZipBlob(fileMap) {
    const now = new Date();
    const year = Math.max(1980, now.getFullYear());
    const dosTime =
      ((now.getHours() & 0x1f) << 11) |
      ((now.getMinutes() & 0x3f) << 5) |
      ((now.getSeconds() >> 1) & 0x1f);
    const dosDate =
      (((year - 1980) & 0x7f) << 9) |
      (((now.getMonth() + 1) & 0x0f) << 5) |
      (now.getDate() & 0x1f);

    const localParts = [];
    const centralParts = [];
    let offset = 0;
    let entryCount = 0;

    for (const [rawName, content] of Object.entries(fileMap)) {
      const normalized =
        rawName
          .replace(/\\/g, '/')
          .split('/')
          .filter((seg) => seg && seg !== '.' && seg !== '..')
          .join('/') || 'main.lx';
      const nameBytes = textEncoder.encode(normalized);
      const dataBytes = textEncoder.encode(String(content ?? ''));
      const checksum = crc32(dataBytes);
      const size = dataBytes.length;

      const localHeader = new ArrayBuffer(30);
      const lv = new DataView(localHeader);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true);      // STORE (no compression)
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, checksum, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);

      const centralHeader = new ArrayBuffer(46);
      const cv = new DataView(centralHeader);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
      cv.setUint16(10, 0, true);     // STORE
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, checksum, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);

      localParts.push(new Uint8Array(localHeader), nameBytes, dataBytes);
      centralParts.push(new Uint8Array(centralHeader), nameBytes);

      offset += 30 + nameBytes.length + size;
      entryCount++;
    }

    let centralSize = 0;
    for (const part of centralParts) centralSize += part.length;

    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entryCount, true);
    ev.setUint16(10, entryCount, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
      type: 'application/zip',
    });
  }

  function sanitizeDownloadName(filename) {
    const base = String(filename || 'main.lx').split(/[\\/]/).pop() || 'main.lx';
    let clean = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
    if (!clean || clean === '.' || clean === '..') clean = 'main.lx';
    if (!clean.toLowerCase().endsWith('.lx')) clean += '.lx';
    return clean;
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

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
          const cleanFiles = {};
          for (const [rawName, content] of Object.entries(parsed.files)) {
            if (typeof rawName !== 'string' || typeof content !== 'string') continue;
            const norm = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
            const parts = norm.split('/').filter((p) => p && p !== '.');
            if (!parts.length || parts.some((p) => p === '..')) continue;
            cleanFiles[parts.join('/')] = content;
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
    if (exParam && EXAMPLES[exParam]) {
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
      showToast(next === 'en' ? 'Switched to English mode' : '한국어 모드로 전환했습니다.');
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

  async function bootstrap() {
    applyTheme(currentTheme, { persist: false });
    applyUiLanguage(currentLang, { skipWorkerSync: true });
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

  bootstrap();
})();
