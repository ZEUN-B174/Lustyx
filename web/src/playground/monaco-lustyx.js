/* Monaco Editor + Alili Dark Theme + lustyx-vscode analyzer.js integration */
(function (global) {
  'use strict';

  function uiLang() {
    return global.LustyxUiLang === 'en' ? 'en' : 'ko';
  }

  function t(ko, en) {
    return uiLang() === 'en' ? en : ko;
  }

  const MONACO_CDN = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs';
  const LANG_ID = 'lustyx';
  const THEME_ID = 'alili-dark';
  const THEME_LIGHT_ID = 'alili-light';

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.crossOrigin = 'anonymous';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(t(`스크립트 로드 실패: ${src}`, `Failed to load script: ${src}`)));
      document.head.appendChild(s);
    });
  }

  function loadMonaco() {
    if (global.monaco && global.monaco.editor) {
      return Promise.resolve(global.monaco);
    }

    // Same-origin blob worker shim so Monaco works cleanly under COOP/COEP
    global.MonacoEnvironment = {
      getWorkerUrl: function () {
        const proxy = `
          self.MonacoEnvironment = { baseUrl: '${MONACO_CDN.replace(/\/vs$/, '/')}' };
          importScripts('${MONACO_CDN}/base/worker/workerMain.js');
        `;
        return URL.createObjectURL(new Blob([proxy], { type: 'application/javascript' }));
      },
    };

    return loadScript(`${MONACO_CDN}/loader.js`).then(
      () =>
        new Promise((resolve, reject) => {
          if (typeof global.require !== 'function') {
            reject(new Error(t('Monaco AMD loader 초기화 실패', 'Failed to initialize Monaco AMD loader')));
            return;
          }
          global.require.config({ paths: { vs: MONACO_CDN } });
          global.require(
            ['vs/editor/editor.main'],
            () => resolve(global.monaco),
            (err) => reject(err)
          );
        })
    );
  }

  function registerAliliTheme(monaco) {
    monaco.editor.defineTheme(THEME_ID, {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: '', foreground: 'EAE1EE', background: '151118' },
        { token: 'comment', foreground: '9686A6', fontStyle: 'italic' },
        { token: 'string', foreground: 'F2B880' },
        { token: 'string.escape', foreground: 'FF7AA2' },
        { token: 'delimiter.interpolation', foreground: 'FF4D8D', fontStyle: 'bold' },
        { token: 'number', foreground: 'D7A1F9' },
        { token: 'constant.language', foreground: 'FF5C8A', fontStyle: 'bold' },
        { token: 'keyword.structure', foreground: 'FF3B7F', fontStyle: 'bold' },
        { token: 'keyword.flow', foreground: 'E95C9E' },
        { token: 'keyword.decl', foreground: 'C77DFF' },
        { token: 'keyword.modifier', foreground: 'A970FF', fontStyle: 'italic' },
        { token: 'keyword.operator', foreground: 'E95C9E' },
        { token: 'decorator', foreground: 'FFD166', fontStyle: 'bold' },
        { token: 'type', foreground: '6EE7B7', fontStyle: 'bold' },
        { token: 'variable.self', foreground: 'FF85A1', fontStyle: 'italic' },
        { token: 'support.io', foreground: '7CC6FE' },
        { token: 'support.method', foreground: '7CC6FE' },
        { token: 'support.magic', foreground: '56CFE1', fontStyle: 'bold' },
        { token: 'entity.function', foreground: '7CC6FE' },
        { token: 'operator', foreground: 'EAE1EE' },
      ],
      colors: {
        'editor.background': '#151118',
        'editor.foreground': '#EAE1EE',
        'editorCursor.foreground': '#FF4D8D',
        'editor.lineHighlightBackground': '#211A27',
        'editor.selectionBackground': '#4A2545',
        'editor.inactiveSelectionBackground': '#351D38',
        'editorLineNumber.foreground': '#9080A0',
        'editorLineNumber.activeForeground': '#E087B5',
        'editorIndentGuide.background1': '#251C2D',
        'editorIndentGuide.activeBackground1': '#4A2545',
        'editorWidget.background': '#17121C',
        'editorWidget.border': '#3B2C42',
        'editorSuggestWidget.background': '#17121C',
        'editorSuggestWidget.border': '#3B2C42',
        'editorSuggestWidget.selectedBackground': '#331D30',
        'editorHoverWidget.background': '#17121C',
        'editorHoverWidget.border': '#3B2C42',
        'editorBracketMatch.background': '#4A254580',
        'editorBracketMatch.border': '#FF4D8D',
      },
    });

    monaco.editor.defineTheme(THEME_LIGHT_ID, {
      base: 'vs',
      inherit: true,
      rules: [
        { token: '', foreground: '1F1726', background: 'FAF7FC' },
        { token: 'comment', foreground: '6D5F7A', fontStyle: 'italic' },
        { token: 'string', foreground: '0F766E' },
        { token: 'string.escape', foreground: 'B51756' },
        { token: 'delimiter.interpolation', foreground: 'C2185B', fontStyle: 'bold' },
        { token: 'number', foreground: '6D28D9' },
        { token: 'constant.language', foreground: 'BE123C', fontStyle: 'bold' },
        { token: 'keyword.structure', foreground: 'B51756', fontStyle: 'bold' },
        { token: 'keyword.flow', foreground: 'C2185B' },
        { token: 'keyword.decl', foreground: '7C3AED' },
        { token: 'keyword.modifier', foreground: '6D28D9', fontStyle: 'italic' },
        { token: 'keyword.operator', foreground: 'C2185B' },
        { token: 'decorator', foreground: '9A5506', fontStyle: 'bold' },
        { token: 'type', foreground: '0F766E', fontStyle: 'bold' },
        { token: 'variable.self', foreground: 'BE123C', fontStyle: 'italic' },
        { token: 'support.io', foreground: '1D4ED8' },
        { token: 'support.method', foreground: '1D4ED8' },
        { token: 'support.magic', foreground: '0E7490', fontStyle: 'bold' },
        { token: 'entity.function', foreground: '1D4ED8' },
        { token: 'operator', foreground: '1F1726' },
      ],
      colors: {
        'editor.background': '#FAF7FC',
        'editor.foreground': '#1F1726',
        'editorCursor.foreground': '#C2185B',
        'editor.lineHighlightBackground': '#F1EAF7',
        'editor.selectionBackground': '#F3CFE0',
        'editor.inactiveSelectionBackground': '#EAE0F2',
        'editorLineNumber.foreground': '#7D6D8C',
        'editorLineNumber.activeForeground': '#B51756',
        'editorIndentGuide.background1': '#E7DCEF',
        'editorIndentGuide.activeBackground1': '#C9B5DA',
        'editorWidget.background': '#FFFFFF',
        'editorWidget.border': '#D8CBE3',
        'editorSuggestWidget.background': '#FFFFFF',
        'editorSuggestWidget.border': '#D8CBE3',
        'editorSuggestWidget.selectedBackground': '#F3E5F0',
        'editorHoverWidget.background': '#FFFFFF',
        'editorHoverWidget.border': '#D8CBE3',
        'editorBracketMatch.background': '#F3CFE099',
        'editorBracketMatch.border': '#C2185B',
      },
    });
  }

  function registerLustyxLanguage(monaco) {
    if (monaco.languages.getLanguages().some((l) => l.id === LANG_ID)) {
      return;
    }

    monaco.languages.register({
      id: LANG_ID,
      extensions: ['.lx'],
      aliases: ['Lustyx', 'lustyx', 'lx'],
    });

    monaco.languages.setLanguageConfiguration(LANG_ID, {
      comments: {
        lineComment: '//',
        blockComment: ['/*', '*/'],
      },
      brackets: [
        ['{', '}'],
        ['[', ']'],
        ['(', ')'],
      ],
      autoClosingPairs: [
        { open: '{', close: '}' },
        { open: '[', close: ']' },
        { open: '(', close: ')' },
        { open: '"', close: '"', notIn: ['string', 'comment'] },
        { open: "'", close: "'", notIn: ['string', 'comment'] },
        { open: 'm"', close: '"', notIn: ['string', 'comment'] },
        { open: "m'", close: "'", notIn: ['string', 'comment'] },
        { open: 'r"', close: '"', notIn: ['string', 'comment'] },
        { open: "r'", close: "'", notIn: ['string', 'comment'] },
        { open: 'R"', close: '"', notIn: ['string', 'comment'] },
        { open: "R'", close: "'", notIn: ['string', 'comment'] },
      ],
      surroundingPairs: [
        { open: '{', close: '}' },
        { open: '[', close: ']' },
        { open: '(', close: ')' },
        { open: '"', close: '"' },
        { open: "'", close: "'" },
      ],
      indentationRules: {
        increaseIndentPattern: /^.*\{[^}"']*$/,
        decreaseIndentPattern: /^\s*\}/,
      },
    });

    monaco.languages.setMonarchTokensProvider(LANG_ID, {
      defaultToken: '',
      structKeywords: ['foreplay', 'aftercare', 'from', 'invite'],
      flowKeywords: [
        'probe', 'deny', 'tease', 'rough', 'fantasy', 'scene', 'thrust', 'caress', 'in',
        'edging', 'till', 'all_the_way', 'pace', 'deeper', 'safeword', 'climax',
        'beg', 'punish', 'soothe', 'spank', 'as',
      ],
      declKeywords: ['touch', 'chastity', 'pose', 'position', 'one_night', 'role', 'contract'],
      modifierKeywords: ['dom', 'sub', 'submits_to', 'obey', 'freeuse', 'exposed', 'intimate', 'locked'],
      opKeywords: ['and', 'or', 'not', 'roleplay_as', 'fits', 'harder', 'gentler'],
      constants: ['hard', 'soft', 'dry'],
      selfVars: ['self', 'master'],
      ioBuiltins: ['moan', 'whimper', 'whisper', 'swallow', 'refractory', 'taste', 'harem', 'swear'],
      concurrencyBuiltins: ['cuffs', 'partner', 'orgy'],
      types: [
        'Dry', 'Bool', 'Number', 'String', 'List', 'Dict', 'Harem',
        'Position', 'Role', 'Contract', 'Scar', 'Module',
        'Cuffs', 'Partner', 'Orgy', 'Type', 'ErrorType',
        'LustError', 'LustSyntaxError', 'LustRuntimeError', 'LustNameError', 'LustTypeError',
        'TabooKeyError', 'TooDeepError', 'OverstimulatedError', 'RangeLimitError',
        'DryCollectionError', 'DryPullOutError', 'HardLimitError', 'ChastityViolationError',
        'CollarViolationError', 'PrematureClimaxError', 'IgnoredSafewordError',
        'TangledBondageError', 'SpankError', 'BoundaryViolationError',
        'ContractBreachError', 'DisobedienceError', 'ModuleInviteError',
        'CircularInviteError', 'BlindfoldedError', 'PillowtalkError', 'SwearError',
      ],
      magicMethods: ['init', 'moan_as'],
      knownMethods: [
        'slide_in', 'slip_in', 'pull_out', 'banish', 'cleanse', 'tame', 'flip',
        'dress_up', 'seduce', 'melt_into', 'stroke', 'holds', 'spot', 'lace',
        'peel', 'hold_back', 'depth', 'collar', 'uncollar', 'is_collared', 'mirror',
        'unfasten', 'kinks', 'desires', 'pairs', 'peek', 'entangle', 'absorb',
        'claim', 'release', 'lineup', 'overlap', 'exclude', 'clash', 'bows_to', 'dominates',
        'scream', 'purr', 'undress', 'tear', 'swap',
        'leads_with', 'trails_with', 'muffle', 'pant',
        'is_active', 'is_satisfied', 'is_ruined',
        'tie_up', 'untie', 'dispatch', 'finish',
      ],
      tokenizer: {
        root: [
          { include: '@whitespace' },
          [/@[A-Za-z_]\w*/, 'decorator'],
          [/m"/, { token: 'string', next: '@moanDouble' }],
          [/m'/, { token: 'string', next: '@moanSingle' }],
          [/[rR]"/, { token: 'string', next: '@rawDouble' }],
          [/[rR]'/, { token: 'string', next: '@rawSingle' }],
          [/"/, { token: 'string', next: '@stringDouble' }],
          [/'/, { token: 'string', next: '@stringSingle' }],
          [/0[xX][0-9a-fA-F_]+/, 'number'],
          [/0[bB][01_]+/, 'number'],
          [/0[oO][0-7_]+/, 'number'],
          [/\d[\d_]*(\.\d[\d_]*)?([eE][+-]?\d[\d_]*)?/, 'number'],
          [/\b(role)(\s+)([A-Za-z_]\w*)/, ['keyword.decl', '', 'type']],
          [/\b(contract)(\s+)([A-Za-z_]\w*)/, ['keyword.decl', '', 'type']],
          [/\b(sub)(\s+)([A-Za-z_]\w*)/, ['keyword.modifier', '', 'type']],
          [/\b(pose|position)(\s+)(init|moan_as)\b/, ['keyword.decl', '', 'support.magic']],
          [/\b(pose|position)(\s+)([A-Za-z_]\w*)/, ['keyword.decl', '', 'entity.function']],
          [
            /(\.)([A-Za-z_]\w*)/,
            [
              'delimiter',
              {
                cases: {
                  '@knownMethods': 'support.method',
                  '@magicMethods': 'support.magic',
                  '@default': 'entity.function',
                },
              },
            ],
          ],
          [
            /[A-Za-z_]\w*/,
            {
              cases: {
                '@structKeywords': 'keyword.structure',
                '@flowKeywords': 'keyword.flow',
                '@declKeywords': 'keyword.decl',
                '@modifierKeywords': 'keyword.modifier',
                '@opKeywords': 'keyword.operator',
                '@constants': 'constant.language',
                '@selfVars': 'variable.self',
                '@ioBuiltins': 'support.io',
                '@concurrencyBuiltins': 'support.method',
                '@types': 'type',
                '@magicMethods': 'support.magic',
                '@default': 'identifier',
              },
            },
          ],
          [/\*\*=|~\/=|<<=|>>=|->|==|!=|<=|>=|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|\*\*|~\/|<<|>>/, 'operator'],
          [/[+\-*/%&|^~<>=?!]/, 'operator'],
          [/[{}()\[\],.:;]/, 'delimiter'],
        ],
        whitespace: [
          [/[ \t\r\n]+/, ''],
          [/\/\/.*$/, 'comment'],
          [/\/\*/, 'comment', '@blockComment'],
        ],
        blockComment: [
          [/[^\/*]+/, 'comment'],
          [/\*\//, 'comment', '@pop'],
          [/[\/*]/, 'comment'],
        ],
        stringDouble: [
          [/\\(?:[ntr"'\\0]|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4})/, 'string.escape'],
          [/[^\\"]+/, 'string'],
          [/"/, 'string', '@pop'],
        ],
        stringSingle: [
          [/\\(?:[ntr"'\\0]|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4})/, 'string.escape'],
          [/[^\\']+/, 'string'],
          [/'/, 'string', '@pop'],
        ],
        rawDouble: [
          [/\\./, 'string'],
          [/[^\\"]+/, 'string'],
          [/"/, 'string', '@pop'],
        ],
        rawSingle: [
          [/\\./, 'string'],
          [/[^\\']+/, 'string'],
          [/'/, 'string', '@pop'],
        ],
        moanDouble: [
          [/\{\{|\}\}/, 'string.escape'],
          [/\\(?:[ntr"'\\0]|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4})/, 'string.escape'],
          [/\{/, { token: 'delimiter.interpolation', next: '@interpExpr' }],
          [/[^\\"{}]+/, 'string'],
          [/"/, 'string', '@pop'],
        ],
        moanSingle: [
          [/\{\{|\}\}/, 'string.escape'],
          [/\\(?:[ntr"'\\0]|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4})/, 'string.escape'],
          [/\{/, { token: 'delimiter.interpolation', next: '@interpExpr' }],
          [/[^\\'{}]+/, 'string'],
          [/'/, 'string', '@pop'],
        ],
        interpExpr: [
          [/\}/, { token: 'delimiter.interpolation', next: '@pop' }],
          [/\{/, { token: 'delimiter', next: '@interpNestedBrace' }],
          { include: '@root' },
        ],
        interpNestedBrace: [
          [/\}/, { token: 'delimiter', next: '@pop' }],
          [/\{/, { token: 'delimiter', next: '@interpNestedBrace' }],
          { include: '@root' },
        ],
      },
    });
  }

  function toMonacoRange(monaco, lineIndex, startOffset, endOffset) {
    const start = lineIndex.positionAt(startOffset);
    const end = lineIndex.positionAt(endOffset);
    return new monaco.Range(start.line + 1, start.character + 1, end.line + 1, end.character + 1);
  }

  function buildDocMarkdown(headerCode, detail, doc, example) {
    const parts = [];
    if (headerCode) {
      parts.push('```lustyx\n' + headerCode + '\n```');
    }
    if (detail) {
      parts.push('**' + detail + '**');
    }
    if (doc) {
      parts.push(doc);
    }
    if (example) {
      parts.push('---\n```lustyx\n' + example + '\n```');
    }
    return parts.join('\n\n');
  }

  function registerLanguageIntelligence(monaco) {
    const Lang = global.LustyxLang;
    if (!Lang) return;

    const analysisCache = new WeakMap();
    function getInfo(model) {
      const version = model.getVersionId();
      const lang = uiLang();
      const cached = analysisCache.get(model);
      if (cached && cached.version === version && cached.lang === lang) {
        return cached.info;
      }
      const info = Lang.analyzeDocument(model.getValue());
      analysisCache.set(model, { version, lang, info });
      return info;
    }

    // 1. Completion Provider
    monaco.languages.registerCompletionItemProvider(LANG_ID, {
      triggerCharacters: ['.', '@', '"', "'"],
      provideCompletionItems: function (model, position) {
        const text = model.getValue();
        const offset = model.getOffsetAt(position);
        const info = getInfo(model);
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        const lineText = model.getLineContent(position.lineNumber);
        const linePrefix = lineText.slice(0, position.column - 1);
        const afterCursor = lineText.slice(position.column - 1);
        const hasOpenParen = /^\s*\(/.test(afterCursor);
        const callableInsert = (name) => (hasOpenParen ? name : name + '($0)');

        // Suppress completions inside comments
        if (Lang.isOffsetInComment(info.commentRanges, offset)) {
          return { suggestions: [] };
        }

        // Inside string literal (outside moan-string interpolation): only allow module paths for invite/from
        if (Lang.isOffsetInString(info.stringRanges, offset)) {
          const strMatch = linePrefix.match(/\b(?:invite|from)\s+["']([^"']*)$/);
          if (strMatch) {
            const modRange = {
              startLineNumber: position.lineNumber,
              endLineNumber: position.lineNumber,
              startColumn: position.column - strMatch[1].length,
              endColumn: position.column,
            };
            return {
              suggestions: Object.entries(Lang.STDLIB).map(([modPath, spec]) => ({
                label: modPath,
                kind: monaco.languages.CompletionItemKind.Module,
                detail: t(`표준 모듈 (기본 별칭: ${spec.defaultAlias})`, `Standard module (default alias: ${spec.defaultAlias})`),
                documentation: { value: spec.doc },
                insertText: modPath,
                range: modRange,
              })),
            };
          }
          return { suggestions: [] };
        }

        // Decorator completion after '@'
        if (/@[A-Za-z_]*$/.test(linePrefix)) {
          return {
            suggestions: Object.values(Lang.DECORATORS).map((d) => ({
              label: d.label,
              kind: monaco.languages.CompletionItemKind.Event,
              detail: d.detail,
              documentation: { value: buildDocMarkdown('@' + d.label, d.detail, d.doc, d.example) },
              insertText: d.label,
              range,
            })),
          };
        }

        // Type completion after as / roleplay_as / fits
        const isInsideAliasParens = (masked, curOffset) => {
          let pDepth = 0;
          for (let k = curOffset - 1; k >= 0; k--) {
            const ch = masked[k];
            if (ch === ')') pDepth++;
            else if (ch === '(') {
              if (pDepth > 0) {
                pDepth--;
              } else {
                const head = masked.slice(Math.max(0, k - 32), k);
                return /\b(invite|punish)\s*$/.test(head);
              }
            } else if ((ch === '{' || ch === '}' || ch === ';') && pDepth === 0) {
              return false;
            }
          }
          return false;
        };
        const isAsCast =
          /\bas\s+[A-Za-z_]*$/.test(linePrefix) &&
          !/\b(invite|punish)\b/.test(linePrefix) &&
          !isInsideAliasParens(info.masked, offset);
        if (isAsCast || /\b(roleplay_as|fits)\s+[A-Za-z_]*$/.test(linePrefix)) {
          const isCast = isAsCast || /\broleplay_as\s+[A-Za-z_]*$/.test(linePrefix);
          const typeMap = isCast ? Lang.CAST_TYPES : Lang.FITS_TYPES;
          const items = Object.values(typeMap).map((t) => ({
            label: t.label,
            kind: monaco.languages.CompletionItemKind.TypeParameter,
            detail: t.detail,
            documentation: { value: buildDocMarkdown(t.label, t.detail, t.doc) },
            insertText: t.label,
            range,
          }));
          if (!isCast) {
            if (Lang.ERROR_TYPES) {
              for (const e of Object.values(Lang.ERROR_TYPES).filter((x) => x.catchable)) {
                items.push({
                  label: e.label,
                  kind: monaco.languages.CompletionItemKind.Class,
                  detail: e.parent ? `${e.detail} (< ${e.parent})` : e.detail,
                  documentation: { value: buildDocMarkdown(e.parent ? `${e.label} < ${e.parent}` : e.label, e.detail, e.doc) },
                  insertText: e.label,
                  range,
                });
              }
            }
            for (const r of info.roles.values()) {
              items.push({
                label: r.name,
                kind: monaco.languages.CompletionItemKind.Class,
                detail: r.isDom ? 'dom role' : 'role',
                insertText: r.name,
                range,
              });
            }
            for (const c of info.contracts.values()) {
              items.push({
                label: c.name,
                kind: monaco.languages.CompletionItemKind.Interface,
                detail: 'contract',
                insertText: c.name,
                range,
              });
            }
          }
          return { suggestions: items };
        }

        // Runtime exception type completion inside punish (...)
        if (
          Lang.ERROR_TYPES &&
          /\bpunish\s*\(\s*(?:[A-Za-z_][A-Za-z0-9_]*\s*,\s*)*[A-Za-z0-9_]*$/.test(linePrefix)
        ) {
          return {
            suggestions: Object.values(Lang.ERROR_TYPES)
              .filter((e) => e.catchable)
              .map((e) => ({
                label: e.label,
                kind: monaco.languages.CompletionItemKind.Class,
                detail: e.parent ? `${e.detail} (< ${e.parent})` : e.detail,
                documentation: {
                  value: buildDocMarkdown(
                    e.parent ? `${e.label} < ${e.parent}` : e.label,
                    e.detail,
                    e.doc
                  ),
                },
                insertText: e.label,
                sortText: '0_' + e.label,
                range,
              })),
          };
        }

        // Member completion after '.'
        const dotMatch = linePrefix.match(/\.([A-Za-z0-9_]*)$/);
        if (dotMatch) {
          const dotOffset = offset - dotMatch[0].length;
          const receiverExpr = Lang.extractReceiverExpression(text, info.masked, dotOffset);
          const inferredType = Lang.inferExpressionType(receiverExpr, info, dotOffset);
          const suggestions = [];
          const seen = new Set();

          const pushMethod = (m, sortPrefix) => {
            if (seen.has(m.label)) return;
            seen.add(m.label);
            suggestions.push({
              label: m.label,
              kind: m.isProperty
                ? monaco.languages.CompletionItemKind.Property
                : monaco.languages.CompletionItemKind.Method,
              detail: m.signature || m.detail,
              documentation: { value: buildDocMarkdown(m.signature, m.detail, m.doc, m.example) },
              insertText: m.isProperty ? m.label : callableInsert(m.label),
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              sortText: sortPrefix + m.label,
              range,
            });
          };

          if (inferredType && Lang.METHODS_BY_TYPE[inferredType]) {
            for (const m of Lang.METHODS_BY_TYPE[inferredType]) {
              pushMethod(m, '0_');
            }
          } else if (inferredType && inferredType.startsWith('module:')) {
            const modPath = inferredType.slice('module:'.length);
            const stdMod = Lang.STDLIB[modPath];
            if (stdMod) {
              for (const m of stdMod.members) {
                pushMethod(m, '0_');
              }
            }
          } else if (
            inferredType &&
            (inferredType.startsWith('role:') ||
              inferredType.startsWith('role-static:') ||
              inferredType.startsWith('master:'))
          ) {
            const prefix = inferredType.slice(0, inferredType.indexOf(':'));
            const roleName = inferredType.slice(prefix.length + 1);
            const accessMode =
              prefix === 'role-static'
                ? 'static'
                : prefix === 'master'
                  ? 'master'
                  : receiverExpr === 'self'
                    ? 'self'
                    : 'external';
            const encCompRole = info.roles.find((r) => offset >= r.start && offset <= r.end);
            const members = Lang.getRoleMembers(info, roleName, accessMode, encCompRole ? encCompRole.name : null);
            for (const f of members.fields) {
              if (seen.has(f.name)) continue;
              seen.add(f.name);
              const fieldKw = f.isConst ? 'chastity' : 'touch';
              suggestions.push({
                label: f.name,
                kind: f.isConst
                  ? monaco.languages.CompletionItemKind.Constant
                  : monaco.languages.CompletionItemKind.Field,
                detail: `${f.visibility}${f.isStatic ? ' freeuse' : ''} ${fieldKw}${f.inferredType ? ': ' + f.inferredType : ''}`,
                insertText: f.name,
                sortText: '0_' + f.name,
                range,
              });
            }
            for (const m of members.methods) {
              if (m.name === 'init' && accessMode !== 'master') continue;
              if (seen.has(m.name)) continue;
              seen.add(m.name);
              suggestions.push({
                label: m.name,
                kind: monaco.languages.CompletionItemKind.Method,
                detail: `${m.visibility}${m.isStatic ? ' freeuse' : ''} pose ${m.name}(${(m.params || []).join(', ')})`,
                insertText: callableInsert(m.name),
                insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                sortText: '0_' + m.name,
                range,
              });
            }
          } else {
            for (const methods of Object.values(Lang.METHODS_BY_TYPE)) {
              for (const m of methods) {
                pushMethod(m, '2_');
              }
            }
          }
          return { suggestions };
        }

        // General completion: suppress when naming a new declaration
        if (Lang.isDeclarationNamePosition(linePrefix)) {
          return { suggestions: [] };
        }

        // General completion: keywords, builtins, local symbols
        const suggestions = [];
        const seen = new Set();

        for (const kw of Object.values(Lang.KEYWORDS)) {
          if (kw.deprecated) continue;
          seen.add(kw.label);
          const item = {
            label: kw.label,
            kind: monaco.languages.CompletionItemKind.Keyword,
            detail: `[${kw.category}] ${kw.detail}`,
            documentation: { value: buildDocMarkdown(kw.label, kw.detail, kw.doc, kw.example) },
            insertText: kw.label,
            sortText: '1_' + kw.label,
            range,
          };
          suggestions.push(item);
        }

        for (const bi of Object.values(Lang.BUILTINS)) {
          seen.add(bi.label);
          suggestions.push({
            label: bi.label,
            kind: monaco.languages.CompletionItemKind.Function,
            detail: bi.signature,
            documentation: { value: buildDocMarkdown(bi.signature, bi.detail, bi.doc, bi.example) },
            insertText: callableInsert(bi.label),
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            sortText: '0_' + bi.label,
            range,
          });
        }

        for (const imp of info.imports) {
          if (!imp.alias || seen.has(imp.alias)) continue;
          seen.add(imp.alias);
          const stdMod = Lang.STDLIB[imp.modulePath];
          suggestions.push({
            label: imp.alias,
            kind: monaco.languages.CompletionItemKind.Module,
            detail: t(`모듈 "${imp.modulePath}"`, `Module "${imp.modulePath}"`),
            documentation: stdMod
              ? { value: stdMod.doc }
              : { value: t(`외부 모듈 \`"${imp.modulePath}"\``, `External module \`"${imp.modulePath}"\``) },
            insertText: imp.alias,
            sortText: '0_' + imp.alias,
            range,
          });
        }

        for (const fn of info.functions) {
          if (!fn.isTopLevel && (fn.start > offset || offset < fn.scopeStart || offset > fn.scopeEnd)) continue;
          if (seen.has(fn.name)) continue;
          seen.add(fn.name);
          suggestions.push({
            label: fn.name,
            kind: monaco.languages.CompletionItemKind.Function,
            detail: `pose ${fn.name}(${(fn.params || []).join(', ')})`,
            insertText: callableInsert(fn.name),
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            sortText: '0_' + fn.name,
            range,
          });
        }

        for (const r of info.roles) {
          if (!r.isTopLevel && (r.start > offset || offset < r.scopeStart || offset > r.scopeEnd)) continue;
          if (seen.has(r.name)) continue;
          seen.add(r.name);
          suggestions.push({
            label: r.name,
            kind: monaco.languages.CompletionItemKind.Class,
            detail: `${r.isDom ? 'dom role' : 'role'} ${r.name}`,
            insertText: r.name,
            sortText: '0_' + r.name,
            range,
          });
        }

        for (const c of info.contracts) {
          if (!c.isTopLevel && (c.start > offset || offset < c.scopeStart || offset > c.scopeEnd)) continue;
          if (seen.has(c.name)) continue;
          seen.add(c.name);
          suggestions.push({
            label: c.name,
            kind: monaco.languages.CompletionItemKind.Interface,
            detail: `contract ${c.name}`,
            insertText: c.name,
            sortText: '0_' + c.name,
            range,
          });
        }

        if (Lang.CAST_TYPES) {
          for (const ct of Object.values(Lang.CAST_TYPES)) {
            if (seen.has(ct.label)) continue;
            seen.add(ct.label);
            suggestions.push({
              label: ct.label,
              kind: monaco.languages.CompletionItemKind.TypeParameter,
              detail: ct.detail,
              documentation: { value: buildDocMarkdown(ct.label, ct.detail, ct.doc) },
              insertText: ct.label,
              sortText: '1_' + ct.label,
              range,
            });
          }
        }

        const encGenRole = info.roles.find((r) => offset >= r.start && offset <= r.end);
        if (encGenRole && Lang.SPECIAL_VARS) {
          for (const svName of ['self', 'master']) {
            if (seen.has(svName) || !Lang.SPECIAL_VARS[svName]) continue;
            const sv = Lang.SPECIAL_VARS[svName];
            seen.add(svName);
            suggestions.push({
              label: svName,
              kind: monaco.languages.CompletionItemKind.Variable,
              detail: sv.detail,
              documentation: { value: buildDocMarkdown(sv.label, sv.detail, sv.doc) },
              insertText: svName,
              sortText: '0_' + svName,
              range,
            });
          }
        }

        for (const v of info.variables) {
          if (v.start > offset || offset < v.scopeStart || offset > v.scopeEnd || seen.has(v.name)) continue;
          seen.add(v.name);
          const varKw = v.isConst ? 'chastity' : 'touch';
          suggestions.push({
            label: v.name,
            kind: v.isConst
              ? monaco.languages.CompletionItemKind.Constant
              : monaco.languages.CompletionItemKind.Variable,
            detail: `${varKw}${v.inferredType ? ': ' + v.inferredType : ''}`,
            insertText: v.name,
            sortText: '0_' + v.name,
            range,
          });
        }

        return { suggestions };
      },
    });

    // 2. Hover Provider
    monaco.languages.registerHoverProvider(LANG_ID, {
      provideHover: function (model, position) {
        const info = getInfo(model);
        const offset = model.getOffsetAt(position);
        if (Lang.isOffsetInComment(info.commentRanges, offset)) {
          return null;
        }
        const impHover = info.imports.find((im) => offset >= im.pathStart && offset <= im.pathEnd);
        if (impHover) {
          const std = Lang.STDLIB[impHover.modulePath];
          if (std) {
            return {
              contents: [
                {
                  value: buildDocMarkdown(
                    `invite "${impHover.modulePath}"${impHover.alias ? ` as ${impHover.alias}` : ''}`,
                    std.doc,
                    t(`제공 심볼 (${std.members.length}종)`, `Exported symbols (${std.members.length})`)
                  ),
                },
              ],
            };
          }
          return null;
        }
        if (Lang.isOffsetInString(info.stringRanges, offset)) {
          return null;
        }
        const wordInfo = model.getWordAtPosition(position);
        if (!wordInfo) return null;
        const word = wordInfo.word;
        const lineText = model.getLineContent(position.lineNumber);
        const charBefore = wordInfo.startColumn > 1 ? lineText[wordInfo.startColumn - 2] : '';

        if (charBefore === '@' && Lang.DECORATORS[word]) {
          const d = Lang.DECORATORS[word];
          return {
            contents: [{ value: buildDocMarkdown('@' + d.label, d.detail, d.doc, d.example) }],
          };
        }

        if (charBefore === '.') {
          const text = model.getValue();
          const dotOffset = model.getOffsetAt({
            lineNumber: position.lineNumber,
            column: wordInfo.startColumn - 1,
          });
          const receiverExpr = Lang.extractReceiverExpression(text, info.masked, dotOffset);
          const inferredType = Lang.inferExpressionType(receiverExpr, info, dotOffset);
          if (inferredType && Lang.METHODS_BY_TYPE[inferredType]) {
            const match = Lang.METHODS_BY_TYPE[inferredType].find((m) => m.label === word);
            if (match) {
              return {
                contents: [
                  { value: buildDocMarkdown(match.signature, match.detail, match.doc, match.example) },
                ],
              };
            }
          }
          if (inferredType && inferredType.startsWith('module:')) {
            const std = Lang.STDLIB[inferredType.slice('module:'.length)];
            const match = std && std.members.find((m) => m.label === word);
            if (match) {
              return {
                contents: [
                  { value: buildDocMarkdown(match.signature, match.detail, match.doc, match.example) },
                ],
              };
            }
          }
          if (
            inferredType &&
            (inferredType.startsWith('role:') ||
              inferredType.startsWith('role-static:') ||
              inferredType.startsWith('master:'))
          ) {
            const prefix = inferredType.slice(0, inferredType.indexOf(':'));
            const roleName = inferredType.slice(prefix.length + 1);
            const accessMode =
              prefix === 'role-static'
                ? 'static'
                : prefix === 'master'
                  ? 'master'
                  : receiverExpr === 'self'
                    ? 'self'
                    : 'external';
            const encHoverRole = info.roles.find((r) => dotOffset >= r.start && dotOffset <= r.end);
            const members = Lang.getRoleMembers(info, roleName, accessMode, encHoverRole ? encHoverRole.name : null);
            const mMatch = members.methods.find((m) => m.name === word);
            if (mMatch) {
              const sig = `${mMatch.visibility}${mMatch.isStatic ? ' freeuse' : ''} pose ${mMatch.name}(${(mMatch.params || []).join(', ')})`;
              return { contents: [{ value: buildDocMarkdown(sig, t(`${mMatch.declaredIn} 메서드`, `${mMatch.declaredIn} method`), '') }] };
            }
            const fMatch = members.fields.find((f) => f.name === word);
            if (fMatch) {
              const sig = `${fMatch.visibility}${fMatch.isStatic ? ' freeuse' : ''} ${fMatch.isConst ? 'chastity' : 'touch'} ${fMatch.name}`;
              return {
                contents: [
                  { value: buildDocMarkdown(sig, t(`${fMatch.declaredIn} 필드`, `${fMatch.declaredIn} field`) + (fMatch.inferredType ? ' (' + fMatch.inferredType + ')' : ''), '') },
                ],
              };
            }
          }
          const fallback = Lang.ALL_METHODS_BY_NAME.get(word);
          if (fallback && fallback.length > 0) {
            const md = fallback
              .slice(0, 3)
              .map((m) => buildDocMarkdown(m.signature, m.detail, m.doc, m.example))
              .join('\n\n---\n\n');
            return { contents: [{ value: md }] };
          }
        }

        if (Lang.BUILTINS[word]) {
          const b = Lang.BUILTINS[word];
          return {
            contents: [{ value: buildDocMarkdown(b.signature, b.detail, b.doc, b.example) }],
          };
        }
        if (Lang.KEYWORDS[word]) {
          const k = Lang.KEYWORDS[word];
          return {
            contents: [
              { value: buildDocMarkdown(`${k.label}  // ${k.category}`, k.detail, k.doc, k.example) },
            ],
          };
        }
        if (Lang.SPECIAL_VARS && Lang.SPECIAL_VARS[word]) {
          const sv = Lang.SPECIAL_VARS[word];
          return {
            contents: [{ value: buildDocMarkdown(sv.label, sv.detail, sv.doc, sv.example) }],
          };
        }
        if (Lang.FITS_TYPES && Lang.FITS_TYPES[word]) {
          const t = Lang.FITS_TYPES[word];
          return {
            contents: [{ value: buildDocMarkdown(t.label, t.detail, t.doc) }],
          };
        }
        if (Lang.ERROR_TYPES && Lang.ERROR_TYPES[word]) {
          const e = Lang.ERROR_TYPES[word];
          const header = e.parent ? `${e.label} < ${e.parent}` : e.label;
          return {
            contents: [{ value: buildDocMarkdown(header, e.detail, e.doc) }],
          };
        }
        const uImp = info.imports.find((im) => im.alias === word);
        if (uImp) {
          const std = Lang.STDLIB[uImp.modulePath];
          return {
            contents: [
              {
                value: buildDocMarkdown(
                  `invite "${uImp.modulePath}" as ${uImp.alias}`,
                  std ? std.doc : t('외부 모듈 (chastity)', 'External module (chastity)'),
                  ''
                ),
              },
            ],
          };
        }
        const uRole = info.rolesByName.get(word);
        if (uRole) {
          return {
            contents: [
              {
                value: buildDocMarkdown(
                  `${uRole.isDom ? 'dom role' : 'role'} ${uRole.name}${uRole.parentName ? ' sub ' + uRole.parentName : ''}`,
                  uRole.isDom ? t('상속 가능한 부모 클래스', 'Inheritable base class') : t('클래스 (role)', 'Class (role)'),
                  ''
                ),
              },
            ],
          };
        }
        const uContract = info.contractsByName.get(word);
        if (uContract) {
          const sigs = (uContract.methods || []).map((m) => `- \`pose ${m.name}(${(m.params || []).join(', ')})\``).join('\n');
          return {
            contents: [
              {
                value: buildDocMarkdown(`contract ${uContract.name}`, t('계약 인터페이스', 'Contract interface'), sigs),
              },
            ],
          };
        }
        const uFn = Lang.resolveFunctionAt
          ? Lang.resolveFunctionAt(info, word, offset)
          : info.functions.find((f) => f.name === word);
        if (uFn) {
          return {
            contents: [
              {
                value: buildDocMarkdown(`pose ${uFn.name}(${(uFn.params || []).join(', ')})`, t('사용자 정의 함수', 'User-defined function'), ''),
              },
            ],
          };
        }
        const uVar = Lang.resolveVariableAt ? Lang.resolveVariableAt(info, word, offset) : null;
        if (uVar) {
          const kw = uVar.isConst ? 'chastity' : 'touch';
          return {
            contents: [
              {
                value: buildDocMarkdown(
                  `${kw} ${uVar.name}${uVar.inferredType ? ': ' + uVar.inferredType : ''}`,
                  uVar.isConst ? t('상수', 'Constant') : t('변수', 'Variable'),
                  uVar.initExpr ? t(`초기값: \`${uVar.initExpr}\``, `Initial value: \`${uVar.initExpr}\``) : ''
                ),
              },
            ],
          };
        }
        return null;
      },
    });

    // 3. Signature Help Provider
    monaco.languages.registerSignatureHelpProvider(LANG_ID, {
      signatureHelpTriggerCharacters: ['(', ','],
      provideSignatureHelp: function (model, position) {
        const text = model.getValue();
        const offset = model.getOffsetAt(position);
        const info = getInfo(model);
        const ctx = Lang.getCallContext(text, info, offset);
        if (!ctx) return null;

        let spec = null;
        if (!ctx.isMember && Lang.BUILTINS[ctx.calleeName]) {
          spec = Lang.BUILTINS[ctx.calleeName];
        } else if (!ctx.isMember) {
          const userFn = Lang.resolveFunctionAt
            ? Lang.resolveFunctionAt(info, ctx.calleeName, offset)
            : info.functions.find((f) => f.name === ctx.calleeName);
          if (userFn) {
            spec = {
              signature: `pose ${userFn.name}(${(userFn.params || []).join(', ')})`,
              detail: t('사용자 정의 함수', 'User-defined function'),
              params: (userFn.params || []).map((p) => ({ label: p, doc: '' })),
            };
          } else if (info.rolesByName.has(ctx.calleeName)) {
            const initM = Lang.findRoleInit(info, ctx.calleeName);
            if (initM) {
              spec = {
                signature: `${ctx.calleeName}(${(initM.params || []).join(', ')})`,
                detail: t(`${initM.declaredIn}.init 생성자`, `${initM.declaredIn}.init constructor`),
                params: (initM.params || []).map((p) => ({ label: p, doc: '' })),
              };
            } else {
              const autoParams = Lang.getAutoConstructorParams(info, ctx.calleeName);
              spec = {
                signature: `${ctx.calleeName}(${autoParams.map((p) => p.name).join(', ')})`,
                detail: t(`${ctx.calleeName} 자동 생성자`, `${ctx.calleeName} auto-constructor`),
                params: autoParams.map((p) => ({ label: p.name, doc: `${p.declaredIn}.${p.name}` })),
              };
            }
          }
        } else if (ctx.isMember && ctx.receiverType && Lang.METHODS_BY_TYPE[ctx.receiverType]) {
          spec = Lang.METHODS_BY_TYPE[ctx.receiverType].find((m) => m.label === ctx.calleeName);
        } else if (ctx.isMember && ctx.receiverType && ctx.receiverType.startsWith('module:')) {
          const std = Lang.STDLIB[ctx.receiverType.slice('module:'.length)];
          spec = std && std.members.find((m) => m.label === ctx.calleeName);
        } else if (
          ctx.isMember &&
          ctx.receiverType &&
          (ctx.receiverType.startsWith('role:') ||
            ctx.receiverType.startsWith('role-static:') ||
            ctx.receiverType.startsWith('master:'))
        ) {
          const prefix = ctx.receiverType.slice(0, ctx.receiverType.indexOf(':'));
          const roleName = ctx.receiverType.slice(prefix.length + 1);
          const accessMode =
            prefix === 'role-static'
              ? 'static'
              : prefix === 'master'
                ? 'master'
                : ctx.receiverExpr === 'self'
                  ? 'self'
                  : 'external';
          const encSigRole = info.roles.find((r) => offset >= r.start && offset <= r.end);
          const members = Lang.getRoleMembers(info, roleName, accessMode, encSigRole ? encSigRole.name : null);
          const rm = members.methods.find((m) => m.name === ctx.calleeName);
          if (rm) {
            spec = {
              signature: `${rm.visibility}${rm.isStatic ? ' freeuse' : ''} pose ${rm.name}(${(rm.params || []).join(', ')})`,
              detail: t(`${rm.declaredIn} 메서드`, `${rm.declaredIn} method`),
              params: (rm.params || []).map((p) => ({ label: p, doc: '' })),
            };
          }
        }

        if (!spec) return null;
        const params = (spec.params || []).map((p) => ({
          label: p.label,
          documentation: p.doc || '',
        }));
        return {
          value: {
            signatures: [
              {
                label: spec.signature || spec.label,
                documentation: spec.doc || spec.detail || '',
                parameters: params,
              },
            ],
            activeSignature: 0,
            activeParameter: Math.min(ctx.activeParameter, Math.max(0, params.length - 1)),
          },
          dispose: function () {},
        };
      },
    });

    // 4. Quick Fix Code Action Provider
    monaco.languages.registerCodeActionProvider(LANG_ID, {
      provideCodeActions: function (model, range) {
        const info = getInfo(model);
        const actions = [];
        for (const diag of info.diagnostics) {
          if (!diag.quickFix) continue;
          const diagRange = toMonacoRange(monaco, info.lineIndex, diag.start, diag.end);
          if (!range.intersectRanges(diagRange)) continue;
          const qf = diag.quickFix;
          let editRange;
          let text;
          if (typeof qf.insertOffset === 'number') {
            editRange = toMonacoRange(monaco, info.lineIndex, qf.insertOffset, qf.insertOffset);
            text = qf.insertText;
          } else if (typeof qf.replaceStart === 'number') {
            editRange = toMonacoRange(monaco, info.lineIndex, qf.replaceStart, qf.replaceEnd);
            text = qf.replaceText;
          } else {
            continue;
          }
          actions.push({
            title: `Lustyx Quick Fix: ${qf.title}`,
            kind: 'quickfix',
            isPreferred: true,
            edit: {
              edits: [
                {
                  resource: model.uri,
                  textEdit: { range: editRange, text },
                },
              ],
            },
          });
        }
        return { actions, dispose: function () {} };
      },
    });

    return { getInfo };
  }

  async function createLustEditor(container, options) {
    const opts = options || {};
    if (global.LustyxLang && typeof global.LustyxLang.setLang === 'function') {
      global.LustyxLang.setLang(uiLang());
    }
    const onDiagnostics = opts.onDiagnostics || function () {};
    const onRunShortcut = opts.onRunShortcut || function () {};
    const onSaveShortcut = opts.onSaveShortcut || function () {};
    const onCursorChange = opts.onCursorChange || function () {};
    const onChange = opts.onChange || function () {};

    try {
      const monaco = await loadMonaco();
      registerAliliTheme(monaco);
      registerLustyxLanguage(monaco);
      registerLanguageIntelligence(monaco);

      function responsiveOptions(isCompact) {
        return isCompact
          ? {
              fontSize: 13,
              lineHeight: 20,
              wordWrap: 'on',
              lineNumbersMinChars: 3,
              glyphMargin: false,
              folding: false,
              lineDecorationsWidth: 6,
              padding: { top: 10, bottom: 10 },
            }
          : {
              fontSize: 14,
              lineHeight: 22,
              wordWrap: 'off',
              lineNumbersMinChars: 5,
              glyphMargin: true,
              folding: true,
              lineDecorationsWidth: 10,
              padding: { top: 14, bottom: 14 },
            };
      }

      const compactMq =
        typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 768px)') : null;

      const editor = monaco.editor.create(container, {
        value: opts.value || '',
        language: LANG_ID,
        theme: document.documentElement.getAttribute('data-theme') === 'light' ? THEME_LIGHT_ID : THEME_ID,
        ariaLabel: t('Lustyx 코드 에디터 (Tab 포커스 이동 전환: Ctrl+M)', 'Lustyx code editor (Toggle Tab focus mode: Ctrl+M)'),
        automaticLayout: true,
        fontFamily:
          '"JetBrains Mono", "Cascadia Code", "Fira Code", "D2Coding", "Noto Sans Tifinagh", ui-monospace, Consolas, monospace',
        fontLigatures: false,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        renderWhitespace: 'selection',
        bracketPairColorization: { enabled: true },
        tabSize: 4,
        insertSpaces: true,
        smoothScrolling: true,
        cursorBlinking: 'smooth',
        cursorSmoothCaretAnimation: 'on',
        quickSuggestions: { other: true, comments: false, strings: false },
        ...responsiveOptions(Boolean(compactMq && compactMq.matches)),
      });

      if (document.fonts && typeof document.fonts.ready === 'object' && monaco.editor.remeasureFonts) {
        document.fonts.ready.then(() => {
          try {
            monaco.editor.remeasureFonts();
          } catch (_err) {}
        });
      }

      if (compactMq) {
        const onViewportChange = (ev) => {
          editor.updateOptions(responsiveOptions(ev.matches));
          editor.layout();
        };
        if (typeof compactMq.addEventListener === 'function') {
          compactMq.addEventListener('change', onViewportChange);
        } else if (typeof compactMq.addListener === 'function') {
          compactMq.addListener(onViewportChange);
        }
      }

      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
        onRunShortcut();
      });

      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        onSaveShortcut();
      });

      let diagTimer = null;
      let runtimeErrorDecorations = [];

      function refreshDiagnostics() {
        const model = editor.getModel();
        if (!model || !global.LustyxLang) return;
        const info = global.LustyxLang.analyzeDocument(model.getValue());
        const markers = info.diagnostics.map((d) => {
          const r = toMonacoRange(monaco, info.lineIndex, d.start, d.end);
          const marker = {
            severity:
              d.severity === 'error'
                ? monaco.MarkerSeverity.Error
                : d.severity === 'warning'
                ? monaco.MarkerSeverity.Warning
                : monaco.MarkerSeverity.Info,
            message: d.message,
            source: 'Lustyx',
            code: d.code,
            startLineNumber: r.startLineNumber,
            startColumn: r.startColumn,
            endLineNumber: r.endLineNumber,
            endColumn: r.endColumn,
          };
          if (Array.isArray(d.tags) && d.tags.includes('deprecated') && monaco.MarkerTag) {
            marker.tags = [monaco.MarkerTag.Deprecated];
          }
          return marker;
        });
        monaco.editor.setModelMarkers(model, 'lustyx', markers);
        onDiagnostics(markers);
      }

      editor.onDidChangeModelContent(() => {
        onChange(editor.getValue());
        if (runtimeErrorDecorations.length) {
          runtimeErrorDecorations = editor.deltaDecorations(runtimeErrorDecorations, []);
        }
        clearTimeout(diagTimer);
        diagTimer = setTimeout(refreshDiagnostics, 130);
      });

      editor.onDidChangeCursorPosition((e) => {
        onCursorChange(e.position.lineNumber, e.position.column);
      });

      refreshDiagnostics();

      return {
        isMonaco: true,
        getValue: () => editor.getValue(),
        setValue: (code) => {
          editor.setValue(code);
          refreshDiagnostics();
        },
        focus: () => editor.focus(),
        layout: () => editor.layout(),
        highlightErrorLine: (line) => {
          if (!line || line < 1) return;
          const model = editor.getModel();
          if (!model) return;
          const clamped = Math.min(line, model.getLineCount());
          editor.revealLineInCenter(clamped);
          editor.setPosition({ lineNumber: clamped, column: 1 });
          editor.focus();
          runtimeErrorDecorations = editor.deltaDecorations(runtimeErrorDecorations, [
            {
              range: new monaco.Range(clamped, 1, clamped, 1),
              options: {
                isWholeLine: true,
                className: 'lust-error-line-highlight',
                glyphMarginClassName: 'lust-error-glyph',
              },
            },
          ]);
        },
        clearErrorHighlight: () => {
          if (runtimeErrorDecorations.length) {
            runtimeErrorDecorations = editor.deltaDecorations(runtimeErrorDecorations, []);
          }
        },
        refreshDiagnostics: () => refreshDiagnostics(),
        setLang: (lang) => {
          global.LustyxUiLang = lang === 'en' ? 'en' : 'ko';
          if (global.LustyxLang && typeof global.LustyxLang.setLang === 'function') {
            global.LustyxLang.setLang(global.LustyxUiLang);
          }
          editor.updateOptions({
            ariaLabel: t(
              'Lustyx 코드 에디터 (Tab 포커스 이동 전환: Ctrl+M)',
              'Lustyx code editor (Toggle Tab focus mode: Ctrl+M)'
            ),
          });
          refreshDiagnostics();
        },
        setTheme: (theme) => {
          monaco.editor.setTheme(theme === 'light' ? THEME_LIGHT_ID : THEME_ID);
        },
      };
    } catch (err) {
      // Fallback textarea editor if Monaco CDN is unreachable
      console.warn(t('Monaco 로드 실패, 기본 코드 에디터로 폴백합니다:', 'Failed to load Monaco; falling back to plain editor:'), err);
      container.innerHTML = '';
      const ta = document.createElement('textarea');
      ta.className = 'fallback-editor';
      ta.spellcheck = false;
      ta.setAttribute('aria-label', t('Lustyx 코드 에디터 (나가려면 Esc 누른 뒤 Tab)', 'Lustyx code editor (Press Esc then Tab to leave)'));
      ta.value = opts.value || '';
      container.appendChild(ta);

      let allowTabEscape = false;
      ta.addEventListener('input', () => onChange(ta.value));
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          allowTabEscape = true;
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          onRunShortcut();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          e.stopPropagation();
          onSaveShortcut();
        } else if (e.key === 'Tab') {
          if (allowTabEscape) {
            allowTabEscape = false;
            return; // 브라우저 기본 포커스 이동 허용
          }
          e.preventDefault();
          const start = ta.selectionStart;
          const end = ta.selectionEnd;
          ta.value = ta.value.slice(0, start) + '    ' + ta.value.slice(end);
          ta.selectionStart = ta.selectionEnd = start + 4;
          onChange(ta.value);
          return;
        }
        allowTabEscape = false;
      });

      return {
        isMonaco: false,
        getValue: () => ta.value,
        setValue: (code) => {
          ta.value = code;
        },
        focus: () => ta.focus(),
        layout: () => {},
        highlightErrorLine: () => ta.focus(),
        clearErrorHighlight: () => {},
        refreshDiagnostics: () => {},
        setLang: (lang) => {
          global.LustyxUiLang = lang === 'en' ? 'en' : 'ko';
          if (global.LustyxLang && typeof global.LustyxLang.setLang === 'function') {
            global.LustyxLang.setLang(global.LustyxUiLang);
          }
          ta.setAttribute(
            'aria-label',
            t('Lustyx 코드 에디터 (나가려면 Esc 누른 뒤 Tab)', 'Lustyx code editor (Press Esc then Tab to leave)')
          );
        },
        setTheme: () => {},
      };
    }
  }

  global.LustEditorFactory = { createLustEditor };
})(window);
