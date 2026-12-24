/* Lustyx Web Worker — Runs Pyodide + lustyx package + web_runner.py */
'use strict';

const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/';
const LUSTYX_FILES = [
  '__init__.py',
  '__main__.py',
  'ast_nodes.py',
  'cli.py',
  'concurrency.py',
  'containers.py',
  'environment.py',
  'errors.py',
  'i18n.py',
  'interpreter.py',
  'lexer.py',
  'methods.py',
  'oop.py',
  'parser.py',
  'stdlib.py',
  'values.py',
];

let pyodide = null;
let runtime = null;
let sab = null;
let ctrl = null;
let dataBuf = null;
let sleepArr = null;
let preloadedStdin = [];
const textDecoder = new TextDecoder('utf-8');

function postStatus(stage, message) {
  self.postMessage({ type: 'status', stage, message });
}

function swallowBridge(prompt) {
  // Consume queued preloaded stdin lines first (even when SharedArrayBuffer is active)
  if (preloadedStdin.length > 0) {
    const nextLine = preloadedStdin.shift();
    self.postMessage({
      type: 'event',
      event: { kind: 'stdin_echo', prompt: String(prompt || ''), text: nextLine },
    });
    return nextLine;
  }

  // Interactive SharedArrayBuffer + Atomics.wait path
  if (ctrl && dataBuf) {
    Atomics.store(ctrl, 0, 0);
    Atomics.store(ctrl, 1, 0);
    self.postMessage({ type: 'stdin_request', prompt: String(prompt || '') });
    Atomics.wait(ctrl, 0, 0);
    const state = Atomics.load(ctrl, 0);
    if (state === 2) {
      return '';
    }
    const byteLen = Atomics.load(ctrl, 1);
    const bytes = new Uint8Array(byteLen);
    bytes.set(dataBuf.subarray(0, byteLen));
    return textDecoder.decode(bytes);
  }

  throw new Error(
    '실시간 swallow() 입력을 사용하려면 브라우저 격리(SharedArrayBuffer)가 필요하거나, 콘솔 하단의 "사전 입력(stdin)"에 줄 단위로 입력값을 미리 넣어 실행하세요.'
  );
}

function sleepBridge(seconds) {
  const ms = Math.max(0, Math.round(Number(seconds) * 1000));
  if (ms === 0) return;
  if (sleepArr) {
    // Non-busy sleep using Atomics.wait on a private SharedArrayBuffer
    Atomics.wait(sleepArr, 0, 0, ms);
    return;
  }
  // Fallback capped short wait so non-SAB environments never freeze forever
  const capped = Math.min(ms, 2000);
  const end = performance.now() + capped;
  while (performance.now() < end) {
    // busy wait fallback
  }
}

function emitBridge(eventProxy) {
  let payload;
  if (eventProxy && typeof eventProxy.toJs === 'function') {
    payload = eventProxy.toJs({ dict_converter: Object.fromEntries });
    eventProxy.destroy();
  } else {
    payload = eventProxy;
  }
  self.postMessage({ type: 'event', event: payload });
}

async function fetchRuntimeText(url, label) {
  const resp = await fetch(url, { cache: 'no-cache' });
  if (!resp.ok) {
    throw new Error(`${label} 로드 실패 (${resp.status})`);
  }
  return resp.text();
}

async function initEngine(sharedBuffer) {
  if (sharedBuffer && typeof SharedArrayBuffer !== 'undefined') {
    sab = sharedBuffer;
    ctrl = new Int32Array(sab, 0, 4);
    dataBuf = new Uint8Array(sab, 16);
    sleepArr = new Int32Array(new SharedArrayBuffer(4));
  }

  postStatus('loading', 'Pyodide (WASM Python) 런타임을 불러오는 중...');
  importScripts(PYODIDE_BASE + 'pyodide.js');
  pyodide = await loadPyodide({ indexURL: PYODIDE_BASE });

  let manifest = { version: '1.3.0', files: LUSTYX_FILES };
  try {
    const manifestResp = await fetch('./runtime/manifest.json', { cache: 'no-cache' });
    if (manifestResp.ok) {
      const parsed = await manifestResp.json();
      if (parsed && Array.isArray(parsed.files) && parsed.files.length > 0) {
        manifest = {
          version: typeof parsed.version === 'string' && parsed.version ? parsed.version : manifest.version,
          files: parsed.files,
        };
      }
    }
  } catch (_err) {
    // Fallback to embedded file list if manifest.json is unavailable
  }

  postStatus('loading', `Lustyx v${manifest.version} 인터프리터 패키지를 마운트하는 중...`);
  const [pkgSources, runnerSrc] = await Promise.all([
    Promise.all(
      manifest.files.map((name) =>
        fetchRuntimeText(`./runtime/lustyx/${name}`, `lustyx/${name}`)
      )
    ),
    fetchRuntimeText('./runtime/web_runner.py', 'web_runner.py'),
  ]);

  pyodide.FS.mkdirTree('/lustyx_sys/lustyx');
  pyodide.FS.mkdirTree('/workspace');
  manifest.files.forEach((name, idx) => {
    pyodide.FS.writeFile(`/lustyx_sys/lustyx/${name}`, pkgSources[idx], { encoding: 'utf8' });
  });
  pyodide.FS.writeFile('/lustyx_sys/web_runner.py', runnerSrc, { encoding: 'utf8' });

  pyodide.globals.set('_js_emit', emitBridge);
  pyodide.globals.set('_js_swallow', swallowBridge);
  pyodide.globals.set('_js_sleep', sleepBridge);

  await pyodide.runPythonAsync(`
import sys
if "/lustyx_sys" not in sys.path:
    sys.path.insert(0, "/lustyx_sys")
import lustyx
import web_runner
_runtime = web_runner.WebRuntime(
    workspace_root="/workspace",
    emit_fn=_js_emit,
    swallow_fn=_js_swallow,
    sleep_fn=_js_sleep,
    single_thread=True,
)
`);

  runtime = pyodide.globals.get('_runtime');
  self.postMessage({
    type: 'ready',
    sabEnabled: Boolean(ctrl),
    pythonVersion: pyodide.runPython('import sys; sys.version.split()[0]'),
    lustyxVersion: pyodide.runPython('import lustyx; lustyx.__version__'),
  });
}

self.onmessage = async (event) => {
  const msg = event.data || {};
  try {
    if (msg.type === 'init') {
      await initEngine(msg.sab || null);
      return;
    }

    if (!runtime) {
      self.postMessage({
        type: 'fatal',
        message: '인터프리터가 아직 초기화되지 않았습니다.',
      });
      return;
    }

    if (msg.type === 'run') {
      preloadedStdin = Array.isArray(msg.stdinLines) ? [...msg.stdinLines] : [];
      const filesJson = JSON.stringify(msg.files || {});
      const entryFile = msg.entryFile || 'main.lx';
      const debug = msg.debug !== false;
      const resultJson = runtime.run_workspace(filesJson, entryFile, debug);
      self.postMessage({ type: 'run_done', result: JSON.parse(resultJson) });
      return;
    }

    if (msg.type === 'repl_eval') {
      preloadedStdin = Array.isArray(msg.stdinLines) ? [...msg.stdinLines] : [];
      const filesJson = msg.files ? JSON.stringify(msg.files) : null;
      const resultJson = runtime.repl_eval(String(msg.line || ''), msg.debug !== false, filesJson);
      self.postMessage({ type: 'repl_done', result: JSON.parse(resultJson) });
      return;
    }

    if (msg.type === 'repl_reset') {
      const resultJson = runtime.repl_reset(msg.debug !== false);
      self.postMessage({ type: 'repl_done', result: JSON.parse(resultJson), reset: true });
    }
  } catch (err) {
    self.postMessage({
      type: 'fatal',
      message: err && err.message ? err.message : String(err),
    });
  }
};
