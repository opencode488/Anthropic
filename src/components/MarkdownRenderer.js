'use client';

import React, { useState, useMemo } from 'react';
import { Copy, Check } from 'lucide-react';
import { highlightCode } from '@/lib/syntaxHighlight';
import DocumentCard from '@/components/DocumentCard';

function CodeBlock({ language, code }) {
  const [copied, setCopied] = useState(false);
  const tokens = useMemo(() => highlightCode(code, language), [code, language]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="md-code-block">
      <div className="md-code-header">
        <span className="md-code-lang">{language || 'text'}</span>
        <button
          type="button"
          className="md-code-copy-btn"
          onClick={handleCopy}
          aria-label="Copy code"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="md-code-pre">
        <code>
          {tokens.map((tok, idx) =>
            tok.type === 'plain' ? (
              tok.text
            ) : (
              <span key={idx} className={`tok-${tok.type}`}>
                {tok.text}
              </span>
            )
          )}
        </code>
      </pre>
    </div>
  );
}

function renderInline(text, keyPrefix = 'in') {
  const tokens = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code key={key} className="md-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        tokens.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        tokens.push(token);
      }
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

function isTableDivider(line) {
  return /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
}

function parseTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function renderMarkdownBlocks(text, keyPrefix) {
  const lines = text.split('\n');
  const elements = [];
  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      elements.push(<hr key={`${keyPrefix}-hr-${blockIdx++}`} className="md-hr" />);
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const Tag = `h${level}`;
      elements.push(
        <Tag key={`${keyPrefix}-h-${blockIdx++}`} className={`md-h${level}`}>
          {renderInline(headingMatch[2], `${keyPrefix}-hi-${blockIdx}`)}
        </Tag>
      );
      i += 1;
      continue;
    }

    // Table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1])
    ) {
      const headers = parseTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      elements.push(
        <div key={`${keyPrefix}-tbl-${blockIdx++}`} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {headers.map((h, ci) => (
                  <th key={ci}>{renderInline(h, `${keyPrefix}-th-${blockIdx}-${ci}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci}>
                      {renderInline(row[ci] || '', `${keyPrefix}-td-${blockIdx}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      elements.push(
        <blockquote key={`${keyPrefix}-bq-${blockIdx++}`} className="md-blockquote">
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{renderInline(ql, `${keyPrefix}-bqi-${blockIdx}-${qi}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ul key={`${keyPrefix}-ul-${blockIdx++}`} className="md-list">
          {items.map((item, li) => (
            <li key={li}>{renderInline(item, `${keyPrefix}-uli-${blockIdx}-${li}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ol key={`${keyPrefix}-ol-${blockIdx++}`} className="md-list ordered">
          {items.map((item, li) => (
            <li key={li}>{renderInline(item, `${keyPrefix}-oli-${blockIdx}-${li}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*([-*_])\1{2,}\s*$/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    elements.push(
      <p key={`${keyPrefix}-p-${blockIdx++}`} className="md-paragraph">
        {paraLines.map((pl, pi) => (
          <React.Fragment key={pi}>
            {pi > 0 && <br />}
            {renderInline(pl, `${keyPrefix}-pi-${blockIdx}-${pi}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return elements;
}

/**
 * Safe zero-dependency Markdown renderer with fenced code block copy support.
 */
export default function MarkdownRenderer({ content = '' }) {
  const segments = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;
  let segIdx = 0;

  while ((match = fenceRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'markdown',
        value: content.slice(lastIndex, match.index),
        key: `md-${segIdx++}`,
      });
    }
    segments.push({
      type: 'code',
      language: match[1] || 'text',
      value: match[2].replace(/\n$/, ''),
      isStreaming: false,
      key: `code-${segIdx++}`,
    });
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < content.length) {
    const remaining = content.slice(lastIndex);
    // Handle an unclosed fenced code block while still streaming
    const openFence = remaining.match(/^([\s\S]*?)```([a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*)$/);
    if (openFence) {
      if (openFence[1]) {
        segments.push({
          type: 'markdown',
          value: openFence[1],
          key: `md-${segIdx++}`,
        });
      }
      segments.push({
        type: 'code',
        language: openFence[2] || 'text',
        value: openFence[3],
        isStreaming: true,
        key: `code-${segIdx++}`,
      });
    } else {
      segments.push({
        type: 'markdown',
        value: remaining,
        key: `md-${segIdx++}`,
      });
    }
  }

  return (
    <div className="md-root">
      {segments.map((seg) => {
        if (seg.type !== 'code') {
          return (
            <React.Fragment key={seg.key}>
              {renderMarkdownBlocks(seg.value, seg.key)}
            </React.Fragment>
          );
        }
        const langLower = String(seg.language || '').toLowerCase();
        if (langLower === 'document' || langLower === 'doc-file') {
          return (
            <DocumentCard
              key={seg.key}
              raw={seg.value}
              isStreaming={seg.isStreaming}
              renderPreview={(docBody) => renderMarkdownBlocks(docBody, `${seg.key}-prev`)}
            />
          );
        }
        return <CodeBlock key={seg.key} language={seg.language} code={seg.value} />;
      })}
    </div>
  );
}

