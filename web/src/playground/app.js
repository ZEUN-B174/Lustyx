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

  // Application State
  const EXAMPLES = window.LUSTYX_EXAMPLES || {};
  let files = {};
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
  let readyStatusText = 'Lustyx 준비 완료';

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
        close.title = `${name} 삭제`;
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
    addBtn.textContent = '+ 새 파일';
    addBtn.title = 'invite로 불러올 새 .lx 모듈 파일 추가';
    addBtn.addEventListener('click', () => {
      let raw = window.prompt('새 파일 이름을 입력하세요 (예: helper.lx):', 'helper.lx');
      if (!raw) return;
      raw = raw.trim().replace(/^\/+/, '');
      if (!raw || raw.includes('..') || raw.includes('\\')) {
        showToast('올바른 파일 이름을 입력하세요.');
        return;
      }
      if (!raw.endsWith('.lx')) raw += '.lx';
      if (files[raw] !== undefined) {
        showToast(`'${raw}' 파일이 이미 존재합니다.`);
        return;
      }
      if (editor) files[activeFile] = editor.getValue();
      files[raw] = `// ${raw} — invite "./${raw}" 로 불러올 수 있습니다.\nchastity GREETING = "Velvet"\n\npose greet(name) {\n    climax m"{GREETING}, {name}!"\n}\n`;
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
      saveAllBtn.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>전체 (.zip)</span>';
      saveAllBtn.title = '워크스페이스의 모든 .lx 파일을 ZIP으로 저장';
      saveAllBtn.addEventListener('click', saveWorkspaceZip);
      fileTabsBar.appendChild(saveAllBtn);
    }
  }

  function loadExample(key) {
    const preset = EXAMPLES[key] || EXAMPLES.hello_world;
    if (!preset) return;
    if (exampleSelect.querySelector(`option[value="${key}"]`)) {
      exampleSelect.value = key;
    }
    setWorkspace(preset.files, preset.entry);
    if (preset.note) showToast(preset.note);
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
            ? `${evt.file}:L${evt.line} 이동 →`
            : `L${evt.line} 이동 →`;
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
    const workers = inspector.workers || [];
    const safewords = inspector.safewords || null;
    const globals = inspector.globals || [];

    // Workers (Partner / Orgy)
    workersSummary.textContent = `${workers.length}개`;
    if (workers.length === 0) {
      workersBody.innerHTML = '<div class="inspector-empty">실행된 partner/orgy 워커가 없습니다.</div>';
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
      safewordsBody.innerHTML = '<div class="inspector-empty">아직 실행 기록이 없습니다.</div>';
    } else {
      safewordsSummary.textContent = `v${safewords.version || '1.3.0'} · ${safewords.platform || 'web'}`;
      const rows = [
        ['max_thrust', safewords.max_thrust === 0 ? '무제한 (0)' : String(safewords.max_thrust)],
        ['max_depth', String(safewords.max_depth)],
        ['max_range', safewords.max_range === 0 ? '무제한 (0)' : String(safewords.max_range)],
      ];
      safewordsBody.innerHTML = `
        <table class="globals-table">
          <thead><tr><th>항목</th><th>현재 상한</th></tr></thead>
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
    globalsSummary.textContent = `${globals.length}개`;
    if (globals.length === 0) {
      globalsBody.innerHTML = '<div class="inspector-empty">최상위 변수가 없습니다.</div>';
    } else {
      globalsBody.innerHTML = `
        <table class="globals-table">
          <thead><tr><th>구분</th><th>이름</th><th>타입</th><th>값</th></tr></thead>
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
    setRuntimeUiState('', 'Pyodide 런타임 초기화 중...');

    const hasSab = typeof SharedArrayBuffer !== 'undefined' && window.crossOriginIsolated;
    if (hasSab) {
      sab = new SharedArrayBuffer(SAB_SIZE);
      ctrl = new Int32Array(sab, 0, 4);
      dataBuf = new Uint8Array(sab, 16);
      sabBadge.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg><span>실시간 swallow() 지원</span>';
      sabBadge.style.color = '#6ee7b7';
    } else {
      sab = null;
      ctrl = null;
      dataBuf = null;
      sabBadge.textContent = '사전 stdin 모드';
      sabBadge.style.color = '#ffd166';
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
        const verLabel = msg.lustyxVersion ? `v${msg.lustyxVersion}` : 'v1.3';
        readyStatusText = `Lustyx ${verLabel} 준비 완료`;
        setRuntimeUiState('ready', `Python ${msg.pythonVersion} · ${readyStatusText}`);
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
        stdinPromptLabel.textContent = msg.prompt || 'swallow() 입력 대기 중:';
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
            setRuntimeUiState('error', `종료 코드 ${exitCode} (${res.elapsedMs} ms)`);
            appendLogEvent(
              consoleOutput,
              {
                kind: 'warning',
                name: 'ExitCode',
                text: `프로그램이 종료 코드 ${exitCode}(으)로 종료되었습니다.`,
              },
              true
            );
          } else {
            setRuntimeUiState('ready', `실행 완료 (${res.elapsedMs} ms)`);
            if (logCount === 0) {
              appendLogEvent(consoleOutput, { kind: 'system', text: '출력 없이 정상 종료되었습니다.' }, true);
            }
          }
        } else {
          setRuntimeUiState('error', `${res.errorType || 'LustError'} 발생`);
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
            '<div class="log-line log-system">REPL 세션이 초기화되었습니다.</div>';
          replPrompt.textContent = 'lx>';
        } else {
          replPrompt.textContent = res.needsMore ? '...' : 'lx>';
          if (res.ok && res.value !== undefined) {
            const row = document.createElement('div');
            row.className = 'log-line log-repl-val';
            row.textContent = `=> ${res.value} (${res.valueType})`;
            replOutput.appendChild(row);
            replOutput.scrollTop = replOutput.scrollHeight;
          }
          if (res.ok && typeof res.exitCode === 'number' && res.exitCode !== 0) {
            appendLogEvent(
              replOutput,
              {
                kind: 'warning',
                name: 'ExitCode',
                text: `종료 코드 ${res.exitCode}(으)로 종료되었습니다.`,
              },
              false
            );
          }
        }
        setRuntimeUiState('ready', readyStatusText);
        replInput.focus();
      } else if (msg.type === 'fatal') {
        isRunning = false;
        hideStdinBar();
        setRuntimeUiState('error', '런타임 오류');
        appendLogEvent(
          activeRunMode === 'repl' ? replOutput : consoleOutput,
          { kind: 'error', errorType: 'RuntimeError', text: msg.message },
          activeRunMode === 'console'
        );
      }
    };

    worker.onerror = (err) => {
      isRunning = false;
      setRuntimeUiState('error', '워커 로드 실패');
      appendLogEvent(
        consoleOutput,
        { kind: 'error', errorType: 'WorkerError', text: err.message || 'Web Worker 오류' },
        true
      );
    };

    worker.postMessage({ type: 'init', sab });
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
    setRuntimeUiState('running', `${activeFile} 실행 중...`);

    const stdinLines = prestdinTextarea.value
      ? prestdinTextarea.value.replace(/\r\n/g, '\n').split('\n')
      : [];

    worker.postMessage({
      type: 'run',
      files,
      entryFile: activeFile,
      debug: !quietToggle.checked,
      stdinLines,
    });
  }

  runBtn.addEventListener('click', runCurrentWorkspace);

  // Force Stop Execution
  stopBtn.addEventListener('click', () => {
    if (!isRunning) return;
    const isRepl = activeRunMode === 'repl';
    appendLogEvent(
      isRepl ? replOutput : consoleOutput,
      { kind: 'warning', name: 'SafewordStop', text: '사용자 요청으로 실행을 강제 중단하고 런타임을 재시작합니다.' },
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
    setRuntimeUiState('running', 'REPL 평가 중...');
    const stdinLines = prestdinTextarea.value
      ? prestdinTextarea.value.replace(/\r\n/g, '\n').split('\n')
      : [];

    worker.postMessage({
      type: 'repl_eval',
      line,
      debug: !quietToggle.checked,
      files,
      stdinLines,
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
    worker.postMessage({ type: 'repl_reset', debug: !quietToggle.checked });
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
    showToast(`'${downloadName}' 파일을 컴퓨터에 저장했습니다.`);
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
    showToast(`${names.length}개 파일을 '${zipName}'으로 저장했습니다.`);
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
    const shareUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, '', hash);
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('공유 URL이 클립보드에 복사되었습니다!');
    } catch (_err) {
      showToast('주소창의 URL을 복사해 공유하세요.');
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
        if (parsed && parsed.files && Object.keys(parsed.files).length > 0) {
          setWorkspace(parsed.files, parsed.entry);
          return;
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

  async function bootstrap() {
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
        currentDiagnostics = markers || [];
        const errs = currentDiagnostics.filter((m) => m.severity >= 8).length;
        const warns = currentDiagnostics.length - errs;
        if (currentDiagnostics.length === 0) {
          diagSummary.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg><span>문제 없음</span>';
          diagSummary.style.color = '#6ee7b7';
        } else {
          diagSummary.textContent = `오류 ${errs} · 경고 ${warns}`;
          diagSummary.style.color = errs > 0 ? '#ff9c9c' : '#ffd166';
        }
      },
    });
  }

  bootstrap();
})();
