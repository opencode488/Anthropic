const JS_KEYWORDS = new Set([
  'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
  'false', 'finally', 'for', 'from', 'function', 'if', 'implements', 'import',
  'in', 'instanceof', 'interface', 'let', 'new', 'null', 'of', 'package',
  'private', 'protected', 'public', 'return', 'static', 'super', 'switch',
  'this', 'throw', 'true', 'try', 'type', 'typeof', 'undefined', 'var',
  'void', 'while', 'with', 'yield',
]);

const PY_KEYWORDS = new Set([
  'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
  'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global',
  'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass',
  'raise', 'return', 'True', 'try', 'while', 'with', 'yield',
]);

const SQL_KEYWORDS = new Set([
  'add', 'all', 'alter', 'and', 'as', 'asc', 'between', 'by', 'case', 'cascade',
  'create', 'default', 'delete', 'desc', 'distinct', 'drop', 'else', 'end',
  'exists', 'false', 'from', 'group', 'having', 'if', 'in', 'index', 'inner',
  'insert', 'into', 'is', 'join', 'key', 'left', 'like', 'limit', 'not', 'null',
  'on', 'or', 'order', 'outer', 'primary', 'references', 'returning', 'right',
  'select', 'set', 'table', 'then', 'true', 'union', 'unique', 'update',
  'values', 'when', 'where',
]);

const BASH_KEYWORDS = new Set([
  'case', 'do', 'done', 'elif', 'else', 'esac', 'export', 'fi', 'for', 'function',
  'if', 'in', 'local', 'readonly', 'return', 'set', 'source', 'then', 'until',
  'while', 'echo', 'cd', 'git', 'npm', 'curl',
]);

const BUILTINS = new Set([
  'Array', 'Boolean', 'console', 'Date', 'document', 'Error', 'fetch', 'JSON',
  'Map', 'Math', 'Number', 'Object', 'Promise', 'React', 'Set', 'String',
  'window', 'useEffect', 'useState', 'useRef', 'useCallback', 'useMemo',
  'print', 'len', 'range', 'dict', 'list', 'str', 'int', 'float',
]);

const CSS_KEYWORDS = new Set([
  'absolute', 'auto', 'baseline', 'block', 'bold', 'border-box', 'both', 'bottom',
  'center', 'column', 'contain', 'content-box', 'cover', 'currentcolor', 'dashed',
  'default', 'dotted', 'ease', 'ease-in', 'ease-in-out', 'ease-out', 'end', 'fixed',
  'flex', 'flex-end', 'flex-start', 'grid', 'hidden', 'important', 'infinite',
  'inherit', 'initial', 'inline', 'inline-block', 'inline-flex', 'inline-grid',
  'italic', 'justify', 'left', 'linear', 'max-content', 'middle', 'min-content',
  'monospace', 'none', 'normal', 'nowrap', 'pointer', 'relative', 'repeat',
  'no-repeat', 'right', 'row', 'sans-serif', 'scroll', 'serif', 'solid',
  'space-around', 'space-between', 'space-evenly', 'start', 'static', 'sticky',
  'stretch', 'top', 'transparent', 'underline', 'unset', 'uppercase', 'lowercase',
  'capitalize', 'visible', 'wrap',
]);

function pushToken(tokens, type, text) {
  if (!text) return;
  const last = tokens[tokens.length - 1];
  if (last && last.type === type && type !== 'color') {
    last.text += text;
  } else {
    tokens.push({ type, text });
  }
}

function readQuoted(code, start, quoteChar) {
  let i = start + 1;
  while (i < code.length) {
    const ch = code[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === quoteChar) {
      return i + 1;
    }
    if (quoteChar !== '`' && ch === '\n') {
      return i;
    }
    i += 1;
  }
  return code.length;
}

function tokenizeCodeCommon(code, lang) {
  const tokens = [];
  const isPython = lang === 'py' || lang === 'python';
  const isBash = lang === 'sh' || lang === 'bash' || lang === 'zsh' || lang === 'shell';
  const isSql = lang === 'sql';
  const isJson = lang === 'json';
  const isYaml = lang === 'yaml' || lang === 'yml';
  const hashComments = isPython || isBash || isYaml;
  const keywordSet = isPython
    ? PY_KEYWORDS
    : isSql
      ? SQL_KEYWORDS
      : isBash
        ? BASH_KEYWORDS
        : JS_KEYWORDS;

  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];

    // Line comments
    if (
      (!isSql && !hashComments && ch === '/' && next === '/') ||
      (hashComments && ch === '#') ||
      (isSql && ch === '-' && next === '-')
    ) {
      const nl = code.indexOf('\n', i);
      const end = nl === -1 ? code.length : nl;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // Block comments
    if (!hashComments && ch === '/' && next === '*') {
      const close = code.indexOf('*/', i + 2);
      const end = close === -1 ? code.length : close + 2;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // Strings
    if (ch === '"' || ch === "'" || (ch === '`' && !isPython && !isSql && !isJson)) {
      const end = readQuoted(code, i, ch);
      const strText = code.slice(i, end);
      if (isJson) {
        let j = end;
        while (j < code.length && (code[j] === ' ' || code[j] === '\t')) j += 1;
        pushToken(tokens, code[j] === ':' ? 'property' : 'string', strText);
      } else {
        pushToken(tokens, 'string', strText);
      }
      i = end;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[a-zA-Z0-9_$]/.test(code[i - 1]))) {
      let end = i + 1;
      while (end < code.length && /[0-9a-fA-FxXoObB._]/.test(code[end])) {
        end += 1;
      }
      pushToken(tokens, 'number', code.slice(i, end));
      i = end;
      continue;
    }

    // Identifiers / Keywords / Functions
    if (/[a-zA-Z_$]/.test(ch)) {
      let end = i + 1;
      while (end < code.length && /[a-zA-Z0-9_$-]/.test(code[end])) {
        if (code[end] === '-' && !isBash) break;
        end += 1;
      }
      const word = code.slice(i, end);
      const lookup = isSql ? word.toLowerCase() : word;

      let j = end;
      while (j < code.length && (code[j] === ' ' || code[j] === '\t')) j += 1;
      const followedByParen = code[j] === '(';

      if (keywordSet.has(lookup)) {
        pushToken(tokens, 'keyword', word);
      } else if (BUILTINS.has(word)) {
        pushToken(tokens, 'type', word);
      } else if (followedByParen) {
        pushToken(tokens, 'function', word);
      } else if (code[j] === ':' && !isPython && !isSql && !isBash) {
        pushToken(tokens, 'property', word);
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word) && !isSql) {
        pushToken(tokens, 'type', word);
      } else {
        pushToken(tokens, 'plain', word);
      }
      i = end;
      continue;
    }

    // Operators & punctuation
    if (/[{}()[\]]/.test(ch)) {
      pushToken(tokens, 'bracket', ch);
      i += 1;
      continue;
    }

    if (/[.,:;]/.test(ch)) {
      pushToken(tokens, 'punctuation', ch);
      i += 1;
      continue;
    }

    if (/[=<>!+\-*/%&|^~?]/.test(ch)) {
      pushToken(tokens, 'operator', ch);
      i += 1;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i += 1;
  }

  return tokens;
}

function tokenizeCss(code) {
  const tokens = [];
  let i = 0;
  let inBlock = false;

  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];

    if (ch === '/' && next === '*') {
      const close = code.indexOf('*/', i + 2);
      const end = close === -1 ? code.length : close + 2;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const end = readQuoted(code, i, ch);
      pushToken(tokens, 'string', code.slice(i, end));
      i = end;
      continue;
    }

    if (ch === '{') {
      inBlock = true;
      pushToken(tokens, 'bracket', ch);
      i += 1;
      continue;
    }

    if (ch === '}') {
      inBlock = false;
      pushToken(tokens, 'bracket', ch);
      i += 1;
      continue;
    }

    // Hex colors like #2563eb or selector #id
    if (ch === '#' && /[0-9a-fA-F]/.test(next || '') && inBlock) {
      let end = i + 1;
      while (end < code.length && /[0-9a-fA-F]/.test(code[end])) end += 1;
      const hex = code.slice(i, end);
      const isHexLen = hex.length === 4 || hex.length === 5 || hex.length === 7 || hex.length === 9;
      pushToken(tokens, isHexLen ? 'color' : 'number', hex);
      i = end;
      continue;
    }

    if (!inBlock && (ch === '.' || ch === '#') && /[a-zA-Z_-]/.test(next || '')) {
      let end = i + 1;
      while (end < code.length && /[a-zA-Z0-9_-]/.test(code[end])) end += 1;
      pushToken(tokens, ch === '.' ? 'attr' : 'function', code.slice(i, end));
      i = end;
      continue;
    }

    if (!inBlock && ch === ':') {
      let end = i + 1;
      if (code[end] === ':') end += 1;
      while (end < code.length && /[a-zA-Z0-9_-]/.test(code[end])) end += 1;
      pushToken(tokens, 'keyword', code.slice(i, end));
      i = end;
      continue;
    }

    if (!inBlock && ch === '*') {
      pushToken(tokens, 'operator', ch);
      i += 1;
      continue;
    }

    // @media, @keyframes, etc.
    if (ch === '@') {
      let end = i + 1;
      while (end < code.length && /[a-zA-Z0-9_-]/.test(code[end])) end += 1;
      pushToken(tokens, 'keyword', code.slice(i, end));
      i = end;
      continue;
    }

    if (inBlock && ch === '!') {
      let end = i + 1;
      while (end < code.length && /[a-zA-Z]/.test(code[end])) end += 1;
      pushToken(tokens, 'keyword', code.slice(i, end));
      i = end;
      continue;
    }

    // Numbers & units
    if (/[0-9.]/.test(ch) && (ch !== '.' || /[0-9]/.test(next || '')) && (i === 0 || !/[a-zA-Z0-9_-]/.test(code[i - 1]))) {
      let end = i + 1;
      while (end < code.length && /[0-9.%a-zA-Z]/.test(code[end])) end += 1;
      pushToken(tokens, 'number', code.slice(i, end));
      i = end;
      continue;
    }

    // CSS property or selector identifier
    if (/[a-zA-Z_-]/.test(ch)) {
      let end = i + 1;
      while (end < code.length && /[a-zA-Z0-9_-]/.test(code[end])) end += 1;
      const word = code.slice(i, end);
      let j = end;
      while (j < code.length && (code[j] === ' ' || code[j] === '\t')) j += 1;

      if (word.startsWith('--')) {
        pushToken(tokens, 'property', word);
      } else if (inBlock && code[j] === ':') {
        pushToken(tokens, 'property', word);
      } else if (!inBlock) {
        pushToken(tokens, 'tag', word);
      } else if (code[j] === '(') {
        pushToken(tokens, 'function', word);
      } else if (CSS_KEYWORDS.has(word.toLowerCase())) {
        pushToken(tokens, 'keyword', word);
      } else {
        pushToken(tokens, 'value', word);
      }
      i = end;
      continue;
    }

    if (/[()]/.test(ch)) {
      pushToken(tokens, 'bracket', ch);
      i += 1;
      continue;
    }

    if (/[:;.,]/.test(ch)) {
      pushToken(tokens, 'punctuation', ch);
      i += 1;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i += 1;
  }

  return tokens;
}

function tokenizeHtmlTag(tagText, tokens) {
  let i = 0;
  if (tagText.startsWith('</')) {
    pushToken(tokens, 'punctuation', '</');
    i = 2;
  } else if (tagText.startsWith('<')) {
    pushToken(tokens, 'punctuation', '<');
    i = 1;
  }

  // Tag name
  let nameEnd = i;
  while (nameEnd < tagText.length && /[a-zA-Z0-9:_-]/.test(tagText[nameEnd])) {
    nameEnd += 1;
  }
  if (nameEnd > i) {
    pushToken(tokens, 'tag', tagText.slice(i, nameEnd));
    i = nameEnd;
  }

  while (i < tagText.length) {
    const ch = tagText[i];
    if (ch === '/' && tagText[i + 1] === '>') {
      pushToken(tokens, 'punctuation', '/>');
      i += 2;
      continue;
    }
    if (ch === '>') {
      pushToken(tokens, 'punctuation', '>');
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = readQuoted(tagText, i, ch);
      pushToken(tokens, 'string', tagText.slice(i, end));
      i = end;
      continue;
    }
    if (ch === '=') {
      pushToken(tokens, 'operator', '=');
      i += 1;
      continue;
    }
    if (/[a-zA-Z0-9_:@-]/.test(ch)) {
      let end = i + 1;
      while (end < tagText.length && /[a-zA-Z0-9_:@.-]/.test(tagText[end])) {
        end += 1;
      }
      pushToken(tokens, 'attr', tagText.slice(i, end));
      i = end;
      continue;
    }
    pushToken(tokens, 'plain', ch);
    i += 1;
  }
}

function tokenizeHtml(code) {
  const tokens = [];
  let i = 0;

  while (i < code.length) {
    if (code.startsWith('<!--', i)) {
      const close = code.indexOf('-->', i + 4);
      const end = close === -1 ? code.length : close + 3;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    if (code.slice(i, i + 9).toUpperCase() === '<!DOCTYPE') {
      const close = code.indexOf('>', i);
      const end = close === -1 ? code.length : close + 1;
      pushToken(tokens, 'keyword', code.slice(i, end));
      i = end;
      continue;
    }

    if (code[i] === '<' && (code[i + 1] === '/' || /[a-zA-Z]/.test(code[i + 1] || ''))) {
      // Find closing '>' outside quotes
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === '"' || code[j] === "'") {
          j = readQuoted(code, j, code[j]);
          continue;
        }
        if (code[j] === '>') {
          j += 1;
          break;
        }
        j += 1;
      }

      const tagSlice = code.slice(i, j);
      tokenizeHtmlTag(tagSlice, tokens);
      i = j;

      // Delegate <style>...</style> and <script>...</script> contents
      const openTagMatch = tagSlice.match(/^<(style|script)\b[^>]*>$/i);
      if (openTagMatch && !tagSlice.endsWith('/>')) {
        const tagName = openTagMatch[1].toLowerCase();
        const closeRe = new RegExp(`</${tagName}\\s*>`, 'i');
        const rest = code.slice(i);
        const closeMatch = closeRe.exec(rest);
        const innerEnd = closeMatch ? i + closeMatch.index : code.length;
        const innerCode = code.slice(i, innerEnd);
        if (innerCode) {
          const innerTokens =
            tagName === 'style'
              ? tokenizeCss(innerCode)
              : tokenizeCodeCommon(innerCode, 'js');
          for (const t of innerTokens) {
            pushToken(tokens, t.type, t.text);
          }
        }
        i = innerEnd;
      }
      continue;
    }

    const nextTag = code.indexOf('<', i + 1);
    const end = nextTag === -1 ? code.length : nextTag;
    pushToken(tokens, 'plain', code.slice(i, end));
    i = end;
  }

  return tokens;
}

/**
 * Tokenize a code snippet into syntax-highlighted spans without dangerouslySetInnerHTML.
 */
export function highlightCode(code = '', language = '') {
  const text = String(code || '');
  if (!text) return [];

  const lang = String(language || '').trim().toLowerCase();
  if (lang === 'html' || lang === 'htm' || lang === 'xml' || lang === 'svg') {
    return tokenizeHtml(text);
  }
  if (lang === 'css' || lang === 'scss') {
    return tokenizeCss(text);
  }
  if (lang === 'text' || lang === 'txt' || lang === 'plaintext') {
    return [{ type: 'plain', text }];
  }
  return tokenizeCodeCommon(text, lang);
}
