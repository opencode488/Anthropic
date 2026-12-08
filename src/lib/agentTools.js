import dns from 'dns/promises';
import net from 'net';
import { addMemory } from './memoryStore.js';

function isPrivateIp(ip) {
  if (!net.isIP(ip)) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const normalized = ip.toLowerCase();
  if (
    normalized === '::1' ||
    normalized === '::' ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe80') ||
    normalized.startsWith('::ffff:127.') ||
    normalized.startsWith('::ffff:10.') ||
    normalized.startsWith('::ffff:192.168.')
  ) {
    return true;
  }
  return false;
}

async function assertPublicUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are allowed');
  }
  const hostname = parsed.hostname;
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local')) {
    throw new Error('Private or local hostnames are blocked');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) throw new Error('Private IP addresses are blocked');
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records.length || records.some((r) => isPrivateIp(r.address))) {
    throw new Error('Target resolves to a private or unreachable IP address');
  }
  return parsed;
}

function stripHtmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Safe recursive-descent math evaluator without eval().
 */
export function evaluateMathExpression(expr) {
  const src = String(expr || '').trim();
  if (!src || src.length > 200) {
    throw new Error('Expression must be 1-200 characters');
  }

  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < src.length && /[0-9.]/.test(src[i])) {
        numStr += src[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error(`Invalid number: ${numStr}`);
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i])) {
        ident += src[i++];
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }
    if ('+-*/%^(),'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`Unsupported character: ${ch}`);
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const MATH_FUNCS = {
    sqrt: Math.sqrt,
    abs: Math.abs,
    round: Math.round,
    floor: Math.floor,
    ceil: Math.ceil,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    log: Math.log,
    log10: Math.log10,
    min: Math.min,
    max: Math.max,
    pow: Math.pow,
  };
  const CONSTS = { pi: Math.PI, e: Math.E };

  function parseExpr() {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    while (
      peek()?.type === 'op' &&
      (peek().value === '*' || peek().value === '/' || peek().value === '%')
    ) {
      const op = consume().value;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else {
        left %= right;
      }
    }
    return left;
  }

  function parsePower() {
    const base = parseUnary();
    if (peek()?.type === 'op' && peek().value === '^') {
      consume();
      return Math.pow(base, parsePower());
    }
    return base;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');
    if (tok.type === 'num') {
      consume();
      return tok.value;
    }
    if (tok.type === 'ident') {
      consume();
      if (peek()?.type === 'op' && peek().value === '(') {
        consume();
        const args = [];
        if (!(peek()?.type === 'op' && peek().value === ')')) {
          args.push(parseExpr());
          while (peek()?.type === 'op' && peek().value === ',') {
            consume();
            args.push(parseExpr());
          }
        }
        if (consume()?.value !== ')') throw new Error('Missing closing parenthesis');
        const fn = MATH_FUNCS[tok.value];
        if (!fn) throw new Error(`Unknown function: ${tok.value}`);
        return fn(...args);
      }
      if (tok.value in CONSTS) return CONSTS[tok.value];
      throw new Error(`Unknown identifier: ${tok.value}`);
    }
    if (tok.type === 'op' && tok.value === '(') {
      consume();
      const val = parseExpr();
      if (consume()?.value !== ')') throw new Error('Missing closing parenthesis');
      return val;
    }
    throw new Error(`Unexpected token: ${tok.value}`);
  }

  const result = parseExpr();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing input');
  }
  if (!Number.isFinite(result)) {
    throw new Error('Result is not finite');
  }
  return result;
}

async function runWebSearch(query) {
  const q = String(query || '').trim();
  if (!q) return { error: 'Search query is required' };

  if (process.env.TAVILY_API_KEY) {
    try {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: process.env.TAVILY_API_KEY,
          query: q,
          max_results: 5,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = await res.json();
        return {
          query: q,
          source: 'tavily',
          results: (data.results || []).map((r) => ({
            title: r.title,
            url: r.url,
            snippet: r.content?.slice(0, 400),
          })),
        };
      }
    } catch {
      // Fall through to free public search APIs
    }
  }

  const [ddgRes, enWikiRes, idWikiRes] = await Promise.allSettled([
    fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1`, {
      signal: AbortSignal.timeout(6000),
    }).then((r) => r.json()),
    fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=3&format=json`,
      { signal: AbortSignal.timeout(6000) }
    ).then((r) => r.json()),
    fetch(
      `https://id.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=2&format=json`,
      { signal: AbortSignal.timeout(6000) }
    ).then((r) => r.json()),
  ]);

  const results = [];
  if (ddgRes.status === 'fulfilled') {
    const ddg = ddgRes.value;
    if (ddg.AbstractText) {
      results.push({
        title: ddg.Heading || q,
        url: ddg.AbstractURL || '',
        snippet: ddg.AbstractText,
      });
    }
    for (const topic of (ddg.RelatedTopics || []).slice(0, 3)) {
      if (topic?.Text) {
        results.push({
          title: topic.FirstURL || 'Related',
          url: topic.FirstURL || '',
          snippet: topic.Text,
        });
      }
    }
  }

  if (enWikiRes.status === 'fulfilled') {
    for (const item of enWikiRes.value?.query?.search || []) {
      results.push({
        title: `${item.title} (Wikipedia EN)`,
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`,
        snippet: stripHtmlToText(item.snippet || ''),
      });
    }
  }

  if (idWikiRes.status === 'fulfilled') {
    for (const item of idWikiRes.value?.query?.search || []) {
      results.push({
        title: `${item.title} (Wikipedia ID)`,
        url: `https://id.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`,
        snippet: stripHtmlToText(item.snippet || ''),
      });
    }
  }

  return { query: q, results: results.slice(0, 6) };
}

function extractHtmlDiagnostics(html, baseUrl) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripHtmlToText(titleMatch[1]).slice(0, 200) : '';

  const metaDescMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const metaDescription = metaDescMatch ? metaDescMatch[1].trim().slice(0, 300) : '';

  const headings = [];
  const headingRe = /<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/gi;
  let hm;
  while ((hm = headingRe.exec(html)) !== null && headings.length < 15) {
    const txt = stripHtmlToText(hm[2]);
    if (txt) headings.push(`${hm[1].toUpperCase()}: ${txt.slice(0, 140)}`);
  }

  const links = [];
  const seenLinks = new Set();
  const linkRe = /<a[^>]+href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let lm;
  while ((lm = linkRe.exec(html)) !== null && links.length < 25) {
    let href = lm[1].trim();
    try {
      href = new URL(href, baseUrl).toString();
    } catch {
      // keep raw href
    }
    if (!seenLinks.has(href)) {
      seenLinks.add(href);
      links.push({ href: href.slice(0, 200), text: stripHtmlToText(lm[2]).slice(0, 80) });
    }
  }

  const imagesWithoutAlt = [];
  let imageCount = 0;
  const imgRe = /<img\b([^>]*)>/gi;
  let im;
  while ((im = imgRe.exec(html)) !== null) {
    imageCount += 1;
    const attrs = im[1];
    const srcM = attrs.match(/src=["']([^"']+)["']/i);
    const altM = attrs.match(/alt=["']([^"']*)["']/i);
    if (!altM || !altM[1].trim()) {
      imagesWithoutAlt.push(srcM ? srcM[1].slice(0, 120) : '(no src)');
    }
  }

  const scripts = [];
  const scriptRe = /<script[^>]+src=["']([^"']+)["']/gi;
  let sm;
  while ((sm = scriptRe.exec(html)) !== null && scripts.length < 20) {
    scripts.push(sm[1].slice(0, 200));
  }

  return {
    title,
    metaDescription,
    headings,
    links,
    imageCount,
    imagesMissingAlt: imagesWithoutAlt.slice(0, 10),
    scripts,
  };
}

async function runFetchUrl(rawUrl) {
  const parsed = await assertPublicUrl(rawUrl);
  const res = await fetch(parsed.toString(), {
    headers: { 'User-Agent': 'AgentAI/1.0' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    return { url: parsed.toString(), status: res.status, error: `HTTP ${res.status}` };
  }
  const contentType = res.headers.get('content-type') || '';
  const raw = await res.text();
  if (contentType.includes('html')) {
    const clean = stripHtmlToText(raw);
    const diagnostics = extractHtmlDiagnostics(raw, parsed.toString());
    return {
      url: parsed.toString(),
      status: res.status,
      contentType,
      diagnostics,
      rawHtmlHead: raw.slice(0, 2500),
      content: clean.slice(0, 7000),
    };
  }
  return {
    url: parsed.toString(),
    status: res.status,
    contentType,
    content: raw.slice(0, 8000),
  };
}

export function getAgentToolDefinitions({ webSearchEnabled = true, memoryEnabled = true } = {}) {
  const tools = [
    {
      type: 'function',
      function: {
        name: 'get_current_time',
        description: 'Get the current date, time, and timezone.',
        parameters: {
          type: 'object',
          properties: {
            timezone: {
              type: 'string',
              description: 'Optional IANA timezone, e.g. Asia/Jakarta or UTC.',
            },
          },
          required: [],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'calculate',
        description: 'Evaluate a mathematical expression accurately (arithmetic, trig, logs, powers).',
        parameters: {
          type: 'object',
          properties: {
            expression: {
              type: 'string',
              description: 'Math expression like "(125 * 4.5) / 2" or "sqrt(144) + pi".',
            },
          },
          required: ['expression'],
        },
      },
    },
  ];

  if (webSearchEnabled) {
    tools.push(
      {
        type: 'function',
        function: {
          name: 'web_search',
          description: 'Search public knowledge and recent topics on the web.',
          parameters: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'Concise search query.',
              },
            },
            required: ['query'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'fetch_url',
          description: 'Fetch and read the text content of a public http/https webpage or JSON URL.',
          parameters: {
            type: 'object',
            properties: {
              url: {
                type: 'string',
                description: 'Full public URL starting with http:// or https://.',
              },
            },
            required: ['url'],
          },
        },
      }
    );
  }

  if (memoryEnabled) {
    tools.push({
      type: 'function',
      function: {
        name: 'save_memory',
        description:
          'Save an important long-term fact or preference about the user (e.g. name, role, preferred language, ongoing project) so it is remembered across all future chats.',
        parameters: {
          type: 'object',
          properties: {
            fact: {
              type: 'string',
              description: 'Short, clear factual statement to remember.',
            },
          },
          required: ['fact'],
        },
      },
    });
  }

  return tools;
}

export async function executeAgentTool(
  name,
  args = {},
  { userId = 'default', webSearchEnabled = true, memoryEnabled = true } = {}
) {
  try {
    if (name === 'get_current_time') {
      const tz = args?.timezone || 'Asia/Jakarta';
      const now = new Date();
      let formatted = now.toISOString();
      try {
        formatted = now.toLocaleString('en-US', {
          timeZone: tz,
          dateStyle: 'full',
          timeStyle: 'long',
        });
      } catch {
        // Fallback to ISO if invalid timezone
      }
      return JSON.stringify({ iso: now.toISOString(), timezone: tz, formatted });
    }

    if (name === 'calculate') {
      const result = evaluateMathExpression(args?.expression);
      return JSON.stringify({ expression: args?.expression, result });
    }

    if (name === 'web_search') {
      if (!webSearchEnabled) return JSON.stringify({ error: 'Web search is disabled in settings' });
      return JSON.stringify(await runWebSearch(args?.query));
    }

    if (name === 'fetch_url') {
      if (!webSearchEnabled) return JSON.stringify({ error: 'URL fetching is disabled in settings' });
      return JSON.stringify(await runFetchUrl(args?.url));
    }

    if (name === 'save_memory') {
      if (!memoryEnabled) return JSON.stringify({ error: 'Long-term memory is disabled in settings' });
      const res = await addMemory(args?.fact, userId);
      return JSON.stringify({ saved: true, duplicate: res.duplicate, fact: res.item.fact });
    }

    return JSON.stringify({ error: `Unknown tool: ${name}` });
  } catch (error) {
    return JSON.stringify({ error: error.message || 'Tool execution failed' });
  }
}

