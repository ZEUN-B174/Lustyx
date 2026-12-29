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
        { token: '', foreground: '1F1726', background: 'F5EFFA' },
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
        'editor.background': '#F5EFFA',
        'editor.foreground': '#1F1726',
        'editorCursor.foreground': '#C2185B',
        'editor.lineHighlightBackground': '#EBE2F3',
        'editor.selectionBackground': '#F3CFE0',
        'editor.inactiveSelectionBackground': '#E4D7EE',
        'editorLineNumber.foreground': '#7D6D8C',
        'editorLineNumber.activeForeground': '#B51756',
        'editorIndentGuide.background1': '#E3D7EC',
        'editorIndentGuide.activeBackground1': '#C4AFD6',
        'editorWidget.background': '#F7F2FB',
        'editorWidget.border': '#D8CBE3',
        'editorSuggestWidget.background': '#F7F2FB',
        'editorSuggestWidget.border': '#D8CBE3',
        'editorSuggestWidget.selectedBackground': '#EADAEF',
        'editorHoverWidget.background': '#F7F2FB',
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
        'probe', 'deny', 'fantasy', 'scene', 'thrust', 'caress', 'in',
        'edging', 'till', 'pace', 'deeper', 'safeword', 'climax',
        'beg', 'punish', 'soothe', 'spank', 'as',
      ],
      declKeywords: ['touch', 'chastity', 'pose', 'role', 'contract'],
      modifierKeywords: ['dom', 'sub', 'submits_to', 'obey', 'freeuse', 'exposed', 'intimate', 'locked'],
      opKeywords: ['and', 'or', 'not', 'fits', 'harder', 'gentler'],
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
        'CircularInviteError', 'BlindfoldedError', 'PillowtalkError', 'SmutError', 'SwearError',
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
          [/@[A-Za-z_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F][A-Za-z0-9_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]*/, 'decorator'],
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
          [/\b(role)(\s+)([A-Za-z_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F][A-Za-z0-9_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]*)/, ['keyword.decl', '', 'type']],
          [/\b(contract)(\s+)([A-Za-z_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F][A-Za-z0-9_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]*)/, ['keyword.decl', '', 'type']],
          [/\b(sub)(\s+)([A-Za-z_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F][A-Za-z0-9_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]*)/, ['keyword.modifier', '', 'type']],
          [/\b(pose)(\s+)(init|moan_as)\b/, ['keyword.decl', '', 'support.magic']],
          [/\b(pose)(\s+)([A-Za-z_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F][A-Za-z0-9_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]*)/, ['keyword.decl', '', 'entity.function']],
          [
            /(\.)([A-Za-z_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F][A-Za-z0-9_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]*)/,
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
            /[A-Za-z_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F][A-Za-z0-9_\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]*/,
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

    // 1. Completion Provider (delegates to shared lustyx-vscode/intellisense.js)
    const MONACO_KIND_MAP = {
      Module: monaco.languages.CompletionItemKind.Module,
      File: monaco.languages.CompletionItemKind.File,
      Event: monaco.languages.CompletionItemKind.Event,
      TypeParameter: monaco.languages.CompletionItemKind.TypeParameter,
      Class: monaco.languages.CompletionItemKind.Class,
      Interface: monaco.languages.CompletionItemKind.Interface,
      Method: monaco.languages.CompletionItemKind.Method,
      Property: monaco.languages.CompletionItemKind.Property,
      Field: monaco.languages.CompletionItemKind.Field,
      Constructor: monaco.languages.CompletionItemKind.Constructor,
      Function: monaco.languages.CompletionItemKind.Function,
      Variable: monaco.languages.CompletionItemKind.Variable,
      Constant: monaco.languages.CompletionItemKind.Constant,
      Snippet: monaco.languages.CompletionItemKind.Snippet,
      Keyword: monaco.languages.CompletionItemKind.Keyword,
    };

    monaco.languages.registerCompletionItemProvider(LANG_ID, {
      triggerCharacters: ['.', '@', '"', "'"],
      provideCompletionItems: function (model, position) {
        const offset = model.getOffsetAt(position);
        const info = getInfo(model);
        const word = model.getWordUntilPosition(position);
        const wordRange = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        const lineText = model.getLineContent(position.lineNumber);
        const linePrefix = lineText.slice(0, position.column - 1);
        const afterCursor = lineText.slice(position.column - 1);

        const result = Lang.computeCompletions(info, offset, linePrefix, afterCursor, {});
        if (!result || !Array.isArray(result.items)) {
          return { suggestions: [] };
        }

        const range =
          result.replaceMode === 'modulePath'
            ? {
                startLineNumber: position.lineNumber,
                endLineNumber: position.lineNumber,
                startColumn: position.column - (result.modulePrefixLength || 0),
                endColumn: position.column,
              }
            : wordRange;

        return {
          suggestions: result.items.map((desc) => {
            const itemRange =
              result.replaceMode === 'modulePath'
                ? range
                : desc.replaceLength > 0
                  ? {
                      startLineNumber: position.lineNumber,
                      endLineNumber: position.lineNumber,
                      startColumn: Math.max(1, position.column - desc.replaceLength),
                      endColumn: position.column,
                    }
                  : wordRange;
            const item = {
              label: desc.label,
              kind: MONACO_KIND_MAP[desc.kind] || monaco.languages.CompletionItemKind.Text,
              detail: desc.detail || '',
              insertText: desc.insertText || desc.label,
              range: itemRange,
            };
            if (desc.documentation) {
              item.documentation = { value: desc.documentation };
            }
            if (desc.sortText) {
              item.sortText = desc.sortText;
            }
            if (desc.isSnippet) {
              item.insertTextRules = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet;
            }
            return item;
          }),
        };
      },
    });

    // 2. Hover Provider (delegates to shared lustyx-vscode/intellisense.js)
    monaco.languages.registerHoverProvider(LANG_ID, {
      provideHover: function (model, position) {
        const info = getInfo(model);
        const offset = model.getOffsetAt(position);
        const wordInfo = model.getWordAtPosition(position);
        const word = wordInfo ? wordInfo.word : null;
        const wordStartOffset = wordInfo
          ? model.getOffsetAt({ lineNumber: position.lineNumber, column: wordInfo.startColumn })
          : offset;

        const res = Lang.computeHover(info, offset, word, wordStartOffset, {});
        if (!res) return null;

        const hoverObj = { contents: [{ value: res.markdown }] };
        if (res.range) {
          hoverObj.range = toMonacoRange(monaco, info.lineIndex, res.range.start, res.range.end);
        } else if (wordInfo) {
          hoverObj.range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: wordInfo.startColumn,
            endColumn: wordInfo.endColumn,
          };
        }
        return hoverObj;
      },
    });

    // 3. Signature Help Provider (delegates to shared lustyx-vscode/intellisense.js)
    monaco.languages.registerSignatureHelpProvider(LANG_ID, {
      signatureHelpTriggerCharacters: ['(', ','],
      provideSignatureHelp: function (model, position) {
        const info = getInfo(model);
        const offset = model.getOffsetAt(position);
        const res = Lang.computeSignatureHelp(info, offset, {});
        if (!res) return null;

        return {
          value: {
            signatures: res.signatures.map((sig) => ({
              label: sig.label,
              documentation: sig.documentation || '',
              parameters: (sig.parameters || []).map((p) => ({
                label: p.label,
                documentation: p.documentation || '',
              })),
            })),
            activeSignature: res.activeSignature,
            activeParameter: res.activeParameter,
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
