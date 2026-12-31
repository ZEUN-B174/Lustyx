'use strict';

/**
 * Lustyx (.lx) v0.1.2 Lexer (Pure JS)
 * Extracted from parser.js — matches lustyx/lexer.py 1:1.
 */

const { tr } = require('../languageData');
const { ALL_KEYWORDS } = require('./spec');

const KEYWORD_SET = new Set(ALL_KEYWORDS);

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

const MAX_MOAN_DEPTH = 150;

function scanMoanExprEnd(source, pos, moanDepth = 0) {
  if (moanDepth > MAX_MOAN_DEPTH) {
    throw new RangeError('Moan-string nesting depth exceeded');
  }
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
          const [ep, ek] = scanMoanExprEnd(source, p + 1, moanDepth + 1);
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

function tokenize(source, baseOffset = 0, baseLine = 1, moanDepth = 0) {
  if (moanDepth > MAX_MOAN_DEPTH) {
    throw new RangeError('Moan-string nesting depth exceeded');
  }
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
          addDiag(diagnostics, baseOffset + startPos, baseOffset + Math.min(n, startPos + 2), tr('LustSyntaxError: 닫히지 않은 블록 주석(/* ... */)입니다.', 'LustSyntaxError: Unterminated block comment (/* ... */).'));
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
        addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr('LustSyntaxError: 닫히지 않은 raw 문자열 리터럴입니다.', 'LustSyntaxError: Unterminated raw string literal.'));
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
            addDiag(diagnostics, baseOffset + escPos, baseOffset + pos, tr('LustSyntaxError: 문자열 이스케이프 시퀀스가 끝나지 않았습니다.', 'LustSyntaxError: Unterminated string escape sequence.'));
            break;
          }
          const esc = advance();
          if (!SIMPLE_ESCAPES.has(esc)) {
            if (esc === 'x' || esc === 'u') {
              if (esc === 'u' && peek() === '{') {
                addDiag(diagnostics, baseOffset + escPos, baseOffset + pos + 1, tr("LustSyntaxError: 가변 길이 유니코드 이스케이프('\\u{...}')는 지원하지 않습니다.", "LustSyntaxError: Variable-length Unicode escape ('\\u{...}') is not supported."));
              } else {
                const width = esc === 'x' ? 2 : 4;
                const hex = source.slice(pos, pos + width);
                if (hex.length < width || ![...hex].every(isHexDigit)) {
                  addDiag(diagnostics, baseOffset + escPos, baseOffset + Math.min(n, pos + width), tr(`LustSyntaxError: 잘못된 '\\${esc}${'X'.repeat(width)}' 이스케이프 시퀀스입니다.`, `LustSyntaxError: Invalid '\\${esc}${'X'.repeat(width)}' escape sequence.`));
                } else {
                  for (let k = 0; k < width; k++) advance();
                }
              }
            } else {
              addDiag(diagnostics, baseOffset + escPos, baseOffset + pos, tr(`LustSyntaxError: 알 수 없는 문자열 이스케이프 시퀀스: '\\${esc}'`, `LustSyntaxError: Unknown string escape sequence: '\\${esc}'.`));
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
          const [endPos, errKind] = scanMoanExprEnd(source, pos, moanDepth + 1);
          if (errKind) {
            addDiag(
              diagnostics,
              baseOffset + bracePos,
              baseOffset + Math.min(n, endPos),
              errKind === 'expr'
                ? tr("LustSyntaxError: moan-string 보간 '{...}'가 닫히지 않았습니다.", "LustSyntaxError: Unterminated moan-string interpolation '{...}'.")
                : tr('LustSyntaxError: moan-string 보간 내부 리터럴 또는 주석이 닫히지 않았습니다.', 'LustSyntaxError: Unterminated literal or comment inside moan-string interpolation.')
            );
            while (pos < n) advance();
            closed = true;
            break;
          } else {
            const exprSrc = source.slice(exprStartPos, endPos - 1);
            if (!exprSrc.trim()) {
              addDiag(diagnostics, baseOffset + bracePos, baseOffset + endPos, tr("LustSyntaxError: moan-string 보간 '{}' 안의 표현식이 비어 있습니다.", "LustSyntaxError: Empty expression inside moan-string interpolation '{}'."));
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
            addDiag(diagnostics, baseOffset + rbracePos, baseOffset + pos, tr("LustSyntaxError: moan-string 안에 짝이 맞지 않는 '}'가 있습니다.", "LustSyntaxError: Unmatched '}' inside moan-string."));
          }
          continue;
        }
        advance();
      }
      if (!closed) {
        addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr('LustSyntaxError: 닫히지 않은 moan-string 리터럴입니다.', 'LustSyntaxError: Unterminated moan-string literal.'));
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
            addDiag(diagnostics, baseOffset + escPos, baseOffset + pos, tr('LustSyntaxError: 문자열 이스케이프 시퀀스가 끝나지 않았습니다.', 'LustSyntaxError: Unterminated string escape sequence.'));
            break;
          }
          const esc = advance();
          if (!SIMPLE_ESCAPES.has(esc)) {
            if (esc === 'x' || esc === 'u') {
              if (esc === 'u' && peek() === '{') {
                addDiag(diagnostics, baseOffset + escPos, baseOffset + pos + 1, tr("LustSyntaxError: 가변 길이 유니코드 이스케이프('\\u{...}')는 지원하지 않습니다.", "LustSyntaxError: Variable-length Unicode escape ('\\u{...}') is not supported."));
              } else {
                const width = esc === 'x' ? 2 : 4;
                const hex = source.slice(pos, pos + width);
                if (hex.length < width || ![...hex].every(isHexDigit)) {
                  addDiag(diagnostics, baseOffset + escPos, baseOffset + Math.min(n, pos + width), tr(`LustSyntaxError: 잘못된 '\\${esc}${'X'.repeat(width)}' 이스케이프 시퀀스입니다.`, `LustSyntaxError: Invalid '\\${esc}${'X'.repeat(width)}' escape sequence.`));
                } else {
                  for (let k = 0; k < width; k++) advance();
                }
              }
            } else {
              addDiag(diagnostics, baseOffset + escPos, baseOffset + pos, tr(`LustSyntaxError: 알 수 없는 문자열 이스케이프 시퀀스: '\\${esc}'`, `LustSyntaxError: Unknown string escape sequence: '\\${esc}'.`));
            }
          }
        }
      }
      if (!closed) {
        addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr('LustSyntaxError: 닫히지 않은 문자열 리터럴입니다.', 'LustSyntaxError: Unterminated string literal.'));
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
          addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr(`LustSyntaxError: 잘못된 0${prefix} 진수 리터럴입니다.`, `LustSyntaxError: Invalid 0${prefix} numeric literal.`));
        } else {
          const dstr = digits.join('');
          if (!dstr || dstr.startsWith('_') || dstr.endsWith('_') || dstr.includes('__')) {
            addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr(`LustSyntaxError: 잘못된 0${prefix} 진수 리터럴입니다.`, `LustSyntaxError: Invalid 0${prefix} numeric literal.`));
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
            addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr('LustSyntaxError: 잘못된 지수 표기 숫자 리터럴입니다.', 'LustSyntaxError: Invalid scientific notation numeric literal.'));
          }
        }
        if (pos < n && (isIdentStart(peek()) || peek() === '_')) {
          while (pos < n && isIdentPart(peek())) advance();
          addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr('LustSyntaxError: 숫자 리터럴 뒤에 잘못된 문자가 이어집니다.', 'LustSyntaxError: Invalid trailing character after numeric literal.'));
        } else {
          const raw = source.slice(startPos, pos);
          if (raw.includes('__') || raw.endsWith('_') || raw.includes('._') || raw.includes('_.') || /e_|_e/i.test(raw)) {
            addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr(`LustSyntaxError: 잘못된 숫자 리터럴입니다: '${raw}'`, `LustSyntaxError: Invalid numeric literal: '${raw}'.`));
          } else {
            const clean = raw.replace(/_/g, '');
            if (!isFloat && clean.length > 1 && clean.startsWith('0')) {
              addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr(`LustSyntaxError: 10진수 정수 리터럴은 불필요한 선행 0으로 시작할 수 없습니다: '${raw}' (8진수는 0o 접두어 사용)`, `LustSyntaxError: Decimal integer literals cannot have leading zeros: '${raw}' (use 0o prefix for octal).`));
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
        tr("LustSyntaxError: '#' 주석은 지원하지 않습니다. 한 줄 주석은 '//'를 사용하세요.", "LustSyntaxError: '#' comments are not supported. Use '//' for single-line comments."),
        'foreign-comment',
        'error',
        { title: tr("'#'을 '//' 주석으로 변경", "Change '#' comment to '//'"), replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: '//' }
      );
      while (pos < n && peek() !== '\n') advance();
      continue;
    }
    if (source.startsWith('===', pos)) {
      advance(); advance(); advance();
      addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr("LustSyntaxError: '===' 대신 '=='를 사용하세요.", "LustSyntaxError: Use '==' instead of '==='."), 'foreign-op', 'error', {
        title: tr("'==='을 '=='로 변경", "Replace '===' with '=='"), replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: '==',
      });
      tokens.push({ kind: 'EQ', value: '==', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
      continue;
    }
    if (source.startsWith('!==', pos)) {
      advance(); advance(); advance();
      addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr("LustSyntaxError: '!==' 대신 '!='를 사용하세요.", "LustSyntaxError: Use '!=' instead of '!=='."), 'foreign-op', 'error', {
        title: tr("'!=='을 '!='로 변경", "Replace '!==' with '!='"), replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: '!=',
      });
      tokens.push({ kind: 'NEQ', value: '!=', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
      continue;
    }
    if (source.startsWith('&&', pos)) {
      advance(); advance();
      addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr("LustSyntaxError: '&&' 대신 'and' 키워드를 사용하세요.", "LustSyntaxError: Use the 'and' keyword instead of '&&'."), 'foreign-op', 'error', {
        title: tr("'&&'를 'and'로 변경", "Replace '&&' with 'and'"), replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: 'and',
      });
      tokens.push({ kind: 'AND', value: 'and', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
      continue;
    }
    if (source.startsWith('||', pos)) {
      advance(); advance();
      addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr("LustSyntaxError: '||' 대신 'or' 키워드를 사용하세요.", "LustSyntaxError: Use the 'or' keyword instead of '||'."), 'foreign-op', 'error', {
        title: tr("'||'를 'or'로 변경", "Replace '||' with 'or'"), replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: 'or',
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
          addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr("LustSyntaxError: '++' 대신 'harder' 문장을 사용하세요.", "LustSyntaxError: Use 'harder' instead of '++'."), 'foreign-op', 'error', {
            title: tr("'++'를 ' harder'로 변경", "Replace '++' with ' harder'"), replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: ' harder',
          });
          tokens.push({ kind: 'HARDER', value: 'harder', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
        } else {
          addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr("LustSyntaxError: '--' 대신 'gentler' 문장을 사용하세요.", "LustSyntaxError: Use 'gentler' instead of '--'."), 'foreign-op', 'error', {
            title: tr("'--'를 ' gentler'로 변경", "Replace '--' with ' gentler'"), replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: ' gentler',
          });
          tokens.push({ kind: 'GENTLER', value: 'gentler', line: startLine, endLine: line, start: baseOffset + startPos, end: baseOffset + pos });
        }
        continue;
      }
    }
    if (ch === '!' && nxt !== '=') {
      advance();
      addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr("LustSyntaxError: '!' 대신 'not' 키워드를 사용하세요.", "LustSyntaxError: Use the 'not' keyword instead of '!'."), 'foreign-op', 'error', {
        title: tr("'!'를 'not '으로 변경", "Replace '!' with 'not '"), replaceStart: baseOffset + startPos, replaceEnd: baseOffset + pos, replaceText: 'not ',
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
    addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr(`LustSyntaxError: 인식할 수 없는 문자입니다: '${ch}'`, `LustSyntaxError: Unrecognized character: '${ch}'.`));
  }
}


module.exports = {
  KEYWORD_SET,
  COMPOUND_OPS,
  addDiag,
  tokenize,
};
