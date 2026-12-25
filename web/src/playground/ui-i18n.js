/* Lustyx Web Playground — UI Localization Strings & Helpers */
(function (global) {
  'use strict';

  const THEME_STORAGE_KEY = 'lustyx-theme';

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
        'Lustyx (.lx) 대화형 REPL — 변수와 함수가 세션 동안 유지됩니다. 도움말은 help, 초기화는 reset, Shift+Enter로 줄바꿈하며, 열린 블록({ ... })은 자동으로 이어 입력(... )됩니다(Esc 취소).',
      repl_output_aria: 'REPL 출력',
      repl_aria: 'REPL 명령 입력 (포커스 이동: Esc 후 Tab 또는 Ctrl+M)',
      repl_placeholder: '예: touch x = 21  (Shift+Enter로 줄바꿈)',
      repl_placeholder_cont: '이어서 입력... 블록을 닫아 실행 · Esc로 취소',
      btn_cancel_multiline: '입력 취소 (Esc)',
      btn_repl_append: '줄 추가',
      repl_hint_normal: 'Enter 실행 · Shift+Enter 줄바꿈 · Tab 들여쓰기 · Ctrl+M 포커스 이동 · ↑↓ 기록',
      repl_hint_cont: '닫는 기호 후 Enter 실행 · Shift+Enter 줄바꿈 · Tab 들여쓰기 · Ctrl+M 포커스 이동 · Esc 취소',
      repl_hint_tab_focus: 'Tab 포커스 이동 켜짐 (Ctrl+M으로 들여쓰기 복귀)',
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
      prestdin_summary: 'Preloaded stdin buffer — for automated input or when live input is unavailable',
      prestdin_aria: 'Preloaded stdin buffer',
      prestdin_placeholder: 'Enter line-by-line values to feed into swallow() calls.',
      repl_welcome:
        'Lustyx (.lx) Interactive REPL — variables and functions persist across commands. Type help or reset, press Shift+Enter for a newline; unclosed blocks ({ ... }) auto-continue (... ) and can be cancelled with Esc.',
      repl_output_aria: 'REPL output',
      repl_aria: 'REPL command input (Move focus: Esc then Tab or Ctrl+M)',
      repl_placeholder: 'e.g. touch x = 21  (Shift+Enter for newline)',
      repl_placeholder_cont: 'Continue typing... close block to run · Esc to cancel',
      btn_cancel_multiline: 'Cancel (Esc)',
      btn_repl_append: 'Add line',
      repl_hint_normal: 'Enter run · Shift+Enter newline · Tab indent · Ctrl+M focus mode · ↑↓ history',
      repl_hint_cont: 'Close delimiter & Enter · Shift+Enter newline · Tab indent · Ctrl+M focus mode · Esc cancel',
      repl_hint_tab_focus: 'Tab focus mode ON (Ctrl+M to return to indent)',
      inspector_note:
        'In the browser (Pyodide WASM), <code>partner</code> and <code>orgy</code> run via a single-threaded deferred fallback instead of OS threads. ' +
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

  function normalizeLang(lang) {
    return String(lang || '').trim().toLowerCase() === 'en' ? 'en' : 'ko';
  }

  function tr(ko, en) {
    return global.LustyxUiLang === 'en' ? en : ko;
  }

  global.LustyxPgI18n = {
    THEME_STORAGE_KEY,
    LANG_STORAGE_KEY,
    UI_STRINGS,
    EXAMPLE_NOTES_EN,
    normalizeLang,
    resolveInitialLang,
    tr,
  };
})(typeof window !== 'undefined' ? window : globalThis);
