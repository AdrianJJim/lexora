"use client";

import type { ReactNode } from "react";

interface SimpleMarkdownProps {
  content: string;
  className?: string;
}

/**
 * Renderiza Markdown básico (negrita, cursiva, código inline, encabezados y listas)
 * como nodos React puros sin dangerouslySetInnerHTML.
 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Tokeniza **bold**, `code`, o *italic* (evitando espacios sueltos alrededor de *)
  const pattern = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*(?!\s)[^*\n]+?(?<!\s)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const k = `${keyPrefix}-t-${partIdx++}`;

    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={k} className="font-semibold text-[var(--dd-text-primary)]">
          {renderInline(token.slice(2, -2), k)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={k}
          className="rounded bg-[var(--dd-surface)] px-1 py-0.5 font-mono text-[0.9em] border border-[var(--dd-border-subtle)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={k} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

export function SimpleMarkdown({ content, className = "" }: SimpleMarkdownProps) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Encabezado Markdown (## / ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const k = `b-${blockIdx++}`;
      blocks.push(
        <p key={k} className="font-semibold text-[var(--dd-text-primary)]">
          {renderInline(headingMatch[2], k)}
        </p>
      );
      i++;
      continue;
    }

    // Lista con viñetas (- o *)
    if (/^\s*[-*•]\s+/.test(raw)) {
      const items: ReactNode[] = [];
      const listKey = `ul-${blockIdx++}`;
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\s*[-*•]\s+/, "");
        const ik = `${listKey}-${items.length}`;
        items.push(
          <li key={ik} className="leading-relaxed">
            {renderInline(itemText, ik)}
          </li>
        );
        i++;
      }
      blocks.push(
        <ul key={listKey} className="list-disc pl-5 space-y-1">
          {items}
        </ul>
      );
      continue;
    }

    // Lista numerada (1. / 2.) con posibles sub-viñetas indentadas debajo
    if (/^\s*\d+\.\s+/.test(raw)) {
      const items: ReactNode[] = [];
      const listKey = `ol-${blockIdx++}`;
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\s*\d+\.\s+/, "");
        const ik = `${listKey}-${items.length}`;
        i++;

        const subItems: ReactNode[] = [];
        while (i < lines.length && /^\s+[-*•]\s+/.test(lines[i])) {
          const subText = lines[i].replace(/^\s+[-*•]\s+/, "");
          const sk = `${ik}-sub-${subItems.length}`;
          subItems.push(
            <li key={sk} className="leading-relaxed">
              {renderInline(subText, sk)}
            </li>
          );
          i++;
        }

        items.push(
          <li key={ik} className="leading-relaxed space-y-1">
            <div>{renderInline(itemText, ik)}</div>
            {subItems.length > 0 && (
              <ul className="list-disc pl-4 space-y-0.5">{subItems}</ul>
            )}
          </li>
        );
      }
      blocks.push(
        <ol key={listKey} className="list-decimal pl-5 space-y-1.5">
          {items}
        </ol>
      );
      continue;
    }

    // Párrafo normal (agrupa líneas consecutivas hasta línea vacía o bloque nuevo)
    const paraLines: string[] = [];
    const pk = `p-${blockIdx++}`;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={pk} className="leading-relaxed">
        {paraLines.map((line, idx) => (
          <span key={`${pk}-l-${idx}`}>
            {idx > 0 && <br />}
            {renderInline(line, `${pk}-l-${idx}`)}
          </span>
        ))}
      </p>
    );
  }

  return (
    <div className={`space-y-2 break-words ${className}`}>
      {blocks.length > 0 ? blocks : content}
    </div>
  );
}
