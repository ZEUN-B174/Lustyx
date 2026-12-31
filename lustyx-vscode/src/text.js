'use strict';

/**
 * Lustyx (.lx) v0.1.2 Text, Range & Masking Utilities (Pure JS)
 * Extracted from analyzer.js — zero internal dependencies.
 */

class LineIndex {
  constructor(text) {
    this.text = text;
    this.lineStarts = [0];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\n') this.lineStarts.push(i + 1);
    }
  }

  positionAt(offset) {
    const clamped = Math.max(0, Math.min(offset, this.text.length));
    let lo = 0;
    let hi = this.lineStarts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.lineStarts[mid] <= clamped) lo = mid + 1;
      else hi = mid - 1;
    }
    const line = Math.max(0, hi);
    return { line, character: clamped - this.lineStarts[line] };
  }

  offsetAt(line, character) {
    const l = Math.max(0, Math.min(line, this.lineStarts.length - 1));
    const lineStart = this.lineStarts[l];
    const nextStart = l + 1 < this.lineStarts.length ? this.lineStarts[l + 1] - 1 : this.text.length;
    return Math.min(lineStart + Math.max(0, character), nextStart);
  }
}

function isInRanges(ranges, offset, inclusiveEnd = false) {
  for (const r of ranges) {
    if (offset >= r.start && (inclusiveEnd ? offset <= r.end : offset < r.end)) {
      return true;
    }
  }
  return false;
}

function isOffsetInComment(commentRanges, offset) {
  for (const r of commentRanges) {
    if (r.kind === 'line' || r.closed === false) {
      if (offset > r.start && offset <= r.end) return true;
    } else if (offset > r.start && offset < r.end) {
      return true;
    }
  }
  return false;
}

function isOffsetInString(stringRanges, offset) {
  for (const r of stringRanges) {
    if (r.closed === false) {
      if (offset > r.start && offset <= r.end) return true;
    } else if (offset > r.start && offset < r.end) {
      return true;
    }
  }
  return false;
}

function isDeclarationNamePosition(beforeCursor) {
  if (/(?:^|[^.\p{L}\p{N}_])(?:touch|chastity|pose|role|contract|caress)\s+[\p{L}\p{N}_]*$/u.test(beforeCursor)) {
    return true;
  }
  if (/(?:^|[^.\p{L}\p{N}_])caress\s+[\p{L}_][\p{L}\p{N}_]*\s*,\s*[\p{L}\p{N}_]*$/u.test(beforeCursor)) {
    return true;
  }
  if (/(?:^|[^.\p{L}\p{N}_])(?:invite|from)\b.*\bas\s+[\p{L}\p{N}_]*$/u.test(beforeCursor)) {
    return true;
  }
  if (/(?:^|[^.\p{L}\p{N}_])punish\s*\([^)]*\bas\s+[\p{L}\p{N}_]*$/u.test(beforeCursor)) {
    return true;
  }
  return false;
}

function getEnclosingDelimiter(maskedText, offset) {
  if (!maskedText) return null;
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  const limit = Math.min(Math.max(0, offset), maskedText.length);
  for (let i = limit - 1; i >= 0; i--) {
    const ch = maskedText[i];
    if (ch === ')') paren++;
    else if (ch === ']') bracket++;
    else if (ch === '}') brace++;
    else if (ch === '(') {
      if (paren === 0) return { kind: '(', index: i };
      paren--;
    } else if (ch === '[') {
      if (bracket === 0) return { kind: '[', index: i };
      bracket--;
    } else if (ch === '{') {
      if (brace === 0) return { kind: '{', index: i };
      brace--;
    }
  }
  return null;
}

function isParameterNamePosition(maskedText, offset) {
  if (!maskedText) return false;
  const delim = getEnclosingDelimiter(maskedText, offset);
  if (!delim || delim.kind !== '(') return false;

  const beforeParen = maskedText.slice(0, delim.index).trimEnd();
  let isParamList = /(?:^|[^.\p{L}\p{N}_])pose\s+[\p{L}_][\p{L}\p{N}_]*$/u.test(beforeParen);

  if (!isParamList) {
    let depth = 1;
    let closeIdx = -1;
    for (let i = delim.index + 1; i < maskedText.length; i++) {
      const ch = maskedText[i];
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) {
          closeIdx = i;
          break;
        }
      }
    }
    if (closeIdx !== -1 && /^\s*->/.test(maskedText.slice(closeIdx + 1))) {
      isParamList = true;
    }
  }

  if (!isParamList) return false;

  const inside = maskedText.slice(delim.index + 1, Math.min(Math.max(0, offset), maskedText.length));
  let p = 0;
  let b = 0;
  let c = 0;
  let segStart = 0;
  for (let i = 0; i < inside.length; i++) {
    const ch = inside[i];
    if (ch === '(') p++;
    else if (ch === ')' && p > 0) p--;
    else if (ch === '[') b++;
    else if (ch === ']' && b > 0) b--;
    else if (ch === '{') c++;
    else if (ch === '}' && c > 0) c--;
    else if (p === 0 && b === 0 && c === 0) {
      if (ch === ';') return false;
      if (ch === ',') segStart = i + 1;
    }
  }
  return /^\s*[\p{L}\p{N}_]*$/u.test(inside.slice(segStart));
}

function defaultModuleAlias(modulePath) {
  if (!modulePath || typeof modulePath !== 'string') return 'mod';
  const cleaned = modulePath.replace(/\\/g, '/').replace(/\/+$/, '');
  const last = cleaned.split('/').pop() || 'mod';
  return last.endsWith('.lx') ? last.slice(0, -3) : last;
}

function maskCode(text) {
  const n = text.length;
  const out = new Array(n);
  const stringRanges = [];
  const commentRanges = [];
  let i = 0;

  const blankChar = (ch) => (ch === '\n' ? '\n' : ' ');

  const MAX_MASK_DEPTH = 150;

  function maskMoanString(startIdx, depth = 0) {
    if (depth > MAX_MASK_DEPTH) {
      let p = startIdx;
      while (p < n) {
        out[p] = blankChar(text[p]);
        p++;
      }
      return p;
    }
    let p = startIdx;
    let segStart = p;
    let closed = false;
    const quote = text[p + 1];
    out[p++] = ' ';
    out[p++] = ' ';
    while (p < n) {
      const c = text[p];
      if (c === '\\' && p + 1 < n) {
        out[p] = blankChar(text[p]); p++;
        out[p] = blankChar(text[p]); p++;
        continue;
      }
      if (c === quote) {
        out[p++] = ' ';
        closed = true;
        break;
      }
      if (c === '{') {
        if (p + 1 < n && text[p + 1] === '{') {
          out[p++] = ' ';
          out[p++] = ' ';
          continue;
        }
        out[p++] = '{';
        stringRanges.push({ start: segStart, end: p, closed: true });
        p = maskMoanInterpolation(p, depth + 1);
        segStart = p;
        continue;
      }
      out[p] = blankChar(c);
      p++;
    }
    if (p > segStart) {
      stringRanges.push({ start: segStart, end: p, closed });
    }
    return p;
  }

  function maskMoanInterpolation(startIdx, depth = 0) {
    if (depth > MAX_MASK_DEPTH) {
      let p = startIdx;
      while (p < n) {
        out[p] = blankChar(text[p]);
        p++;
      }
      return p;
    }
    let p = startIdx;
    let depthBraces = 1;
    while (p < n && depthBraces > 0) {
      const ch = text[p];
      const nxt = p + 1 < n ? text[p + 1] : '\0';
      const prevOk = p === 0 || !/[\p{L}\p{N}_]/u.test(text[p - 1]);
      if (ch === '/' && nxt === '/') {
        const cStart = p;
        while (p < n && text[p] !== '\n') out[p++] = ' ';
        commentRanges.push({ start: cStart, end: p, kind: 'line', closed: false });
        continue;
      }
      if (ch === '/' && nxt === '*') {
        const cStart = p;
        let closed = false;
        out[p++] = ' ';
        out[p++] = ' ';
        while (p < n && !(text[p] === '*' && p + 1 < n && text[p + 1] === '/')) {
          out[p] = blankChar(text[p]);
          p++;
        }
        if (p + 1 < n) {
          out[p++] = ' ';
          out[p++] = ' ';
          closed = true;
        }
        commentRanges.push({ start: cStart, end: p, kind: 'block', closed });
        continue;
      }
      if (prevOk && ch === 'm' && (nxt === '"' || nxt === "'")) {
        p = maskMoanString(p, depth + 1);
        continue;
      }
      if (ch === '"' || ch === "'" || (prevOk && (ch === 'r' || ch === 'R') && (nxt === '"' || nxt === "'"))) {
        const isRaw = ch === 'r' || ch === 'R';
        const quote = isRaw ? nxt : ch;
        const sStart = p;
        let closed = false;
        out[p++] = ' ';
        if (isRaw) out[p++] = ' ';
        while (p < n) {
          if (text[p] === '\\' && p + 1 < n) {
            out[p] = blankChar(text[p]); p++;
            out[p] = blankChar(text[p]); p++;
            continue;
          }
          if (text[p] === quote) {
            out[p++] = ' ';
            closed = true;
            break;
          }
          out[p] = blankChar(text[p]);
          p++;
        }
        stringRanges.push({ start: sStart, end: p, closed });
        continue;
      }
      if (ch === '{') depthBraces++;
      else if (ch === '}') depthBraces--;
      out[p] = text[p];
      p++;
    }
    return p;
  }

  while (i < n) {
    const ch = text[i];
    const nxt = i + 1 < n ? text[i + 1] : '\0';
    const prevOk = i === 0 || !/[\p{L}\p{N}_]/u.test(text[i - 1]);

    if (ch === '/' && nxt === '/') {
      const start = i;
      while (i < n && text[i] !== '\n') out[i++] = ' ';
      commentRanges.push({ start, end: i, kind: 'line', closed: false });
      continue;
    }
    if (ch === '/' && nxt === '*') {
      const start = i;
      let closed = false;
      out[i++] = ' ';
      out[i++] = ' ';
      while (i < n && !(text[i] === '*' && i + 1 < n && text[i + 1] === '/')) {
        out[i] = blankChar(text[i]);
        i++;
      }
      if (i + 1 < n) {
        out[i++] = ' ';
        out[i++] = ' ';
        closed = true;
      }
      commentRanges.push({ start, end: i, kind: 'block', closed });
      continue;
    }
    if (prevOk && ch === 'm' && (nxt === '"' || nxt === "'")) {
      i = maskMoanString(i);
      continue;
    }
    if (ch === '"' || ch === "'" || (prevOk && (ch === 'r' || ch === 'R') && (nxt === '"' || nxt === "'"))) {
      const isRaw = ch === 'r' || ch === 'R';
      const quote = isRaw ? nxt : ch;
      const sStart = i;
      let closed = false;
      out[i++] = ' ';
      if (isRaw) out[i++] = ' ';
      while (i < n) {
        if (text[i] === '\\' && i + 1 < n) {
          out[i] = blankChar(text[i]); i++;
          out[i] = blankChar(text[i]); i++;
          continue;
        }
        if (text[i] === quote) {
          out[i++] = ' ';
          closed = true;
          break;
        }
        out[i] = blankChar(text[i]);
        i++;
      }
      stringRanges.push({ start: sStart, end: i, closed });
      continue;
    }
    out[i] = ch;
    i++;
  }

  return { masked: out.join(''), stringRanges, commentRanges };
}

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const dp = Array.from({ length: m + 1 }, (_, i) => i);
  for (let j = 1; j <= n; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= m; i++) {
      const tmp = dp[i];
      dp[i] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[i], dp[i - 1]);
      prev = tmp;
    }
  }
  return dp[m];
}

function suggestClosest(name, candidates) {
  let best = null;
  let bestDist = 3;
  for (const c of candidates) {
    if (!c || c === name) continue;
    const d = editDistance(name, c);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}


function extractReceiverExpression(text, masked, dotOffset) {
  let i = dotOffset - 1;
  while (i >= 0 && /\s/.test(text[i])) i--;
  if (i < 0) return '';
  let end = i + 1;
  let paren = 0;
  let brack = 0;
  let brace = 0;
  while (i >= 0) {
    const ch = masked[i];
    if (ch === ')') paren++;
    else if (ch === '(') {
      if (paren === 0) break;
      paren--;
    } else if (ch === ']') brack++;
    else if (ch === '[') {
      if (brack === 0) break;
      brack--;
    } else if (ch === '}') brace++;
    else if (ch === '{') {
      if (brace === 0) break;
      brace--;
    } else if (paren === 0 && brack === 0 && brace === 0) {
      if (!/[A-Za-z0-9_.\u0080-\uffff]/.test(ch)) {
        // Include string literal receiver ending right at i
        if (i + 1 === end && (text[i] === '"' || text[i] === "'")) {
          const q = text[i];
          i--;
          while (i >= 0) {
            if (text[i] === q && text[i - 1] !== '\\') break;
            i--;
          }
          return text.slice(Math.max(0, i), end).trim();
        }
        break;
      }
    }
    i--;
  }
  return text.slice(i + 1, end).trim();
}


function findDotReceiver(text, masked, wordStartOffset) {
  let prevIdx = wordStartOffset - 1;
  while (prevIdx >= 0 && /[ \t]/.test(masked[prevIdx])) prevIdx--;
  if (prevIdx < 0 || masked[prevIdx] !== '.') return null;
  return {
    dotIndex: prevIdx,
    receiverExpr: extractReceiverExpression(text, masked, prevIdx),
  };
}


module.exports = {
  LineIndex,
  isInRanges,
  isOffsetInComment,
  isOffsetInString,
  isDeclarationNamePosition,
  getEnclosingDelimiter,
  isParameterNamePosition,
  defaultModuleAlias,
  maskCode,
  suggestClosest,
  extractReceiverExpression,
  findDotReceiver,
};
