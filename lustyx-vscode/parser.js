'use strict';

/**
 * Lustyx (.lx) v1.3.1 Lexer & Recursive-Descent Parser (Pure JS)
 * Matches lustyx/lexer.py and lustyx/parser.py 1:1.
 */

const { KEYWORDS, CAST_TYPES, tr } = require('./languageData');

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
          const [endPos, errKind] = scanMoanExprEnd(source, pos);
          if (errKind) {
            addDiag(
              diagnostics,
              baseOffset + bracePos,
              baseOffset + Math.min(n, endPos),
              errKind === 'expr'
                ? tr("LustSyntaxError: moan-string 보간 '{...}'가 닫히지 않았습니다.", "LustSyntaxError: Unterminated moan-string interpolation '{...}'.")
                : tr('LustSyntaxError: moan-string 보간 내부 리터럴 또는 주석이 닫히지 않았습니다.', 'LustSyntaxError: Unterminated literal or comment inside moan-string interpolation.')
            );
            while (pos < endPos) advance();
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
          addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr(`LustSyntaxError: 잘못된 0${prefix} 진수 리터럴입니다.`, `LustSyntaxError: Invalid 0${prefix} radix numeric literal.`));
        } else {
          const dstr = digits.join('');
          if (!dstr || dstr.startsWith('_') || dstr.endsWith('_') || dstr.includes('__')) {
            addDiag(diagnostics, baseOffset + startPos, baseOffset + pos, tr(`LustSyntaxError: 잘못된 0${prefix} 진수 리터럴입니다.`, `LustSyntaxError: Invalid 0${prefix} radix numeric literal.`));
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
            tr('LustSyntaxError: 최상위 레벨에는 선언문(invite, touch, chastity, pose, role, contract, locked)과 foreplay 블록만 올 수 있습니다. 실행 코드는 foreplay { ... } aftercare 블록 안에 작성하세요.', 'LustSyntaxError: Only declarations (invite, touch, chastity, pose, role, contract, locked) and a foreplay block are allowed at the top level. Write executable code inside a foreplay { ... } aftercare block.')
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
      this.report(tok, tr(`LustSyntaxError: 보간 표현식 뒤에 예상치 못한 토큰 '${tok.value}'가 있습니다.`, `LustSyntaxError: Unexpected token '${tok.value}' after interpolation expression.`));
    }
    return expr;
  }

  parseBlock() {
    const lb = this.expect('LBRACE', tr("'{'가 필요합니다.", "Expected '{'."));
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
      const rb = this.expect('RBRACE', tr("블록을 닫는 '}'가 필요합니다.", "Expected '}' to close block."));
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
          this.report(tok, tr(`LustSyntaxError: '${tok.value}'는 반복문(thrust/caress) 내부에서만 사용할 수 있습니다.`, `LustSyntaxError: '${tok.value}' can only be used inside a loop (thrust/caress).`));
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
    const dTok = this.expect('IDENT', tr("'@' 뒤에 데코레이터 이름이 필요합니다.", "Expected decorator name after '@'."));
    if (dTok.value === 'gag') {
      if (state.gag) this.report(atTok, tr('LustSyntaxError: @gag 데코레이터가 중복 적용되었습니다.', 'LustSyntaxError: Duplicate @gag decorator.'));
      state.gag = true;
    } else if (dTok.value === 'blindfold') {
      if (state.blindfold) this.report(atTok, tr('LustSyntaxError: @blindfold 데코레이터가 중복 적용되었습니다.', 'LustSyntaxError: Duplicate @blindfold decorator.'));
      state.blindfold = true;
    } else {
      this.report(dTok, tr(`LustSyntaxError: 지원하지 않는 데코레이터입니다: '@${dTok.value}' (@gag, @blindfold만 지원)`, `LustSyntaxError: Unsupported decorator: '@${dTok.value}' (only @gag and @blindfold are supported).`));
    }
  }

  parseDecoratedPosition() {
    const state = { gag: false, blindfold: false };
    while (this.match('AT')) {
      this.parseDecoratorStep(state);
    }
    if (!this.check('POSE') && !this.check('POSITION')) {
      this.report(this.current(), tr('LustSyntaxError: 데코레이터(@gag/@blindfold) 뒤에는 pose(position) 선언이 와야 합니다.', 'LustSyntaxError: Decorators (@gag/@blindfold) must be followed by a pose (position) declaration.'));
      throw new ParseBailout();
    }
    return this.parsePosition(state.gag, state.blindfold);
  }

  parseForeplay() {
    const tok = this.expect('FOREPLAY', tr("'foreplay'가 필요합니다.", "Expected 'foreplay'."));
    if (this.blockDepth > 0) {
      this.report(tok, tr("LustSyntaxError: 'foreplay' 블록은 파일 최상위 레벨에서만 사용할 수 있습니다.", "LustSyntaxError: 'foreplay' block is only allowed at the top level of a file."));
    } else if (this.seenForeplay) {
      this.report(tok, tr("LustSyntaxError: 한 파일에 'foreplay' 블록은 하나만 정의할 수 있습니다.", "LustSyntaxError: Only one 'foreplay' block can be defined per file."));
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
    const tok = this.expect('INVITE', tr("'invite'가 필요합니다.", "Expected 'invite'."));
    const pathTok = this.expect('STRING', tr('invite 뒤에는 모듈 경로 문자열이 필요합니다.', "Expected a module path string after 'invite'."));
    let aliasTok = null;
    if (this.match('AS')) {
      aliasTok = this.expect('IDENT', tr("'as' 뒤에 모듈 별칭(식별자)이 필요합니다.", "Expected a module alias identifier after 'as'."));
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
    const tok = this.expect('FROM', tr("'from'이 필요합니다.", "Expected 'from'."));
    const pathTok = this.expect('STRING', tr('from 뒤에는 모듈 경로 문자열이 필요합니다.', "Expected a module path string after 'from'."));
    this.expect('INVITE', tr("from 모듈 경로 뒤에 'invite'가 필요합니다.", "Expected 'invite' after module path in 'from' statement."));
    const hasParens = Boolean(this.match('LPAREN'));
    const items = [];
    while (true) {
      if (hasParens && this.check('RPAREN')) break;
      const origTok = this.expectAttrName(tr('가져올 멤버 이름(식별자)이 필요합니다.', 'Expected a member name identifier to invite.'));
      let bindTok = origTok;
      if (this.match('AS')) {
        bindTok = this.expect('IDENT', tr("'as' 뒤에 별칭(식별자)이 필요합니다.", "Expected an alias identifier after 'as'."));
      } else if (origTok.kind !== 'IDENT') {
        this.report(origTok, tr(`LustSyntaxError: 예약어 멤버 '${origTok.value}'를 from invite로 가져올 때는 'as 별칭'을 지정해야 합니다.`, `LustSyntaxError: Keyword member '${origTok.value}' imported via 'from ... invite' requires an 'as <alias>' clause.`));
      }
      items.push({ orig: origTok.value, origTok, bind: bindTok.value, bindTok });
      if (!this.match('COMMA')) break;
    }
    const rp = hasParens ? this.expect('RPAREN', tr("')'가 필요합니다.", "Expected ')'.")) : null;
    if (items.length === 0) {
      this.report(tok, tr('LustSyntaxError: from ... invite에는 최소 1개의 멤버 이름이 필요합니다.', "LustSyntaxError: 'from ... invite' requires at least 1 member name."));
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
    const tok = this.expect('LOCKED', tr("'locked'가 필요합니다.", "Expected 'locked'."));
    if (this.blockDepth > 0) {
      this.report(tok, tr("LustSyntaxError: 최상위 'locked' 비공개 선언은 모듈 최상위 레벨(foreplay 바깥)에서만 사용할 수 있습니다.", "LustSyntaxError: Top-level 'locked' private declarations are only allowed at module top level (outside foreplay)."));
    }
    const cur = this.current().kind;
    let decl;
    if (cur === 'TOUCH' || cur === 'CHASTITY') decl = this.parseVarDecl();
    else if (cur === 'POSE' || cur === 'POSITION') decl = this.parsePosition(false, false);
    else if (cur === 'AT') decl = this.parseDecoratedPosition();
    else if (cur === 'DOM' || cur === 'ROLE') decl = this.parseRole();
    else if (cur === 'CONTRACT') decl = this.parseContract();
    else {
      this.report(this.current(), tr("LustSyntaxError: 'locked' 뒤에는 touch, chastity, pose, role 또는 contract 선언만 올 수 있습니다.", "LustSyntaxError: 'locked' can only precede touch, chastity, pose, role, or contract declarations."));
      throw new ParseBailout();
    }
    return { type: 'LockedDeclStmt', decl, start: tok.start, end: decl.end, line: tok.line };
  }

  parseVarDecl(allowKeywordName = false) {
    const tok = this.advanceToken();
    const isConst = tok.kind === 'CHASTITY';
    const nameTok = allowKeywordName
      ? this.expectAttrName(tr('변수 이름이 필요합니다.', 'Expected a variable name.'))
      : this.expect('IDENT', tr('변수 이름이 필요합니다.', 'Expected a variable name.'));
    let value = null;
    let end = nameTok.end;
    if (this.match('ASSIGN')) {
      value = this.parseExpression();
      end = value.end;
    } else if (isConst) {
      this.report(tok, tr(`LustSyntaxError: chastity 상수 '${nameTok.value}' 선언에는 '= 초기값'이 필수입니다.`, `LustSyntaxError: chastity constant '${nameTok.value}' requires an '= initial_value' initializer.`));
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
      this.report(this.current(), tr("LustSyntaxError: 'probe'가 필요합니다.", "LustSyntaxError: Expected 'probe'."));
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
    const tok = this.expect('FANTASY', tr("'fantasy'가 필요합니다.", "Expected 'fantasy'."));
    const subject = this.parseExpression();
    this.expect('LBRACE', tr("fantasy 본문을 여는 '{'가 필요합니다.", "Expected '{' to open fantasy body."));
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
          this.report(sTok, tr("LustSyntaxError: 'deny'(rough) 기본 분기 뒤에 추가 'scene' 분기를 둘 수 없습니다.", "LustSyntaxError: Cannot add a 'scene' branch after the default 'deny' (rough) branch."));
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
          this.report(rTok, tr("LustSyntaxError: fantasy 블록에 'deny'(rough) 기본 분기는 한 번만 둘 수 있습니다.", "LustSyntaxError: Only one default 'deny' (rough) branch is allowed in a fantasy block."));
        }
        defaultKwKind = rTok.kind;
        defaultKwStart = rTok.start;
        defaultKwEnd = rTok.end;
        const db = this.parseBlock();
        defaultBody = db.stmts;
        defaultStart = db.start;
        defaultEnd = db.end;
      } else {
        this.report(this.current(), tr("LustSyntaxError: fantasy 블록 내부에는 'scene' 또는 'deny'(rough)만 올 수 있습니다.", "LustSyntaxError: Only 'scene' or 'deny' (rough) branches are allowed inside a fantasy block."));
        throw new ParseBailout();
      }
      this.skipSemicolons();
    }
    const rb = this.expect('RBRACE', tr("fantasy 블록을 닫는 '}'가 필요합니다.", "Expected '}' to close fantasy block."));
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
    const tok = this.expect('THRUST', tr("'thrust'가 필요합니다.", "Expected 'thrust'."));
    const condition = this.parseExpression();
    const block = this.parseLoopBlock();
    return { type: 'ThrustStmt', condition, body: block.stmts, bodyStart: block.start, bodyEnd: block.end, start: tok.start, end: block.end, line: tok.line };
  }

  parseCaress() {
    const tok = this.expect('CARESS', tr("'caress'가 필요합니다.", "Expected 'caress'."));
    const firstTok = this.expect('IDENT', tr('반복 변수 이름이 필요합니다.', 'Expected a loop variable name.'));
    const secondTok = this.match('COMMA') ? this.expect('IDENT', tr('두 번째 반복 변수 이름이 필요합니다.', 'Expected a second loop variable name.')) : null;
    if (secondTok && secondTok.value === firstTok.value) {
      this.report(secondTok, tr(`LustSyntaxError: caress 반복 변수 이름이 중복되었습니다: '${secondTok.value}'`, `LustSyntaxError: Duplicate caress loop variable name: '${secondTok.value}'.`));
    }
    this.expect('IN', tr("'caress' 반복 변수 뒤에 'in'이 필요합니다.", "Expected 'in' after 'caress' loop variable."));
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
    this.expect('LPAREN', tr("매개변수 목록을 여는 '('가 필요합니다.", "Expected '(' to open parameter list."));
    const params = [];
    const seen = new Set();
    let seenDefault = false;
    this.parenDepth++;
    let rp;
    try {
      while (!this.check('RPAREN')) {
        const pTok = this.expect('IDENT', tr('매개변수 이름이 필요합니다.', 'Expected a parameter name.'));
        if (seen.has(pTok.value)) {
          this.report(pTok, tr(`LustSyntaxError: 중복된 매개변수 이름입니다: '${pTok.value}'`, `LustSyntaxError: Duplicate parameter name: '${pTok.value}'.`));
        }
        seen.add(pTok.value);
        let defaultExpr = null;
        if (this.match('ASSIGN')) {
          seenDefault = true;
          defaultExpr = this.parseExpression();
        } else if (seenDefault) {
          this.report(pTok, tr('LustSyntaxError: 기본값이 있는 매개변수 뒤에 기본값이 없는 매개변수를 둘 수 없습니다.', 'LustSyntaxError: Non-default parameter cannot follow a parameter with a default value.'));
        }
        params.push({ name: pTok.value, tok: pTok, defaultExpr });
        if (!this.match('COMMA')) break;
      }
      rp = this.expect('RPAREN', tr("매개변수 목록을 닫는 ')'가 필요합니다.", "Expected ')' to close parameter list."));
    } finally {
      this.parenDepth--;
    }
    return { params, rpEnd: rp.end };
  }

  parsePosition(gag, blindfold, allowKeywordName = false) {
    if (!this.match('POSE', 'POSITION')) {
      this.report(this.current(), tr("LustSyntaxError: 'pose'가 필요합니다.", "LustSyntaxError: Expected 'pose'."));
      throw new ParseBailout();
    }
    const tok = this.previous();
    const nameTok = allowKeywordName
      ? this.expectAttrName(tr('함수 이름이 필요합니다.', 'Expected a function name.'))
      : this.expect('IDENT', tr('함수 이름이 필요합니다.', 'Expected a function name.'));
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
    const tok = this.expect('CONTRACT', tr("'contract'가 필요합니다.", "Expected 'contract'."));
    const nameTok = this.expect('IDENT', tr('contract 이름이 필요합니다.', 'Expected a contract name.'));
    this.expect('LBRACE', tr("contract 본문을 여는 '{'가 필요합니다.", "Expected '{' to open contract body."));
    const methods = [];
    const seenMethods = new Set();
    this.skipSemicolons();
    while (!this.check('RBRACE') && !this.check('EOF')) {
      const mStart = this.current().start;
      if (this.match('EXPOSED')) {
        if (this.check('EXPOSED')) {
          this.report(this.current(), tr("LustSyntaxError: 'exposed' 수식어는 메서드당 한 번만 지정할 수 있습니다.", "LustSyntaxError: The 'exposed' modifier can only be specified once per method."));
        }
      }
      if (!this.match('POSE', 'POSITION')) {
        this.report(this.current(), tr("LustSyntaxError: contract 내부에는 '[exposed] pose 이름(매개변수)' 형식의 메서드 규약만 선언할 수 있습니다.", "LustSyntaxError: Only method signatures in the form '[exposed] pose name(params)' are allowed inside a contract."));
        throw new ParseBailout();
      }
      const kwTok = this.previous();
      const mTok = this.expectAttrName(tr('규약 메서드 이름이 필요합니다.', 'Expected a contract method name.'));
      if (seenMethods.has(mTok.value)) {
        this.report(mTok, tr(`LustSyntaxError: contract '${nameTok.value}'에 메서드 '${mTok.value}'가 중복 선언되었습니다.`, `LustSyntaxError: Duplicate method '${mTok.value}' in contract '${nameTok.value}'.`));
      }
      seenMethods.add(mTok.value);
      const { params, rpEnd } = this.parseParams();
      methods.push({ name: mTok.value, nameTok: mTok, kwKind: kwTok.kind, kwStart: kwTok.start, kwEnd: kwTok.end, params, start: mStart, end: rpEnd });
      this.skipSemicolons();
    }
    const rb = this.expect('RBRACE', tr("contract 본문을 닫는 '}'가 필요합니다.", "Expected '}' to close contract body."));
    return { type: 'ContractDecl', name: nameTok.value, nameTok, methods, start: tok.start, end: rb.end, line: tok.line };
  }

  parseRole() {
    const startTok = this.current();
    const isDom = Boolean(this.match('DOM'));
    this.expect('ROLE', tr("'role' 키워드가 필요합니다.", "Expected 'role' keyword."));
    const nameTok = this.expect('IDENT', tr('role 이름이 필요합니다.', 'Expected a role name.'));
    let parentName = null;
    let parentExpr = null;
    if (this.match('SUB')) {
      const res = this.parseDottedNameExpr(tr('상속받을 상위 dom role 이름이 필요합니다.', 'Expected a parent dom role name to inherit from.'), tr('상위 dom role 속성 이름이 필요합니다.', 'Expected a parent dom role attribute name.'));
      parentName = res.full;
      parentExpr = res.expr;
    }
    const contracts = [];
    const contractExprs = [];
    if (this.match('SUBMITS_TO')) {
      while (true) {
        const res = this.parseDottedNameExpr(tr('이행할 contract 이름이 필요합니다.', 'Expected a contract name to implement.'), tr('contract 속성 이름이 필요합니다.', 'Expected a contract attribute name.'));
        contracts.push(res.full);
        contractExprs.push(res.expr);
        if (!this.match('COMMA')) break;
      }
    }
    this.expect('LBRACE', tr("role 본문을 여는 '{'가 필요합니다.", "Expected '{' to open role body."));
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
          if (visSet) this.report(this.previous(), tr('LustSyntaxError: 접근 제어자는 멤버당 한 번만 지정할 수 있습니다.', 'LustSyntaxError: Access modifier can only be specified once per member.'));
          visibility = this.previous().value;
          visSet = true;
        } else if (this.match('OBEY')) {
          if (isOverride) this.report(this.previous(), tr("LustSyntaxError: 'obey' 수식어는 멤버당 한 번만 지정할 수 있습니다.", "LustSyntaxError: The 'obey' modifier can only be specified once per member."));
          isOverride = true;
        } else if (this.match('FREEUSE')) {
          if (isStatic) this.report(this.previous(), tr("LustSyntaxError: 'freeuse' 수식어는 멤버당 한 번만 지정할 수 있습니다.", "LustSyntaxError: The 'freeuse' modifier can only be specified once per member."));
          isStatic = true;
        } else {
          break;
        }
      }
      const cur = this.current();
      if (cur.kind === 'TOUCH' || cur.kind === 'CHASTITY') {
        if (decState.gag || decState.blindfold || isOverride) {
          this.report(cur, tr('LustSyntaxError: 데코레이터(@)와 obey는 pose(position) 메서드 선언에만 붙일 수 있습니다.', "LustSyntaxError: Decorators (@) and 'obey' can only be applied to pose (position) method declarations."));
        }
        const vd = this.parseVarDecl(true);
        const seenMap = isStatic ? seenStaticFields : seenInstFields;
        const otherMethods = isStatic ? seenStaticMethods : seenInstMethods;
        if (otherMethods.has(vd.name)) {
          const kindLabel = isStatic ? tr('freeuse(정적)', 'freeuse (static)') : tr('인스턴스', 'instance');
          this.report(vd.nameTok, tr(`LustSyntaxError: role '${nameTok.value}'에 같은 이름의 ${kindLabel} 메서드와 필드 '${vd.name}'를 함께 선언할 수 없습니다.`, `LustSyntaxError: Cannot declare both ${kindLabel} method and field '${vd.name}' in role '${nameTok.value}'.`));
        }
        if (seenMap.has(vd.name)) {
          if (!seenMap.get(vd.name)) {
            const kindLabel = isStatic ? tr('freeuse(정적) 필드', 'freeuse (static) field') : tr('인스턴스 필드', 'instance field');
            this.report(vd.nameTok, tr(`LustSyntaxError: role '${nameTok.value}'에 ${kindLabel} '${vd.name}'가 중복 선언되었습니다.`, `LustSyntaxError: Duplicate ${kindLabel} '${vd.name}' in role '${nameTok.value}'.`));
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
          this.report(cur, tr('LustSyntaxError: freeuse(정적) 메서드는 obey로 오버라이드할 수 없습니다.', "LustSyntaxError: freeuse (static) methods cannot be overridden with 'obey'."));
        }
        const pd = this.parsePosition(decState.gag, decState.blindfold, true);
        if (isStatic && (pd.name === 'init' || pd.name === 'moan_as')) {
          this.report(pd.nameTok, tr(`LustSyntaxError: 특수 메서드 '${pd.name}'는 freeuse(정적)로 선언할 수 없습니다.`, `LustSyntaxError: Special method '${pd.name}' cannot be declared as freeuse (static).`));
        }
        const seenSet = isStatic ? seenStaticMethods : seenInstMethods;
        const otherFields = isStatic ? seenStaticFields : seenInstFields;
        if (otherFields.has(pd.name)) {
          const kindLabel = isStatic ? tr('freeuse(정적)', 'freeuse (static)') : tr('인스턴스', 'instance');
          this.report(pd.nameTok, tr(`LustSyntaxError: role '${nameTok.value}'에 같은 이름의 ${kindLabel} 필드와 메서드 '${pd.name}'를 함께 선언할 수 없습니다.`, `LustSyntaxError: Cannot declare both ${kindLabel} field and method '${pd.name}' in role '${nameTok.value}'.`));
        }
        if (seenSet.has(pd.name)) {
          const kindLabel = isStatic ? tr('freeuse(정적) 메서드', 'freeuse (static) method') : tr('메서드', 'method');
          this.report(pd.nameTok, tr(`LustSyntaxError: role '${nameTok.value}'에 ${kindLabel} '${pd.name}'가 중복 선언되었습니다.`, `LustSyntaxError: Duplicate ${kindLabel} '${pd.name}' in role '${nameTok.value}'.`));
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
        this.report(cur, tr('LustSyntaxError: role 본문에는 필드(touch/chastity) 또는 메서드(pose)만 선언할 수 있습니다.', 'LustSyntaxError: Only fields (touch/chastity) or methods (pose) can be declared in a role body.'));
        throw new ParseBailout();
      }
      this.skipSemicolons();
    }
    const rb = this.expect('RBRACE', tr("role 본문을 닫는 '}'가 필요합니다.", "Expected '}' to close role body."));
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
    const tok = this.expect('CLIMAX', tr("'climax'가 필요합니다.", "Expected 'climax'."));
    if (this.funcDepth <= 0 && !this.inForeplay) {
      this.report(tok, tr("LustSyntaxError: 'climax'는 pose(position), 화살표 함수(->) 또는 foreplay 블록 내부에서만 사용할 수 있습니다.", "LustSyntaxError: 'climax' can only be used inside a pose (position), arrow function (->), or foreplay block."));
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
        this.report(s, tr("LustSyntaxError: 'soothe' 블록에서는 'climax'로 바깥 함수나 foreplay로 빠져나갈 수 없습니다.", "LustSyntaxError: Cannot use 'climax' inside a 'soothe' block to exit an enclosing function or foreplay."));
      } else if ((s.type === 'SafewordStmt' || s.type === 'DeeperStmt') && !inLoop) {
        const kw = s.type === 'SafewordStmt' ? 'safeword' : 'deeper';
        this.report(s, tr(`LustSyntaxError: 'soothe' 블록에서는 '${kw}'로 바깥 반복문을 빠져나갈 수 없습니다.`, `LustSyntaxError: Cannot use '${kw}' inside a 'soothe' block to exit an enclosing loop.`));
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
    const tok = this.expect('BEG', tr("'beg'가 필요합니다.", "Expected 'beg'."));
    const tryBlock = this.parseBlock();
    const punishClauses = [];
    let hasCatchAll = false;
    let end = tryBlock.end;

    while (this.match('PUNISH')) {
      const pTok = this.previous();
      if (hasCatchAll) {
        this.report(pTok, tr('LustSyntaxError: 전체 예외를 포착하는 punish (err) 뒤에 추가 punish 블록을 둘 수 없습니다.', "LustSyntaxError: Cannot add another 'punish' clause after a catch-all 'punish (err)'."));
      }
      this.expect('LPAREN', tr("'punish' 뒤에 '('가 필요합니다.", "Expected '(' after 'punish'."));
      const firstTok = this.expect('IDENT', tr('예외 변수 또는 예외 타입 이름이 필요합니다.', 'Expected an error variable or error type name.'));
      let errTypes = null;
      let errNameTok;
      if (this.check('COMMA') || this.check('AS')) {
        errTypes = [firstTok];
        while (this.match('COMMA')) {
          errTypes.push(this.expect('IDENT', tr('예외 타입 이름이 필요합니다.', 'Expected an error type name.')));
        }
        this.expect('AS', tr("예외 타입 지정 뒤에는 'as 변수명'이 필요합니다.", "Expected 'as <var>' after error type specification."));
        errNameTok = this.expect('IDENT', tr('예외 변수 이름이 필요합니다.', 'Expected an error variable name.'));
      } else {
        errNameTok = firstTok;
        hasCatchAll = true;
      }
      this.expect('RPAREN', tr("')'가 필요합니다.", "Expected ')'."));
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
      this.report(this.current(), tr("LustSyntaxError: 'beg' 블록 뒤에는 'punish' 또는 'soothe'가 필요합니다.", "LustSyntaxError: Expected 'punish' or 'soothe' after 'beg' block."));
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
    const tok = this.expect('SPANK', tr("'spank'가 필요합니다.", "Expected 'spank'."));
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
        this.report(tok, tr("LustSyntaxError: 대입('=')의 왼쪽은 변수, 속성 또는 인덱스 접근이어야 합니다.", "LustSyntaxError: Left-hand side of assignment ('=') must be a variable, attribute, or index expression."));
      }
      const val = this.parseExpression();
      return { type: 'AssignStmt', target: expr, value: val, start: expr.start, end: val.end, line: tok.line };
    }
    if (COMPOUND_OPS.has(this.current().kind)) {
      const opTok = this.advanceToken();
      if (isGrouped || !['VarExpr', 'IndexExpr', 'MemberExpr'].includes(expr.type)) {
        this.report(opTok, tr(`LustSyntaxError: 복합 대입('${opTok.value}')의 왼쪽은 변수, 속성 또는 인덱스 접근이어야 합니다.`, `LustSyntaxError: Left-hand side of compound assignment ('${opTok.value}') must be a variable, attribute, or index expression.`));
      }
      const val = this.parseExpression();
      return { type: 'CompoundAssignStmt', target: expr, op: opTok.value, value: val, start: expr.start, end: val.end, line: opTok.line };
    }
    if ((this.check('HARDER') || this.check('GENTLER')) && this.sameLineAsPrev()) {
      const opTok = this.advanceToken();
      if (isGrouped || !['VarExpr', 'IndexExpr', 'MemberExpr'].includes(expr.type)) {
        this.report(opTok, tr(`LustSyntaxError: '${opTok.value}'는 변수, 속성 또는 인덱스 접근에만 사용할 수 있습니다.`, `LustSyntaxError: '${opTok.value}' can only be applied to a variable, attribute, or index expression.`));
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
      this.expect('ARROW', tr("one_night 매개변수 뒤에 '->'가 필요합니다.", "Expected '->' after one_night parameters."));
      return this.parseLambdaBody(params, tok.start, tok.line, {
        legacyKwStart: tok.start,
        legacyKwEnd: tok.end,
        legacyRemoveEnd: lpStart,
      });
    }
    if (this.check('LPAREN') && this.looksLikeArrowLambda()) {
      const tok = this.current();
      const { params } = this.parseParams();
      this.expect('ARROW', tr("화살표 함수 매개변수 뒤에 '->'가 필요합니다.", "Expected '->' after arrow function parameters."));
      return this.parseLambdaBody(params, tok.start, tok.line);
    }
    const cond = this.parseOr();
    if (this.match('QUESTION')) {
      const tok = this.previous();
      const tExpr = this.parseExpression();
      this.expect('COLON', tr("삼항 연산자 '?' 뒤에 ':'가 필요합니다.", "Expected ':' after ternary operator '?'."));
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
      const typeTok = this.expect('IDENT', tr(`'${tok.value}' 뒤에 대상 타입 이름이 필요합니다.`, `Expected a target type name after '${tok.value}'.`));
      if (!Object.prototype.hasOwnProperty.call(CAST_TYPES, typeTok.value)) {
        this.report(typeTok, tr(`LustSyntaxError: 알 수 없는 형변환(${tok.value}) 대상 타입 '${typeTok.value}'입니다 (String, Number, Bool, List, Harem 지원).`, `LustSyntaxError: Unknown cast (${tok.value}) target type '${typeTok.value}' (supported: String, Number, Bool, List, Harem).`));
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
        const attrTok = this.expectAttrName(tr("'.' 뒤에 속성 또는 메서드 이름이 필요합니다.", "Expected an attribute or method name after '.'."));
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
          rb = this.expect('RBRACKET', tr("인덱스를 닫는 ']'가 필요합니다.", "Expected ']' to close index expression."));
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
            this.report(this.current(), tr('LustSyntaxError: 키워드 인자 뒤에 위치 인자를 둘 수 없습니다.', 'LustSyntaxError: Positional argument cannot follow a keyword argument.'));
          }
          args.push(this.parseExpression());
        }
        if (!this.match('COMMA')) break;
      }
      rp = this.expect('RPAREN', tr("함수 호출을 닫는 ')'가 필요합니다.", "Expected ')' to close function call."));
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
        this.report(tok, tr("LustSyntaxError: 'master'는 'master.메서드(...)' 형태로만 사용할 수 있습니다.", "LustSyntaxError: 'master' can only be used in the form 'master.method(...)'."));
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
        rb = this.expect('RBRACKET', tr("리스트를 닫는 ']'가 필요합니다.", "Expected ']' to close List literal."));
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
        rp = this.expect('RPAREN', tr("괄호를 닫는 ')'가 필요합니다.", "Expected ')' to close parenthesized expression."));
      } finally {
        this.parenDepth--;
      }
      return { ...expr, start: tok.start, end: rp.end };
    }
    const tokDesc = tok.kind === 'EOF' ? tr('파일 끝(EOF)', 'end of file (EOF)') : `'${tok.value}'`;
    this.report(tok, tr(`LustSyntaxError: 예상치 못한 토큰입니다: ${tokDesc}`, `LustSyntaxError: Unexpected token: ${tokDesc}.`));
    throw new ParseBailout();
  }

  parseDict() {
    const lb = this.expect('LBRACE', tr("딕셔너리를 여는 '{'가 필요합니다.", "Expected '{' to open Dict literal."));
    const entries = [];
    this.parenDepth++;
    let rb;
    try {
      while (!this.check('RBRACE')) {
        const k = this.parseExpression();
        this.expect('COLON', tr("딕셔너리 키와 값 사이에 ':'가 필요합니다.", "Expected ':' between Dict key and value."));
        const v = this.parseExpression();
        entries.push([k, v]);
        if (!this.match('COMMA')) break;
      }
      rb = this.expect('RBRACE', tr("딕셔너리를 닫는 '}'가 필요합니다.", "Expected '}' to close Dict literal."));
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
