'use strict';

/**
 * Lustyx (.lx) v1.2.3 Lexer & Recursive-Descent Parser (Pure JS)
 * Matches lustyx/lexer.py and lustyx/parser.py 1:1.
 */

const { KEYWORDS, CAST_TYPES } = require('./languageData');

const KEYWORD_SET = new Set(Object.keys(KEYWORDS));

const MULTI_OPS = [
  ['~/=', 'FLOORDIV_ASSIGN'],
  ['**=', 'POW_ASSIGN'],
  ['<<=', 'LSHIFT_ASSIGN'],
  ['>>=', 'RSHIFT_ASSIGN'],
  ['~/', 'FLOORDIV'],
  ['**', 'POW'],
  ['<<', 'LSHIFT'],
  ['>>', 'RSHIFT'],
  ['->', 'ARROW'],
  ['==', 'EQ'],
  ['!=', 'NEQ'],
  ['<=', 'LTE'],
  ['>=', 'GTE'],
  ['+=', 'PLUS_ASSIGN'],
  ['-=', 'MINUS_ASSIGN'],
  ['*=', 'STAR_ASSIGN'],
  ['/=', 'SLASH_ASSIGN'],
  ['%=', 'MOD_ASSIGN'],
  ['&=', 'AMP_ASSIGN'],
  ['|=', 'PIPE_ASSIGN'],
  ['^=', 'CARET_ASSIGN'],
];

const SINGLE_OPS = {
  '+': 'PLUS',
  '-': 'MINUS',
  '*': 'STAR',
  '/': 'SLASH',
  '%': 'MOD',
  '&': 'AMP',
  '|': 'PIPE',
  '^': 'CARET',
  '~': 'TILDE',
  '<': 'LT',
  '>': 'GT',
  '=': 'ASSIGN',
  '?': 'QUESTION',
  ':': 'COLON',
  '(': 'LPAREN',
  ')': 'RPAREN',
  '{': 'LBRACE',
  '}': 'RBRACE',
  '[': 'LBRACKET',
  ']': 'RBRACKET',
  ',': 'COMMA',
  '.': 'DOT',
  ';': 'SEMI',
  '@': 'AT',
};

const COMPOUND_OPS = new Set([
  'PLUS_ASSIGN',
  'MINUS_ASSIGN',
  'STAR_ASSIGN',
  'SLASH_ASSIGN',
  'FLOORDIV_ASSIGN',
  'MOD_ASSIGN',
  'POW_ASSIGN',
  'AMP_ASSIGN',
  'PIPE_ASSIGN',
  'CARET_ASSIGN',
  'LSHIFT_ASSIGN',
  'RSHIFT_ASSIGN',
]);

const SIMPLE_ESCAPES = new Set(['n', 't', 'r', '\\', '"', "'", '0']);

function isIdentStart(ch) {
  return /[A-Za-z_\p{L}]/u.test(ch);
}

function isIdentPart(ch) {
  return /[A-Za-z0-9_\p{L}\p{N}]/u.test(ch);
}

function isDigit(ch) {
  return ch >= '0' && ch <= '9';
}

function isHexDigit(ch) {
  return (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F');
}

function addDiag(diags, start, end, message, code = 'syntax-error', severity = 'error', quickFix = null) {
  diags.push({
    start,
    end: Math.max(start + 1, end),
    message,
    code,
    severity,
    quickFix,
  });
}

function scanMoanExprEnd(source, pos) {
  const n = source.length;
  let depth = 1;
  while (pos < n && depth > 0) {
    const ch = source[pos];
    const nxt = pos + 1 < n ? source[pos + 1] : '\0';
    const prevOk = pos === 0 || !isIdentPart(source[pos - 1]);
    if (ch === '"' || ch === "'" || (prevOk && (ch === 'r' || ch === 'R') && (nxt === '"' || nxt === "'"))) {
      const qPos = ch === '"' || ch === "'" ? pos : pos + 1;
      const quote = source[qPos];
      let p = qPos + 1;
      let closed = false;
      while (p < n) {
        if (source[p] === '\\') {
          if (p + 1 >= n) return [p, 'escape'];
          p += 2;
          continue;
        }
        if (source[p] === quote) {
          p++;
          closed = true;
          break;
        }
        p++;
      }
      if (!closed) return [pos, 'str'];
      pos = p;
      continue;
    }
    if (prevOk && ch === 'm' && (nxt === '"' || nxt === "'")) {
      const quote = nxt;
      let p = pos + 2;
      let closed = false;
      while (p < n) {
        if (source[p] === '\\') {
          if (p + 1 >= n) return [p, 'escape'];
          p += 2;
          continue;
        }
        if (source[p] === quote) {
          p++;
          closed = true;
          break;
        }
        if (source[p] === '{') {
          if (p + 1 < n && source[p + 1] === '{') {
            p += 2;
            continue;
          }
          const [ep, ek] = scanMoanExprEnd(source, p + 1);
          if (ek) return [ep, ek];
          p = ep;
          continue;
        }
        p++;
      }
      if (!closed) return [pos, 'moan'];
      pos = p;
      continue;
    }
    if (ch === '/' && nxt === '/') {
      pos += 2;
      while (pos < n && source[pos] !== '\n') pos++;
      continue;
    }
    if (ch === '/' && nxt === '*') {
      const end = source.indexOf('*/', pos + 2);
      if (end === -1) return [pos, 'comment'];
      pos = end + 2;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    pos++;
  }
  return depth === 0 ? [pos, ''] : [pos, 'expr'];
}

function tokenize(source, baseOffset = 0, baseLine = 1) {
  const tokens = [];
  const diagnostics = [];
  const n = source.length;
  let pos = 0;
  let line = baseLine;

  const peek = (offset = 0) => (pos + offset < n ? source[pos + offset] : '\0');
  const advance = () => {
    const ch = source[pos++];
    if (ch === '\n') line++;
    return ch;
  };

  while (true) {
    // Skip whitespace & comments
    while (pos < n) {
      const ch = peek();
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        advance();
      } else if (ch === '/' && peek(1) === '/') {
        while (pos < n && peek() !== '\n') advance();
      } else if (ch === '/' && peek(1) === '*') {
        const startPos = pos;
        const closeIdx = source.indexOf('*/', pos + 2);
        if (closeIdx === -1) {
          addDiag(diagnostics, baseOffset + startPos, baseOffset + Math.min(n, startPos + 2), 'LustSyntaxError: 닫히지 않은 블록 주석(/* ... */)입니다.');
          while (pos < n) advance();
        } else {
          const target = closeIdx + 2;
          while (pos < target) advance();
        }
      } else {
        break;
      }
    }

    if (pos >= n) {
      tokens.push({ kind: 'EOF', value: null, line, endLine: line, start: baseOffset + n, end: baseOffset + n });
      return { tokens, diagnostics };
    }

    const startPos = pos;
    const startLine = line;
    const ch = peek();
    const nxt = peek(1);

    // Raw string r"..." / R"..." / r'...' / R'...'
    if ((ch === 'r' || ch === 'R') && (nxt === '"' || nxt === "'")) {
      advance();
      const quote = advance();
      let closed = false;
      while (pos < n) {
        const c = advance();
        if (c === '\\') {
          if (pos >= n) {
            break;
          }
          advance();
        } else if (c === quote) {
          closed = true;
          break;
        }
      }
      if (!closed) {
        addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, 'LustSyntaxError: 닫히지 않은 raw 문자열 리터럴입니다.');
      }
      tokens.push({
        kind: 'STRING',
        value: source.slice(startPos + 2, closed ? pos - 1 : pos),
        line: startLine,
        endLine: line,
        start: baseOffset + startPos,
        end: baseOffset + pos,
      });
      continue;
    }

    // Moan-string m"..." / m'...'
    if (ch === 'm' && (nxt === '"' || nxt === "'")) {
      advance();
      const quote = advance();
      const parts = [];
      let closed = false;
      while (pos < n) {
        const c = peek();
        if (c === quote) {
          advance();
          closed = true;
          break;
        }
        if (c === '\\') {
          const escPos = pos;
          advance();
          if (pos >= n) {
            addDiag(diagnostics, baseOffset + escPos, baseOffset + pos, 'LustSyntaxError: 문자열 이스케이프 시퀀스가 끝나지 않았습니다.');
            break;
          }
          const esc = advance();
          if (!SIMPLE_ESCAPES.has(esc)) {
            if (esc === 'x' || esc === 'u') {
              if (esc === 'u' && peek() === '{') {
                addDiag(diagnostics, baseOffset + escPos, baseOffset + pos + 1, "LustSyntaxError: 가변 길이 유니코드 이스케이프('\\u{...}')는 지원하지 않습니다.");
              } else {
                const width = esc === 'x' ? 2 : 4;
                const hex = source.slice(pos, pos + width);
                if (hex.length < width || ![...hex].every(isHexDigit)) {
                  addDiag(diagnostics, baseOffset + escPos, baseOffset + Math.min(n, pos + width), `LustSyntaxError: 잘못된 '\\${esc}${'X'.repeat(width)}' 이스케이프 시퀀스입니다.`);
                } else {
                  for (let k = 0; k < width; k++) advance();
                }
              }
            } else {
              addDiag(diagnostics, baseOffset + escPos, baseOffset + pos, `LustSyntaxError: 알 수 없는 문자열 이스케이프 시퀀스: '\\${esc}'`);
            }
          }
          continue;
        }
        if (c === '{') {
          const bracePos = pos;
          advance();
          if (peek() === '{') {
            advance();
            continue;
          }
          const exprStartPos = pos;
          const exprStartLine = line;
          const [endPos, errKind] = scanMoanExprEnd(source, pos);
          if (errKind) {
            addDiag(
              diagnostics,
              baseOffset + bracePos,
              baseOffset + Math.min(n, endPos),
              errKind === 'expr'
                ? "LustSyntaxError: moan-string 보간 '{...}'가 닫히지 않았습니다."
                : 'LustSyntaxError: moan-string 보간 내부 리터럴 또는 주석이 닫히지 않았습니다.'
            );
            while (pos < endPos) advance();
          } else {
            const exprSrc = source.slice(exprStartPos, endPos - 1);
            if (!exprSrc.trim()) {
              addDiag(diagnostics, baseOffset + bracePos, baseOffset + endPos, "LustSyntaxError: moan-string 보간 '{}' 안의 표현식이 비어 있습니다.");
            } else {
              parts.push({ kind: 'expr', source: exprSrc, offset: baseOffset + exprStartPos, line: exprStartLine });
            }
            while (pos < endPos) advance();
          }
          continue;
        }
        if (c === '}') {
          const rbracePos = pos;
          advance();
          if (peek() === '}') {
            advance();
          } else {
            addDiag(diagnostics, baseOffset + rbracePos, baseOffset + pos, "LustSyntaxError: moan-string 안에 짝이 맞지 않는 '}'가 있습니다.");
          }
          continue;
        }
        advance();
      }
      if (!closed) {
        addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, 'LustSyntaxError: 닫히지 않은 moan-string 리터럴입니다.');
      }
      tokens.push({
        kind: 'MOAN_STRING',
        value: parts,
        line: startLine,
        endLine: line,
        start: baseOffset + startPos,
        end: baseOffset + pos,
      });
      continue;
    }

    // Plain string "..." / '...'
    if (ch === '"' || ch === "'") {
      const quote = advance();
      let closed = false;
      while (pos < n) {
        const c = advance();
        if (c === quote) {
          closed = true;
          break;
        }
        if (c === '\\') {
          const escPos = pos - 1;
          if (pos >= n) {
            addDiag(diagnostics, baseOffset + escPos, baseOffset + pos, 'LustSyntaxError: 문자열 이스케이프 시퀀스가 끝나지 않았습니다.');
            break;
          }
          const esc = advance();
          if (!SIMPLE_ESCAPES.has(esc)) {
            if (esc === 'x' || esc === 'u') {
              if (esc === 'u' && peek() === '{') {
                addDiag(diagnostics, baseOffset + escPos, baseOffset + pos + 1, "LustSyntaxError: 가변 길이 유니코드 이스케이프('\\u{...}')는 지원하지 않습니다.");
              } else {
                const width = esc === 'x' ? 2 : 4;
                const hex = source.slice(pos, pos + width);
                if (hex.length < width || ![...hex].every(isHexDigit)) {
                  addDiag(diagnostics, baseOffset + escPos, baseOffset + Math.min(n, pos + width), `LustSyntaxError: 잘못된 '\\${esc}${'X'.repeat(width)}' 이스케이프 시퀀스입니다.`);
                } else {
                  for (let k = 0; k < width; k++) advance();
                }
              }
            } else {
              addDiag(diagnostics, baseOffset + escPos, baseOffset + pos, `LustSyntaxError: 알 수 없는 문자열 이스케이프 시퀀스: '\\${esc}'`);
            }
          }
        }
      }
      if (!closed) {
        addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, 'LustSyntaxError: 닫히지 않은 문자열 리터럴입니다.');
      }
      tokens.push({
        kind: 'STRING',
        value: source.slice(startPos + 1, closed ? pos - 1 : pos),
        line: startLine,
        endLine: line,
        start: baseOffset + startPos,
        end: baseOffset + pos,
      });
      continue;
    }

    // Numbers
    if (isDigit(ch)) {
      let numVal = 0;
      if (ch === '0' && 'xXbBoO'.includes(nxt)) {
        advance();
        const prefix = advance().toLowerCase();
        const valid = prefix === 'x' ? /^[0-9a-fA-F]$/ : prefix === 'b' ? /^[01]$/ : /^[0-7]$/;
        const digits = [];
        while (pos < n && (valid.test(peek()) || peek() === '_')) {
          digits.push(advance());
        }
        if (pos < n && (isIdentPart(peek()) && peek() !== '_')) {
          while (pos < n && isIdentPart(peek())) advance();
          addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, `LustSyntaxError: 잘못된 0${prefix} 진수 리터럴입니다.`);
        } else {
          const dstr = digits.join('');
          if (!dstr || dstr.startsWith('_') || dstr.endsWith('_') || dstr.includes('__')) {
            addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, `LustSyntaxError: 잘못된 0${prefix} 진수 리터럴입니다.`);
          } else {
            numVal = parseInt(dstr.replace(/_/g, ''), prefix === 'x' ? 16 : prefix === 'b' ? 2 : 8);
          }
        }
      } else {
        let isFloat = false;
        while (pos < n && (isDigit(peek()) || peek() === '_')) advance();
        if (peek() === '.' && isDigit(peek(1))) {
          isFloat = true;
          advance();
          while (pos < n && (isDigit(peek()) || peek() === '_')) advance();
        }
        if (peek() === 'e' || peek() === 'E') {
          isFloat = true;
          advance();
          if (peek() === '+' || peek() === '-') advance();
          const expStart = pos;
          while (pos < n && (isDigit(peek()) || peek() === '_')) advance();
          const expStr = source.slice(expStart, pos);
          if (!expStr || expStr.startsWith('_') || expStr.endsWith('_') || expStr.includes('__')) {
            addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, 'LustSyntaxError: 잘못된 지수 표기 숫자 리터럴입니다.');
          }
        }
        if (pos < n && (isIdentStart(peek()) || peek() === '_')) {
          while (pos < n && isIdentPart(peek())) advance();
          addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, 'LustSyntaxError: 숫자 리터럴 뒤에 잘못된 문자가 이어집니다.');
        } else {
          const raw = source.slice(startPos, pos);
          if (raw.includes('__') || raw.endsWith('_') || raw.includes('._') || raw.includes('_.') || /e_|_e/i.test(raw)) {
            addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, `LustSyntaxError: 잘못된 숫자 리터럴입니다: '${raw}'`);
          } else {
            const clean = raw.replace(/_/g, '');
            if (!isFloat && clean.length > 1 && clean.startsWith('0')) {
              addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, `LustSyntaxError: 10진수 정수 리터럴은 불필요한 선행 0으로 시작할 수 없습니다: '${raw}' (8진수는 0o 접두어 사용)`);
            } else {
              numVal = isFloat ? parseFloat(clean) : parseInt(clean, 10);
            }
          }
        }
      }
      tokens.push({
        kind: 'NUMBER',
        value: numVal,
        line: startLine,
        endLine: line,
        start: baseOffset + startPos,
        end: baseOffset + pos,
      });
      continue;
    }

    // Identifiers & Keywords
    if (isIdentStart(ch)) {
      while (pos < n && isIdentPart(peek())) advance();
      const word = source.slice(startPos, pos);
      const kind = KEYWORD_SET.has(word) ? word.toUpperCase() : 'IDENT';
      tokens.push({
        kind,
        value: word,
        line: startLine,
        endLine: line,
        start: baseOffset + startPos,
        end: baseOffset + pos,
      });
      continue;
    }

    // Foreign operators with helpful Quick Fixes
    if (ch === '#') {
      advance();
      addDiag(
        diagnostics,
        baseOffset + startPos,
        baseOffset + pos,
        "LustSyntaxError: '#' 주석은 지원하지 않습니다. 한 줄 주석은 '//'를 사용하세요.",
        'foreign-comment',
        'error',
        { title: "'#'을 '//' 주석으로 변경", replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: '//' }
      );
      while (pos < n && peek() !== '\n') advance();
      continue;
    }
    if (source.startsWith('===', pos)) {
      advance(); advance(); advance();
      addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, "LustSyntaxError: '===' 대신 '=='를 사용하세요.", 'foreign-op', 'error', {
        title: "'==='을 '=='로 변경", replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: '==',
      });
      tokens.push({ kind: 'EQ', value: '==', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
      continue;
    }
    if (source.startsWith('!==', pos)) {
      advance(); advance(); advance();
      addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, "LustSyntaxError: '!==' 대신 '!='를 사용하세요.", 'foreign-op', 'error', {
        title: "'!=='을 '!='로 변경", replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: '!=',
      });
      tokens.push({ kind: 'NEQ', value: '!=', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
      continue;
    }
    if (source.startsWith('&&', pos)) {
      advance(); advance();
      addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, "LustSyntaxError: '&&' 대신 'and' 키워드를 사용하세요.", 'foreign-op', 'error', {
        title: "'&&'를 'and'로 변경", replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: 'and',
      });
      tokens.push({ kind: 'AND', value: 'and', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
      continue;
    }
    if (source.startsWith('||', pos)) {
      advance(); advance();
      addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, "LustSyntaxError: '||' 대신 'or' 키워드를 사용하세요.", 'foreign-op', 'error', {
        title: "'||'를 'or'로 변경", replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: 'or',
      });
      tokens.push({ kind: 'OR', value: 'or', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
      continue;
    }
    if (source.startsWith('++', pos) || source.startsWith('--', pos)) {
      const op = source.slice(pos, pos + 2);
      const prev = tokens.length > 0 ? tokens[tokens.length - 1] : null;
      const prevValid =
        prev &&
        prev.endLine === startLine &&
        (prev.kind === 'IDENT' || prev.kind === 'RBRACKET' || prev.kind === 'RPAREN');
      let q = pos + 2;
      while (q < n && (source[q] === ' ' || source[q] === '\t')) q++;
      const nextBoundary =
        q >= n ||
        source[q] === '\n' ||
        source[q] === '\r' ||
        source[q] === ';' ||
        source[q] === '}' ||
        source[q] === ')' ||
        source[q] === ',' ||
        source.startsWith('//', q) ||
        source.startsWith('/*', q);
      if (prevValid && nextBoundary) {
        advance(); advance();
        if (op === '++') {
          addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, "LustSyntaxError: '++' 대신 'harder' 문장을 사용하세요.", 'foreign-op', 'error', {
            title: "'++'를 ' harder'로 변경", replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: ' harder',
          });
          tokens.push({ kind: 'HARDER', value: 'harder', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
        } else {
          addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, "LustSyntaxError: '--' 대신 'gentler' 문장을 사용하세요.", 'foreign-op', 'error', {
            title: "'--'를 ' gentler'로 변경", replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: ' gentler',
          });
          tokens.push({ kind: 'GENTLER', value: 'gentler', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
        }
        continue;
      }
    }
    if (ch === '!' && nxt !== '=') {
      advance();
      addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, "LustSyntaxError: '!' 대신 'not' 키워드를 사용하세요.", 'foreign-op', 'error', {
        title: "'!'를 'not '으로 변경", replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: 'not ',
      });
      tokens.push({ kind: 'NOT', value: 'not', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
      continue;
    }

    // Multi-character operators
    let matchedMulti = false;
    for (const [sym, kind] of MULTI_OPS) {
      if (source.startsWith(sym, pos)) {
        for (let k = 0; k < sym.length; k++) advance();
        tokens.push({ kind, value: sym, line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
        matchedMulti = true;
        break;
      }
    }
    if (matchedMulti) continue;

    // Single-character operators
    if (Object.prototype.hasOwnProperty.call(SINGLE_OPS, ch)) {
      advance();
      tokens.push({ kind: SINGLE_OPS[ch], value: ch, line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
      continue;
    }

    // Unrecognized character
    advance();
    addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, `LustSyntaxError: 인식할 수 없는 문자입니다: '${ch}'`);
  }
}

class ParseBailout extends Error {}

class Parser {
  constructor(tokens, diagnostics) {
    this.tokens = tokens;
    this.diagnostics = diagnostics;
    this.pos = 0;
    this.loopDepth = 0;
    this.funcDepth = 0;
    this.blockDepth = 0;
    this.parenDepth = 0;
    this.inForeplay = false;
    this.seenForeplay = false;
  }

  current() {
    return this.tokens[this.pos] || this.tokens[this.tokens.length - 1];
  }

  peek(offset = 1) {
    const idx = this.pos + offset;
    return idx >= 0 && idx < this.tokens.length ? this.tokens[idx] : this.tokens[this.tokens.length - 1];
  }

  previous() {
    return this.tokens[Math.max(0, this.pos - 1)];
  }

  check(kind) {
    return this.current().kind === kind;
  }

  advanceToken() {
    const tok = this.current();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return tok;
  }

  match(...kinds) {
    return kinds.includes(this.current().kind) ? this.advanceToken() : null;
  }

  report(tok, message, code = 'syntax-error', quickFix = null) {
    const t = tok || this.current();
    addDiag(this.diagnostics, t.start, t.end, message, code, 'error', quickFix);
  }

  expect(kind, message) {
    const tok = this.current();
    if (tok.kind !== kind) {
      this.report(tok, `LustSyntaxError: ${message}`);
      throw new ParseBailout();
    }
    return this.advanceToken();
  }

  expectAttrName(message) {
    const tok = this.current();
    if (tok.kind === 'IDENT' || (typeof tok.value === 'string' && KEYWORD_SET.has(tok.value))) {
      return this.advanceToken();
    }
    this.report(tok, `LustSyntaxError: ${message}`);
    throw new ParseBailout();
  }

  skipSemicolons() {
    while (this.match('SEMI')) {
      // skip
    }
  }

  sameLineAsPrev() {
    return this.pos === 0 || this.current().line === this.previous().endLine;
  }

  synchronize(startPos = -1) {
    const starters = new Set([
      'FOREPLAY', 'TOUCH', 'CHASTITY', 'PROBE', 'TEASE', 'FANTASY', 'THRUST', 'CARESS',
      'POSE', 'POSITION', 'CONTRACT', 'DOM', 'ROLE', 'LOCKED', 'INVITE', 'FROM', 'BEG', 'RBRACE', 'EOF',
    ]);
    if (startPos >= 0 && this.pos <= startPos && !this.check('EOF')) {
      this.advanceToken();
    }
    while (!this.check('EOF')) {
      if (this.pos > startPos && (this.previous().kind === 'SEMI' || this.previous().kind === 'RBRACE')) return;
      if (starters.has(this.current().kind)) return;
      this.advanceToken();
    }
  }

  parse() {
    const topLevelExecTypes = new Set([
      'ExprStmt', 'AssignStmt', 'CompoundAssignStmt', 'PostfixMutateStmt',
      'TeaseStmt', 'FantasyStmt', 'ThrustStmt', 'CaressStmt', 'BegPunishStmt', 'SpankStmt',
    ]);
    const body = [];
    this.skipSemicolons();
    while (!this.check('EOF')) {
      const beforePos = this.pos;
      try {
        const stmt = this.parseStatement();
        if (stmt && topLevelExecTypes.has(stmt.type)) {
          this.report(
            stmt,
            'LustSyntaxError: 최상위 레벨에는 선언문(invite, touch, chastity, pose, role, contract, locked)과 foreplay 블록만 올 수 있습니다. 실행 코드는 foreplay { ... } aftercare 블록 안에 작성하세요.'
          );
        }
        body.push(stmt);
      } catch (err) {
        if (!(err instanceof ParseBailout)) throw err;
        this.synchronize(beforePos);
        if (this.pos === beforePos && !this.check('EOF')) {
          this.advanceToken();
        }
      }
      this.skipSemicolons();
    }
    return { type: 'Program', body };
  }

  parseSingleExpr() {
    this.parenDepth++;
    let expr;
    try {
      expr = this.parseExpression();
    } finally {
      this.parenDepth--;
    }
    if (!this.check('EOF')) {
      const tok = this.current();
      this.report(tok, `LustSyntaxError: 보간 표현식 뒤에 예상치 못한 토큰 '${tok.value}'가 있습니다.`);
    }
    return expr;
  }

  parseBlock() {
    const lb = this.expect('LBRACE', "'{'가 필요합니다.");
    this.blockDepth++;
    const savedParen = this.parenDepth;
    this.parenDepth = 0;
    const stmts = [];
    try {
      this.skipSemicolons();
      while (!this.check('RBRACE') && !this.check('EOF')) {
        const beforePos = this.pos;
        try {
          stmts.push(this.parseStatement());
        } catch (err) {
          if (!(err instanceof ParseBailout)) throw err;
          this.synchronize(beforePos);
          if (this.check('RBRACE')) break;
          if (this.pos === beforePos && !this.check('EOF')) {
            this.advanceToken();
          }
        }
        this.skipSemicolons();
      }
      const rb = this.expect('RBRACE', "블록을 닫는 '}'가 필요합니다.");
      return { stmts, start: lb.start, end: rb.end };
    } finally {
      this.parenDepth = savedParen;
      this.blockDepth--;
    }
  }

  parseLoopBlock() {
    this.loopDepth++;
    try {
      return this.parseBlock();
    } finally {
      this.loopDepth--;
    }
  }

  parseFuncBlock() {
    const savedLoop = this.loopDepth;
    this.loopDepth = 0;
    this.funcDepth++;
    try {
      return this.parseBlock();
    } finally {
      this.funcDepth--;
      this.loopDepth = savedLoop;
    }
  }

  parseStatement() {
    const tok = this.current();
    switch (tok.kind) {
      case 'AT': return this.parseDecoratedPosition();
      case 'FOREPLAY': return this.parseForeplay();
      case 'INVITE': return this.parseInvite();
      case 'FROM': return this.parseFromInvite();
      case 'LOCKED': return this.parseLockedDecl();
      case 'TOUCH':
      case 'CHASTITY': return this.parseVarDecl();
      case 'PROBE':
      case 'TEASE': return this.parseTease();
      case 'FANTASY': return this.parseFantasy();
      case 'THRUST': return this.parseThrust();
      case 'CARESS': return this.parseCaress();
      case 'DEEPER':
      case 'SAFEWORD': {
        this.advanceToken();
        if (this.loopDepth <= 0) {
          this.report(tok, `LustSyntaxError: '${tok.value}'는 반복문(thrust/caress) 내부에서만 사용할 수 있습니다.`);
        }
        return { type: tok.kind === 'DEEPER' ? 'DeeperStmt' : 'SafewordStmt', start: tok.start, end: tok.end, line: tok.line };
      }
      case 'POSE':
      case 'POSITION': return this.parsePosition(false, false);
      case 'CONTRACT': return this.parseContract();
      case 'DOM':
      case 'ROLE': return this.parseRole();
      case 'CLIMAX': return this.parseClimax();
      case 'BEG': return this.parseBeg();
      case 'SPANK': return this.parseSpank();
      default: return this.parseExprOrAssignStmt();
    }
  }

  parseDecoratorStep(state) {
    const atTok = this.previous();
    const dTok = this.expect('IDENT', "'@' 뒤에 데코레이터 이름이 필요합니다.");
    if (dTok.value === 'gag') {
      if (state.gag) this.report(atTok, 'LustSyntaxError: @gag 데코레이터가 중복 적용되었습니다.');
      state.gag = true;
    } else if (dTok.value === 'blindfold') {
      if (state.blindfold) this.report(atTok, 'LustSyntaxError: @blindfold 데코레이터가 중복 적용되었습니다.');
      state.blindfold = true;
    } else {
      this.report(dTok, `LustSyntaxError: 지원하지 않는 데코레이터입니다: '@${dTok.value}' (@gag, @blindfold만 지원)`);
    }
  }

  parseDecoratedPosition() {
    const state = { gag: false, blindfold: false };
    while (this.match('AT')) {
      this.parseDecoratorStep(state);
    }
    if (!this.check('POSE') && !this.check('POSITION')) {
      this.report(this.current(), 'LustSyntaxError: 데코레이터(@gag/@blindfold) 뒤에는 pose(position) 선언이 와야 합니다.');
      throw new ParseBailout();
    }
    return this.parsePosition(state.gag, state.blindfold);
  }

  parseForeplay() {
    const tok = this.expect('FOREPLAY', "'foreplay'가 필요합니다.");
    if (this.blockDepth > 0) {
      this.report(tok, "LustSyntaxError: 'foreplay' 블록은 파일 최상위 레벨에서만 사용할 수 있습니다.");
    } else if (this.seenForeplay) {
      this.report(tok, "LustSyntaxError: 한 파일에 'foreplay' 블록은 하나만 정의할 수 있습니다.");
    } else {
      this.seenForeplay = true;
    }
    const prevInForeplay = this.inForeplay;
    this.inForeplay = true;
    let block;
    try {
      block = this.parseBlock();
    } finally {
      this.inForeplay = prevInForeplay;
    }
    const afterTok = this.match('AFTERCARE');
    return {
      type: 'ForeplayStmt',
      body: block.stmts,
      hasAftercare: Boolean(afterTok),
      blockEnd: block.end,
      keywordEnd: tok.end,
      start: tok.start,
      end: afterTok ? afterTok.end : block.end,
      line: tok.line,
    };
  }

  parseInvite() {
    const tok = this.expect('INVITE', "'invite'가 필요합니다.");
    const pathTok = this.expect('STRING', 'invite 뒤에는 모듈 경로 문자열이 필요합니다.');
    let aliasTok = null;
    if (this.match('AS')) {
      aliasTok = this.expect('IDENT', "'as' 뒤에 모듈 별칭(식별자)이 필요합니다.");
    }
    return {
      type: 'InviteStmt',
      modulePath: pathTok.value,
      pathStart: pathTok.start,
      pathEnd: pathTok.end,
      alias: aliasTok ? aliasTok.value : null,
      aliasTok,
      start: tok.start,
      end: (aliasTok || pathTok).end,
      line: tok.line,
    };
  }

  parseFromInvite() {
    const tok = this.expect('FROM', "'from'이 필요합니다.");
    const pathTok = this.expect('STRING', 'from 뒤에는 모듈 경로 문자열이 필요합니다.');
    this.expect('INVITE', "from 모듈 경로 뒤에 'invite'가 필요합니다.");
    const hasParens = Boolean(this.match('LPAREN'));
    const items = [];
    while (true) {
      if (hasParens && this.check('RPAREN')) break;
      const origTok = this.expectAttrName('가져올 멤버 이름(식별자)이 필요합니다.');
      let bindTok = origTok;
      if (this.match('AS')) {
        bindTok = this.expect('IDENT', "'as' 뒤에 별칭(식별자)이 필요합니다.");
      } else if (origTok.kind !== 'IDENT') {
        this.report(origTok, `LustSyntaxError: 예약어 멤버 '${origTok.value}'를 from invite로 가져올 때는 'as 별칭'을 지정해야 합니다.`);
      }
      items.push({ orig: origTok.value, origTok, bind: bindTok.value, bindTok });
      if (!this.match('COMMA')) break;
    }
    const rp = hasParens ? this.expect('RPAREN', "')'가 필요합니다.") : null;
    if (items.length === 0) {
      this.report(tok, 'LustSyntaxError: from ... invite에는 최소 1개의 멤버 이름이 필요합니다.');
    }
    return {
      type: 'FromInviteStmt',
      modulePath: pathTok.value,
      pathStart: pathTok.start,
      pathEnd: pathTok.end,
      items,
      start: tok.start,
      end: rp ? rp.end : items.length ? items[items.length - 1].bindTok.end : pathTok.end,
      line: tok.line,
    };
  }

  parseLockedDecl() {
    const tok = this.expect('LOCKED', "'locked'가 필요합니다.");
    if (this.blockDepth > 0) {
      this.report(tok, "LustSyntaxError: 최상위 'locked' 비공개 선언은 모듈 최상위 레벨(foreplay 바깥)에서만 사용할 수 있습니다.");
    }
    const cur = this.current().kind;
    let decl;
    if (cur === 'TOUCH' || cur === 'CHASTITY') decl = this.parseVarDecl();
    else if (cur === 'POSE' || cur === 'POSITION') decl = this.parsePosition(false, false);
    else if (cur === 'AT') decl = this.parseDecoratedPosition();
    else if (cur === 'DOM' || cur === 'ROLE') decl = this.parseRole();
    else if (cur === 'CONTRACT') decl = this.parseContract();
    else {
      this.report(this.current(), "LustSyntaxError: 'locked' 뒤에는 touch, chastity, pose, role 또는 contract 선언만 올 수 있습니다.");
      throw new ParseBailout();
    }
    return { type: 'LockedDeclStmt', decl, start: tok.start, end: decl.end, line: tok.line };
  }

  parseVarDecl(allowKeywordName = false) {
    const tok = this.advanceToken();
    const isConst = tok.kind === 'CHASTITY';
    const nameTok = allowKeywordName
      ? this.expectAttrName('변수 이름이 필요합니다.')
      : this.expect('IDENT', '변수 이름이 필요합니다.');
    let value = null;
    let end = nameTok.end;
    if (this.match('ASSIGN')) {
      value = this.parseExpression();
      end = value.end;
    } else if (isConst) {
      this.report(tok, `LustSyntaxError: chastity 상수 '${nameTok.value}' 선언에는 '= 초기값'이 필수입니다.`);
    }
    return {
      type: 'VarDeclStmt',
      name: nameTok.value,
      nameTok,
      value,
      isConst,
      start: tok.start,
      end,
      line: tok.line,
    };
  }

  parseTease() {
    if (!this.match('PROBE', 'TEASE')) {
      this.report(this.current(), "LustSyntaxError: 'probe'가 필요합니다.");
      throw new ParseBailout();
    }
    const tok = this.previous();
    const condition = this.parseExpression();
    const thenBlock = this.parseBlock();
    let elseBody = null;
    let elseKwKind = null;
    let elseKwStart = null;
    let elseKwEnd = null;
    let elseStart = null;
    let elseEnd = null;
    let end = thenBlock.end;
    if (this.match('DENY', 'ROUGH')) {
      const elseTok = this.previous();
      elseKwKind = elseTok.kind;
      elseKwStart = elseTok.start;
      elseKwEnd = elseTok.end;
      if (this.check('PROBE') || this.check('TEASE')) {
        const nextTease = this.parseTease();
        elseBody = [nextTease];
        elseStart = nextTease.start;
        elseEnd = nextTease.end;
        end = nextTease.end;
      } else {
        const eb = this.parseBlock();
        elseBody = eb.stmts;
        elseStart = eb.start;
        elseEnd = eb.end;
        end = eb.end;
      }
    }
    return {
      type: 'TeaseStmt',
      kwKind: tok.kind,
      kwStart: tok.start,
      kwEnd: tok.end,
      elseKwKind,
      elseKwStart,
      elseKwEnd,
      condition,
      thenBody: thenBlock.stmts,
      thenStart: thenBlock.start,
      thenEnd: thenBlock.end,
      elseBody,
      elseStart,
      elseEnd,
      start: tok.start,
      end,
      line: tok.line,
    };
  }

  parseFantasy() {
    const tok = this.expect('FANTASY', "'fantasy'가 필요합니다.");
    const subject = this.parseExpression();
    this.expect('LBRACE', "fantasy 본문을 여는 '{'가 필요합니다.");
    const scenes = [];
    let defaultBody = null;
    let defaultStart = null;
    let defaultEnd = null;
    let defaultKwKind = null;
    let defaultKwStart = null;
    let defaultKwEnd = null;
    this.skipSemicolons();
    while (!this.check('RBRACE') && !this.check('EOF')) {
      if (this.match('SCENE')) {
        const sTok = this.previous();
        if (defaultBody !== null) {
          this.report(sTok, "LustSyntaxError: 'deny'(rough) 기본 분기 뒤에 추가 'scene' 분기를 둘 수 없습니다.");
        }
        const values = [this.parseExpression()];
        while (this.match('COMMA')) {
          values.push(this.parseExpression());
        }
        const b = this.parseBlock();
        scenes.push({ values, body: b.stmts, start: b.start, end: b.end });
      } else if (this.match('DENY', 'ROUGH')) {
        const rTok = this.previous();
        if (defaultBody !== null) {
          this.report(rTok, "LustSyntaxError: fantasy 블록에 'deny'(rough) 기본 분기는 한 번만 둘 수 있습니다.");
        }
        defaultKwKind = rTok.kind;
        defaultKwStart = rTok.start;
        defaultKwEnd = rTok.end;
        const db = this.parseBlock();
        defaultBody = db.stmts;
        defaultStart = db.start;
        defaultEnd = db.end;
      } else {
        this.report(this.current(), "LustSyntaxError: fantasy 블록 내부에는 'scene' 또는 'deny'(rough)만 올 수 있습니다.");
        throw new ParseBailout();
      }
      this.skipSemicolons();
    }
    const rb = this.expect('RBRACE', "fantasy 블록을 닫는 '}'가 필요합니다.");
    return {
      type: 'FantasyStmt',
      subject,
      scenes,
      defaultBody,
      defaultStart,
      defaultEnd,
      defaultKwKind,
      defaultKwStart,
      defaultKwEnd,
      start: tok.start,
      end: rb.end,
      line: tok.line,
    };
  }

  parseThrust() {
    const tok = this.expect('THRUST', "'thrust'가 필요합니다.");
    const condition = this.parseExpression();
    const block = this.parseLoopBlock();
    return { type: 'ThrustStmt', condition, body: block.stmts, bodyStart: block.start, bodyEnd: block.end, start: tok.start, end: block.end, line: tok.line };
  }

  parseCaress() {
    const tok = this.expect('CARESS', "'caress'가 필요합니다.");
    const firstTok = this.expect('IDENT', '반복 변수 이름이 필요합니다.');
    const secondTok = this.match('COMMA') ? this.expect('IDENT', '두 번째 반복 변수 이름이 필요합니다.') : null;
    if (secondTok && secondTok.value === firstTok.value) {
      this.report(secondTok, `LustSyntaxError: caress 반복 변수 이름이 중복되었습니다: '${secondTok.value}'`);
    }
    this.expect('IN', "'caress' 반복 변수 뒤에 'in'이 필요합니다.");
    const iterable = this.parseExpression();
    const block = this.parseLoopBlock();
    return {
      type: 'CaressStmt',
      firstVar: firstTok.value,
      firstTok,
      secondVar: secondTok ? secondTok.value : null,
      secondTok,
      iterable,
      body: block.stmts,
      bodyStart: block.start,
      start: tok.start,
      end: block.end,
      line: tok.line,
    };
  }

  parseParams() {
    this.expect('LPAREN', "매개변수 목록을 여는 '('가 필요합니다.");
    const params = [];
    const seen = new Set();
    let seenDefault = false;
    this.parenDepth++;
    let rp;
    try {
      while (!this.check('RPAREN')) {
        const pTok = this.expect('IDENT', '매개변수 이름이 필요합니다.');
        if (seen.has(pTok.value)) {
          this.report(pTok, `LustSyntaxError: 중복된 매개변수 이름입니다: '${pTok.value}'`);
        }
        seen.add(pTok.value);
        let defaultExpr = null;
        if (this.match('ASSIGN')) {
          seenDefault = true;
          defaultExpr = this.parseExpression();
        } else if (seenDefault) {
          this.report(pTok, 'LustSyntaxError: 기본값이 있는 매개변수 뒤에 기본값이 없는 매개변수를 둘 수 없습니다.');
        }
        params.push({ name: pTok.value, tok: pTok, defaultExpr });
        if (!this.match('COMMA')) break;
      }
      rp = this.expect('RPAREN', "매개변수 목록을 닫는 ')'가 필요합니다.");
    } finally {
      this.parenDepth--;
    }
    return { params, rpEnd: rp.end };
  }

  parsePosition(gag, blindfold, allowKeywordName = false) {
    if (!this.match('POSE', 'POSITION')) {
      this.report(this.current(), "LustSyntaxError: 'pose'가 필요합니다.");
      throw new ParseBailout();
    }
    const tok = this.previous();
    const nameTok = allowKeywordName
      ? this.expectAttrName('함수 이름이 필요합니다.')
      : this.expect('IDENT', '함수 이름이 필요합니다.');
    const { params } = this.parseParams();
    const block = this.parseFuncBlock();
    return {
      type: 'PositionDecl',
      name: nameTok.value,
      nameTok,
      kwKind: tok.kind,
      kwStart: tok.start,
      kwEnd: tok.end,
      params,
      body: block.stmts,
      bodyStart: block.start,
      bodyEnd: block.end,
      gag,
      blindfold,
      start: tok.start,
      end: block.end,
      line: tok.line,
    };
  }

  parseDottedNameExpr(firstMsg, attrMsg) {
    const firstTok = this.expect('IDENT', firstMsg);
    let full = firstTok.value;
    let expr = { type: 'VarExpr', name: firstTok.value, tok: firstTok, start: firstTok.start, end: firstTok.end, line: firstTok.line };
    while (this.match('DOT')) {
      const attrTok = this.expectAttrName(attrMsg);
      full += '.' + attrTok.value;
      expr = { type: 'MemberExpr', obj: expr, attr: attrTok.value, attrTok, start: expr.start, end: attrTok.end, line: attrTok.line };
    }
    return { full, expr, firstTok };
  }

  parseContract() {
    const tok = this.expect('CONTRACT', "'contract'가 필요합니다.");
    const nameTok = this.expect('IDENT', 'contract 이름이 필요합니다.');
    this.expect('LBRACE', "contract 본문을 여는 '{'가 필요합니다.");
    const methods = [];
    const seenMethods = new Set();
    this.skipSemicolons();
    while (!this.check('RBRACE') && !this.check('EOF')) {
      const mStart = this.current().start;
      if (this.match('EXPOSED')) {
        if (this.check('EXPOSED')) {
          this.report(this.current(), "LustSyntaxError: 'exposed' 수식어는 메서드당 한 번만 지정할 수 있습니다.");
        }
      }
      if (!this.match('POSE', 'POSITION')) {
        this.report(this.current(), "LustSyntaxError: contract 내부에는 '[exposed] pose 이름(매개변수)' 형식의 메서드 규약만 선언할 수 있습니다.");
        throw new ParseBailout();
      }
      const kwTok = this.previous();
      const mTok = this.expectAttrName('규약 메서드 이름이 필요합니다.');
      if (seenMethods.has(mTok.value)) {
        this.report(mTok, `LustSyntaxError: contract '${nameTok.value}'에 메서드 '${mTok.value}'가 중복 선언되었습니다.`);
      }
      seenMethods.add(mTok.value);
      const { params, rpEnd } = this.parseParams();
      methods.push({ name: mTok.value, nameTok: mTok, kwKind: kwTok.kind, kwStart: kwTok.start, kwEnd: kwTok.end, params, start: mStart, end: rpEnd });
      this.skipSemicolons();
    }
    const rb = this.expect('RBRACE', "contract 본문을 닫는 '}'가 필요합니다.");
    return { type: 'ContractDecl', name: nameTok.value, nameTok, methods, start: tok.start, end: rb.end, line: tok.line };
  }

  parseRole() {
    const startTok = this.current();
    const isDom = Boolean(this.match('DOM'));
    this.expect('ROLE', "'role' 키워드가 필요합니다.");
    const nameTok = this.expect('IDENT', 'role 이름이 필요합니다.');
    let parentName = null;
    let parentExpr = null;
    if (this.match('SUB')) {
      const res = this.parseDottedNameExpr('상속받을 상위 dom role 이름이 필요합니다.', '상위 dom role 속성 이름이 필요합니다.');
      parentName = res.full;
      parentExpr = res.expr;
    }
    const contracts = [];
    const contractExprs = [];
    if (this.match('SUBMITS_TO')) {
      while (true) {
        const res = this.parseDottedNameExpr('이행할 contract 이름이 필요합니다.', 'contract 속성 이름이 필요합니다.');
        contracts.push(res.full);
        contractExprs.push(res.expr);
        if (!this.match('COMMA')) break;
      }
    }
    this.expect('LBRACE', "role 본문을 여는 '{'가 필요합니다.");
    const fields = [];
    const methods = [];
    const seenInstFields = new Map();
    const seenStaticFields = new Map();
    const seenInstMethods = new Set();
    const seenStaticMethods = new Set();
    this.skipSemicolons();
    while (!this.check('RBRACE') && !this.check('EOF')) {
      const decState = { gag: false, blindfold: false };
      let visSet = false;
      let isOverride = false;
      let isStatic = false;
      let visibility = 'exposed';
      while (true) {
        if (this.match('AT')) {
          this.parseDecoratorStep(decState);
        } else if (this.match('EXPOSED', 'INTIMATE', 'LOCKED')) {
          if (visSet) this.report(this.previous(), 'LustSyntaxError: 접근 제어자는 멤버당 한 번만 지정할 수 있습니다.');
          visibility = this.previous().value;
          visSet = true;
        } else if (this.match('OBEY')) {
          if (isOverride) this.report(this.previous(), "LustSyntaxError: 'obey' 수식어는 멤버당 한 번만 지정할 수 있습니다.");
          isOverride = true;
        } else if (this.match('FREEUSE')) {
          if (isStatic) this.report(this.previous(), "LustSyntaxError: 'freeuse' 수식어는 멤버당 한 번만 지정할 수 있습니다.");
          isStatic = true;
        } else {
          break;
        }
      }
      const cur = this.current();
      if (cur.kind === 'TOUCH' || cur.kind === 'CHASTITY') {
        if (decState.gag || decState.blindfold || isOverride) {
          this.report(cur, 'LustSyntaxError: 데코레이터(@)와 obey는 pose(position) 메서드 선언에만 붙일 수 있습니다.');
        }
        const vd = this.parseVarDecl(true);
        const seenMap = isStatic ? seenStaticFields : seenInstFields;
        const otherMethods = isStatic ? seenStaticMethods : seenInstMethods;
        if (otherMethods.has(vd.name)) {
          const kindLabel = isStatic ? 'freeuse(정적)' : '인스턴스';
          this.report(vd.nameTok, `LustSyntaxError: role '${nameTok.value}'에 같은 이름의 ${kindLabel} 메서드와 필드 '${vd.name}'를 함께 선언할 수 없습니다.`);
        }
        if (seenMap.has(vd.name)) {
          if (!seenMap.get(vd.name)) {
            const kindLabel = isStatic ? 'freeuse(정적) 필드' : '인스턴스 필드';
            this.report(vd.nameTok, `LustSyntaxError: role '${nameTok.value}'에 ${kindLabel} '${vd.name}'가 중복 선언되었습니다.`);
          }
        } else {
          seenMap.set(vd.name, vd.isConst);
        }
        fields.push({
          type: 'RoleFieldDecl',
          name: vd.name,
          nameTok: vd.nameTok,
          init: vd.value,
          isConst: vd.isConst,
          visibility,
          isStatic,
          start: vd.start,
          end: vd.end,
          line: vd.line,
        });
      } else if (cur.kind === 'POSE' || cur.kind === 'POSITION') {
        if (isStatic && isOverride) {
          this.report(cur, 'LustSyntaxError: freeuse(정적) 메서드는 obey로 오버라이드할 수 없습니다.');
        }
        const pd = this.parsePosition(decState.gag, decState.blindfold, true);
        if (isStatic && (pd.name === 'init' || pd.name === 'moan_as')) {
          this.report(pd.nameTok, `LustSyntaxError: 특수 메서드 '${pd.name}'는 freeuse(정적)로 선언할 수 없습니다.`);
        }
        const seenSet = isStatic ? seenStaticMethods : seenInstMethods;
        const otherFields = isStatic ? seenStaticFields : seenInstFields;
        if (otherFields.has(pd.name)) {
          const kindLabel = isStatic ? 'freeuse(정적)' : '인스턴스';
          this.report(pd.nameTok, `LustSyntaxError: role '${nameTok.value}'에 같은 이름의 ${kindLabel} 필드와 메서드 '${pd.name}'를 함께 선언할 수 없습니다.`);
        }
        if (seenSet.has(pd.name)) {
          const kindLabel = isStatic ? 'freeuse(정적) 메서드' : '메서드';
          this.report(pd.nameTok, `LustSyntaxError: role '${nameTok.value}'에 ${kindLabel} '${pd.name}'가 중복 선언되었습니다.`);
        }
        seenSet.add(pd.name);
        methods.push({
          type: 'RoleMethodDecl',
          name: pd.name,
          nameTok: pd.nameTok,
          kwKind: pd.kwKind,
          kwStart: pd.kwStart,
          kwEnd: pd.kwEnd,
          params: pd.params,
          body: pd.body,
          bodyStart: pd.bodyStart,
          bodyEnd: pd.bodyEnd,
          gag: pd.gag,
          blindfold: pd.blindfold,
          visibility,
          isOverride,
          isStatic,
          start: pd.start,
          end: pd.end,
          line: pd.line,
        });
      } else {
        this.report(cur, 'LustSyntaxError: role 본문에는 필드(touch/chastity) 또는 메서드(pose)만 선언할 수 있습니다.');
        throw new ParseBailout();
      }
      this.skipSemicolons();
    }
    const rb = this.expect('RBRACE', "role 본문을 닫는 '}'가 필요합니다.");
    return {
      type: 'RoleDecl',
      name: nameTok.value,
      nameTok,
      isDom,
      parentName,
      parentExpr,
      contracts,
      contractExprs,
      fields,
      methods,
      start: startTok.start,
      end: rb.end,
      line: startTok.line,
    };
  }

  parseClimax() {
    const tok = this.expect('CLIMAX', "'climax'가 필요합니다.");
    if (this.funcDepth <= 0 && !this.inForeplay) {
      this.report(tok, "LustSyntaxError: 'climax'는 pose(position), 화살표 함수(->) 또는 foreplay 블록 내부에서만 사용할 수 있습니다.");
    }
    let val = null;
    if (!this.check('RBRACE') && !this.check('SEMI') && !this.check('EOF') && this.sameLineAsPrev()) {
      val = this.parseExpression();
    }
    return { type: 'ClimaxStmt', value: val, start: tok.start, end: val ? val.end : tok.end, line: tok.line };
  }

  validateSootheStmts(stmts, inLoop) {
    for (const s of stmts) {
      if (!s) continue;
      if (s.type === 'ClimaxStmt') {
        this.report(s, "LustSyntaxError: 'soothe' 블록에서는 'climax'로 바깥 함수나 foreplay로 빠져나갈 수 없습니다.");
      } else if ((s.type === 'SafewordStmt' || s.type === 'DeeperStmt') && !inLoop) {
        const kw = s.type === 'SafewordStmt' ? 'safeword' : 'deeper';
        this.report(s, `LustSyntaxError: 'soothe' 블록에서는 '${kw}'로 바깥 반복문을 빠져나갈 수 없습니다.`);
      } else if (s.type === 'TeaseStmt') {
        this.validateSootheStmts(s.thenBody, inLoop);
        if (s.elseBody) this.validateSootheStmts(s.elseBody, inLoop);
      } else if (s.type === 'FantasyStmt') {
        for (const br of s.scenes) this.validateSootheStmts(br.body, inLoop);
        if (s.defaultBody) this.validateSootheStmts(s.defaultBody, inLoop);
      } else if (s.type === 'ThrustStmt' || s.type === 'CaressStmt') {
        this.validateSootheStmts(s.body, true);
      } else if (s.type === 'BegPunishStmt') {
        this.validateSootheStmts(s.tryBody, inLoop);
        for (const p of s.punishClauses) this.validateSootheStmts(p.body, inLoop);
        if (s.sootheBody) this.validateSootheStmts(s.sootheBody, inLoop);
      }
    }
  }

  parseBeg() {
    const tok = this.expect('BEG', "'beg'가 필요합니다.");
    const tryBlock = this.parseBlock();
    const punishClauses = [];
    let hasCatchAll = false;
    let end = tryBlock.end;

    while (this.match('PUNISH')) {
      const pTok = this.previous();
      if (hasCatchAll) {
        this.report(pTok, 'LustSyntaxError: 전체 예외를 포착하는 punish (err) 뒤에 추가 punish 블록을 둘 수 없습니다.');
      }
      this.expect('LPAREN', "'punish' 뒤에 '('가 필요합니다.");
      const firstTok = this.expect('IDENT', '예외 변수 또는 예외 타입 이름이 필요합니다.');
      let errTypes = null;
      let errNameTok;
      if (this.check('COMMA') || this.check('AS')) {
        errTypes = [firstTok];
        while (this.match('COMMA')) {
          errTypes.push(this.expect('IDENT', '예외 타입 이름이 필요합니다.'));
        }
        this.expect('AS', "예외 타입 지정 뒤에는 'as 변수명'이 필요합니다.");
        errNameTok = this.expect('IDENT', '예외 변수 이름이 필요합니다.');
      } else {
        errNameTok = firstTok;
        hasCatchAll = true;
      }
      this.expect('RPAREN', "')'가 필요합니다.");
      const pBlock = this.parseBlock();
      end = pBlock.end;
      punishClauses.push({ errTypes, errName: errNameTok.value, errNameTok, body: pBlock.stmts, start: pTok.start, end: pBlock.end, line: pTok.line });
    }

    let sootheBody = null;
    let sootheStart = null;
    let sootheEnd = null;
    if (this.match('SOOTHE')) {
      const sBlock = this.parseBlock();
      sootheBody = sBlock.stmts;
      sootheStart = sBlock.start;
      sootheEnd = sBlock.end;
      end = sBlock.end;
      this.validateSootheStmts(sootheBody, false);
    }

    if (punishClauses.length === 0 && sootheBody === null) {
      this.report(this.current(), "LustSyntaxError: 'beg' 블록 뒤에는 'punish' 또는 'soothe'가 필요합니다.");
    }
    return {
      type: 'BegPunishStmt',
      tryBody: tryBlock.stmts,
      tryStart: tryBlock.start,
      tryEnd: tryBlock.end,
      punishClauses,
      sootheBody,
      sootheStart,
      sootheEnd,
      start: tok.start,
      end,
      line: tok.line,
    };
  }

  parseSpank() {
    const tok = this.expect('SPANK', "'spank'가 필요합니다.");
    let val = null;
    if (!this.check('RBRACE') && !this.check('SEMI') && !this.check('EOF') && this.sameLineAsPrev()) {
      val = this.parseExpression();
    }
    return { type: 'SpankStmt', value: val, start: tok.start, end: val ? val.end : tok.end, line: tok.line };
  }

  parseExprOrAssignStmt() {
    const expr = this.parseExpression();
    const isGrouped = this.previous().kind === 'RPAREN';
    if (this.match('ASSIGN')) {
      const tok = this.previous();
      if (isGrouped || !['VarExpr', 'IndexExpr', 'MemberExpr'].includes(expr.type)) {
        this.report(tok, "LustSyntaxError: 대입('=')의 왼쪽은 변수, 속성 또는 인덱스 접근이어야 합니다.");
      }
      const val = this.parseExpression();
      return { type: 'AssignStmt', target: expr, value: val, start: expr.start, end: val.end, line: tok.line };
    }
    if (COMPOUND_OPS.has(this.current().kind)) {
      const opTok = this.advanceToken();
      if (isGrouped || !['VarExpr', 'IndexExpr', 'MemberExpr'].includes(expr.type)) {
        this.report(opTok, `LustSyntaxError: 복합 대입('${opTok.value}')의 왼쪽은 변수, 속성 또는 인덱스 접근이어야 합니다.`);
      }
      const val = this.parseExpression();
      return { type: 'CompoundAssignStmt', target: expr, op: opTok.value, value: val, start: expr.start, end: val.end, line: opTok.line };
    }
    if ((this.check('HARDER') || this.check('GENTLER')) && this.sameLineAsPrev()) {
      const opTok = this.advanceToken();
      if (isGrouped || !['VarExpr', 'IndexExpr', 'MemberExpr'].includes(expr.type)) {
        this.report(opTok, `LustSyntaxError: '${opTok.value}'는 변수, 속성 또는 인덱스 접근에만 사용할 수 있습니다.`);
      }
      return { type: 'PostfixMutateStmt', target: expr, op: opTok.value, start: expr.start, end: opTok.end, line: opTok.line };
    }
    return { type: 'ExprStmt', expr, start: expr.start, end: expr.end, line: expr.line };
  }

  // --- Expressions ---
  parseLeftAssoc(subFn, ...kinds) {
    let expr = subFn();
    while (this.match(...kinds)) {
      const tok = this.previous();
      const right = subFn();
      expr = { type: 'BinaryExpr', op: tok.value, left: expr, right, start: expr.start, end: right.end, line: tok.line };
    }
    return expr;
  }

  parseExpression() {
    if (this.check('IDENT') && this.peek(1).kind === 'ARROW') {
      const paramTok = this.advanceToken();
      this.advanceToken();
      return this.parseLambdaBody([{ name: paramTok.value, tok: paramTok, defaultExpr: null }], paramTok.start, paramTok.line);
    }
    if (this.match('ONE_NIGHT')) {
      const tok = this.previous();
      const lpStart = this.check('LPAREN') ? this.current().start : tok.end;
      const { params } = this.parseParams();
      this.expect('ARROW', "one_night 매개변수 뒤에 '->'가 필요합니다.");
      return this.parseLambdaBody(params, tok.start, tok.line, {
        legacyKwStart: tok.start,
        legacyKwEnd: tok.end,
        legacyRemoveEnd: lpStart,
      });
    }
    if (this.check('LPAREN') && this.looksLikeArrowLambda()) {
      const tok = this.current();
      const { params } = this.parseParams();
      this.expect('ARROW', "화살표 함수 매개변수 뒤에 '->'가 필요합니다.");
      return this.parseLambdaBody(params, tok.start, tok.line);
    }
    const cond = this.parseOr();
    if (this.match('QUESTION')) {
      const tok = this.previous();
      const tExpr = this.parseExpression();
      this.expect('COLON', "삼항 연산자 '?' 뒤에 ':'가 필요합니다.");
      const fExpr = this.parseExpression();
      return { type: 'TernaryExpr', condition: cond, trueExpr: tExpr, falseExpr: fExpr, start: cond.start, end: fExpr.end, line: tok.line };
    }
    return cond;
  }

  parseOr() { return this.parseLeftAssoc(() => this.parseAnd(), 'OR'); }
  parseAnd() { return this.parseLeftAssoc(() => this.parseNot(), 'AND'); }

  parseNot() {
    if (this.match('NOT')) {
      const tok = this.previous();
      const operand = this.parseNot();
      return { type: 'UnaryExpr', op: 'not', operand, start: tok.start, end: operand.end, line: tok.line };
    }
    return this.parseEquality();
  }

  parseEquality() { return this.parseLeftAssoc(() => this.parseComparison(), 'EQ', 'NEQ'); }

  parseComparison() {
    let expr = this.parseRange();
    if (this.match('LT', 'LTE', 'GT', 'GTE', 'IN')) {
      const tok = this.previous();
      const right = this.parseRange();
      expr = { type: 'BinaryExpr', op: tok.value, left: expr, right, start: expr.start, end: right.end, line: tok.line };
    } else if (this.check('NOT') && this.peek(1).kind === 'IN') {
      const tok = this.advanceToken();
      this.advanceToken();
      const right = this.parseRange();
      expr = { type: 'BinaryExpr', op: 'not in', left: expr, right, start: expr.start, end: right.end, line: tok.line };
    } else if (this.match('FITS')) {
      const tok = this.previous();
      const target = this.parseRange();
      expr = { type: 'FitsExpr', expr, target, start: expr.start, end: target.end, line: tok.line };
    }
    return expr;
  }

  parseRange() {
    if (this.match('EDGING', 'TILL', 'ALL_THE_WAY')) {
      const tok = this.previous();
      const endExpr = this.parseBitOr();
      const stepExpr = this.match('PACE') ? this.parseBitOr() : null;
      return {
        type: 'RangeExpr',
        startExpr: { type: 'LiteralExpr', value: 0, kind: 'NUMBER', start: tok.start, end: tok.end, line: tok.line },
        endExpr,
        inclusive: tok.kind !== 'EDGING',
        stepExpr,
        opKind: tok.kind,
        opStart: tok.start,
        opEnd: tok.end,
        start: tok.start,
        end: (stepExpr || endExpr).end,
        line: tok.line,
      };
    }
    let expr = this.parseBitOr();
    if (this.match('EDGING', 'TILL', 'ALL_THE_WAY')) {
      const tok = this.previous();
      const endExpr = this.parseBitOr();
      const stepExpr = this.match('PACE') ? this.parseBitOr() : null;
      expr = {
        type: 'RangeExpr',
        startExpr: expr,
        endExpr,
        inclusive: tok.kind !== 'EDGING',
        stepExpr,
        opKind: tok.kind,
        opStart: tok.start,
        opEnd: tok.end,
        start: expr.start,
        end: (stepExpr || endExpr).end,
        line: tok.line,
      };
    }
    return expr;
  }

  parseBitOr() { return this.parseLeftAssoc(() => this.parseBitXor(), 'PIPE'); }
  parseBitXor() { return this.parseLeftAssoc(() => this.parseBitAnd(), 'CARET'); }
  parseBitAnd() { return this.parseLeftAssoc(() => this.parseShift(), 'AMP'); }
  parseShift() { return this.parseLeftAssoc(() => this.parseTerm(), 'LSHIFT', 'RSHIFT'); }
  parseTerm() {
    let expr = this.parseFactor();
    while ((this.check('PLUS') || this.check('MINUS')) && (this.parenDepth > 0 || this.sameLineAsPrev())) {
      const tok = this.advanceToken();
      const right = this.parseFactor();
      expr = { type: 'BinaryExpr', op: tok.value, left: expr, right, start: expr.start, end: right.end, line: tok.line };
    }
    return expr;
  }
  parseFactor() { return this.parseLeftAssoc(() => this.parseCast(), 'STAR', 'SLASH', 'FLOORDIV', 'MOD'); }

  parseCast() {
    let expr = this.parseUnary();
    while (this.match('AS', 'ROLEPLAY_AS')) {
      const tok = this.previous();
      const typeTok = this.expect('IDENT', `'${tok.value}' 뒤에 대상 타입 이름이 필요합니다.`);
      if (!Object.prototype.hasOwnProperty.call(CAST_TYPES, typeTok.value)) {
        this.report(typeTok, `LustSyntaxError: 알 수 없는 형변환(${tok.value}) 대상 타입 '${typeTok.value}'입니다 (String, Number, Bool, List, Harem 지원).`);
      }
      expr = {
        type: 'CastExpr',
        expr,
        targetType: typeTok.value,
        typeTok,
        opKind: tok.kind,
        opStart: tok.start,
        opEnd: tok.end,
        start: expr.start,
        end: typeTok.end,
        line: tok.line,
      };
    }
    return expr;
  }

  parseUnary() {
    if (this.match('PLUS', 'MINUS', 'TILDE')) {
      const tok = this.previous();
      const operand = this.parseUnary();
      return { type: 'UnaryExpr', op: tok.value, operand, start: tok.start, end: operand.end, line: tok.line };
    }
    const expr = this.parsePostfix();
    if (this.match('POW')) {
      const tok = this.previous();
      const right = this.parseUnary();
      return { type: 'BinaryExpr', op: '**', left: expr, right, start: expr.start, end: right.end, line: tok.line };
    }
    return expr;
  }

  parsePostfix() {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match('DOT')) {
        const attrTok = this.expectAttrName("'.' 뒤에 속성 또는 메서드 이름이 필요합니다.");
        expr = { type: 'MemberExpr', obj: expr, attr: attrTok.value, attrTok, start: expr.start, end: attrTok.end, line: attrTok.line };
      } else if (this.check('LPAREN') && this.sameLineAsPrev()) {
        const lp = this.advanceToken();
        const { args, rpEnd } = this.parseCallArgs();
        expr = { type: 'CallExpr', callee: expr, args, start: expr.start, end: rpEnd, line: lp.line };
      } else if (this.check('LBRACKET') && this.sameLineAsPrev()) {
        const lb = this.advanceToken();
        this.parenDepth++;
        let index;
        let rb;
        try {
          index = this.parseExpression();
          rb = this.expect('RBRACKET', "인덱스를 닫는 ']'가 필요합니다.");
        } finally {
          this.parenDepth--;
        }
        expr = { type: 'IndexExpr', obj: expr, index, start: expr.start, end: rb.end, line: lb.line };
      } else {
        break;
      }
    }
    return expr;
  }

  parseCallArgs() {
    const args = [];
    let seenKw = false;
    this.parenDepth++;
    let rp;
    try {
      while (!this.check('RPAREN')) {
        if (this.check('IDENT') && this.peek(1).kind === 'ASSIGN') {
          const nameTok = this.advanceToken();
          this.advanceToken();
          seenKw = true;
          const val = this.parseExpression();
          args.push({ type: 'KeywordArg', name: nameTok.value, nameTok, value: val, start: nameTok.start, end: val.end, line: nameTok.line });
        } else {
          if (seenKw) {
            this.report(this.current(), 'LustSyntaxError: 키워드 인자 뒤에 위치 인자를 둘 수 없습니다.');
          }
          args.push(this.parseExpression());
        }
        if (!this.match('COMMA')) break;
      }
      rp = this.expect('RPAREN', "함수 호출을 닫는 ')'가 필요합니다.");
    } finally {
      this.parenDepth--;
    }
    return { args, rpEnd: rp.end };
  }

  looksLikeDictLiteral() {
    if (!this.check('LBRACE')) return false;
    let i = this.pos + 1;
    if (i >= this.tokens.length) return false;
    if (this.tokens[i].kind === 'RBRACE') return false;
    const stmtStarters = new Set([
      'FOREPLAY', 'TOUCH', 'CHASTITY', 'PROBE', 'TEASE', 'FANTASY', 'THRUST', 'CARESS',
      'DEEPER', 'SAFEWORD', 'POSE', 'POSITION', 'CLIMAX', 'BEG', 'SPANK', 'CONTRACT',
      'DOM', 'ROLE', 'LOCKED', 'FROM', 'INVITE', 'AT',
    ]);
    if (stmtStarters.has(this.tokens[i].kind)) return false;
    let depth = 0;
    let ternaryDepth = 0;
    while (i < this.tokens.length) {
      const kind = this.tokens[i].kind;
      if (kind === 'LPAREN' || kind === 'LBRACKET' || kind === 'LBRACE') depth++;
      else if (kind === 'RPAREN' || kind === 'RBRACKET' || kind === 'RBRACE') {
        if (depth === 0) return false;
        depth--;
      } else if (depth === 0) {
        if (kind === 'QUESTION') ternaryDepth++;
        else if (kind === 'COLON') {
          if (ternaryDepth > 0) ternaryDepth--;
          else return true;
        } else if (kind === 'SEMI' || kind === 'EOF') {
          return false;
        }
      }
      i++;
    }
    return false;
  }

  looksLikeArrowLambda() {
    if (!this.check('LPAREN')) return false;
    let depth = 0;
    for (let i = this.pos; i < this.tokens.length; i++) {
      const kind = this.tokens[i].kind;
      if (kind === 'LPAREN' || kind === 'LBRACKET' || kind === 'LBRACE') depth++;
      else if (kind === 'RPAREN' || kind === 'RBRACKET' || kind === 'RBRACE') {
        depth--;
        if (depth === 0) {
          return kind === 'RPAREN' && i + 1 < this.tokens.length && this.tokens[i + 1].kind === 'ARROW';
        }
      }
    }
    return false;
  }

  parseLambdaBody(params, start, line, extra = {}) {
    if (this.check('LBRACE') && !this.looksLikeDictLiteral()) {
      const block = this.parseFuncBlock();
      return { type: 'OneNightExpr', params, body: block.stmts, isBlock: true, start, end: block.end, line, ...extra };
    }
    const bodyExpr = this.parseExpression();
    return { type: 'OneNightExpr', params, body: bodyExpr, isBlock: false, start, end: bodyExpr.end, line, ...extra };
  }

  parsePrimary() {
    const tok = this.current();
    if (this.match('NUMBER', 'STRING')) {
      return { type: 'LiteralExpr', value: tok.value, kind: tok.kind, start: tok.start, end: tok.end, line: tok.line };
    }
    if (this.match('HARD', 'SOFT', 'DRY')) {
      return { type: 'LiteralExpr', value: tok.kind === 'HARD' ? true : tok.kind === 'SOFT' ? false : null, kind: tok.kind, start: tok.start, end: tok.end, line: tok.line };
    }
    if (this.match('MOAN_STRING')) {
      const exprAsts = [];
      for (const p of tok.value) {
        const sub = tokenize(p.source, p.offset, p.line);
        for (const d of sub.diagnostics) this.diagnostics.push(d);
        const subParser = new Parser(sub.tokens, this.diagnostics);
        try {
          exprAsts.push(subParser.parseSingleExpr());
        } catch (err) {
          if (!(err instanceof ParseBailout)) throw err;
        }
      }
      return { type: 'MoanStringExpr', exprAsts, start: tok.start, end: tok.end, line: tok.line };
    }
    if (this.match('IDENT', 'SELF')) {
      return { type: 'VarExpr', name: tok.value, tok, start: tok.start, end: tok.end, line: tok.line };
    }
    if (this.match('MASTER')) {
      if (!this.check('DOT')) {
        this.report(tok, "LustSyntaxError: 'master'는 'master.메서드(...)' 형태로만 사용할 수 있습니다.");
      }
      return { type: 'VarExpr', name: tok.value, tok, start: tok.start, end: tok.end, line: tok.line };
    }
    if (this.check('LBRACE')) {
      return this.parseDict();
    }
    if (this.match('LBRACKET')) {
      const elements = [];
      this.parenDepth++;
      let rb;
      try {
        while (!this.check('RBRACKET')) {
          elements.push(this.parseExpression());
          if (!this.match('COMMA')) break;
        }
        rb = this.expect('RBRACKET', "리스트를 닫는 ']'가 필요합니다.");
      } finally {
        this.parenDepth--;
      }
      return { type: 'ListExpr', elements, start: tok.start, end: rb.end, line: tok.line };
    }
    if (this.match('LPAREN')) {
      this.parenDepth++;
      let expr;
      let rp;
      try {
        expr = this.parseExpression();
        rp = this.expect('RPAREN', "괄호를 닫는 ')'가 필요합니다.");
      } finally {
        this.parenDepth--;
      }
      return { ...expr, start: tok.start, end: rp.end };
    }
    const tokDesc = tok.kind === 'EOF' ? '파일 끝(EOF)' : `'${tok.value}'`;
    this.report(tok, `LustSyntaxError: 예상치 못한 토큰입니다: ${tokDesc}`);
    throw new ParseBailout();
  }

  parseDict() {
    const lb = this.expect('LBRACE', "딕셔너리를 여는 '{'가 필요합니다.");
    const entries = [];
    this.parenDepth++;
    let rb;
    try {
      while (!this.check('RBRACE')) {
        const k = this.parseExpression();
        this.expect('COLON', "딕셔너리 키와 값 사이에 ':'가 필요합니다.");
        const v = this.parseExpression();
        entries.push([k, v]);
        if (!this.match('COMMA')) break;
      }
      rb = this.expect('RBRACE', "딕셔너리를 닫는 '}'가 필요합니다.");
    } finally {
      this.parenDepth--;
    }
    return { type: 'DictExpr', entries, start: lb.start, end: rb.end, line: lb.line };
  }
}

function parseLustyx(source) {
  const { tokens, diagnostics } = tokenize(source, 0, 1);
  const parser = new Parser(tokens, diagnostics);
  const ast = parser.parse();
  return { ast, tokens, diagnostics };
}

function parseExpression(source) {
  if (!source || typeof source !== 'string') return null;
  const { tokens, diagnostics } = tokenize(source, 0, 1);
  if (tokens.length === 0 || (tokens.length === 1 && tokens[0].kind === 'EOF')) return null;
  const parser = new Parser(tokens, diagnostics);
  try {
    const expr = parser.parseExpression();
    if (!parser.check('EOF')) return null;
    return { expr, diagnostics };
  } catch (err) {
    if (err instanceof ParseBailout) return null;
    throw err;
  }
}

module.exports = {
  tokenize,
  parseLustyx,
  parseExpression,
};
