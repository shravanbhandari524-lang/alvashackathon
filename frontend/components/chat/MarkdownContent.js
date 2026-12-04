"use client";

import Link from "next/link";
import { replaceInlineUuids } from "@/lib/formatId";

function renderInline(text, keyPrefix = "inl") {
  const cleaned = replaceInlineUuids(String(text || ""));
  const tokens = [];
  const pattern =
    /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = pattern.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(cleaned.slice(lastIndex, match.index));
    }
    const raw = match[0];
    const key = `${keyPrefix}-${idx++}`;
    if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push(
        <strong key={key} className="font-semibold text-on-surface">
          {raw.slice(2, -2)}
        </strong>,
      );
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      tokens.push(
        <em key={key} className="italic">
          {raw.slice(1, -1)}
        </em>,
      );
    } else if (raw.startsWith("`") && raw.endsWith("`")) {
      tokens.push(
        <code
          key={key}
          className="rounded bg-surface-container px-1.5 py-0.5 font-mono text-xs text-on-surface"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith("[")) {
      const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(raw);
      if (m) {
        const label = m[1];
        const href = m[2];
        if (href.startsWith("/")) {
          tokens.push(
            <Link
              key={key}
              href={href}
              className="font-medium text-primary underline underline-offset-2"
            >
              {label}
            </Link>,
          );
        } else {
          tokens.push(
            <span key={key} className="font-medium text-primary">
              {label}
            </span>,
          );
        }
      } else {
        tokens.push(raw);
      }
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < cleaned.length) {
    tokens.push(cleaned.slice(lastIndex));
  }
  return tokens;
}

function isTableSeparator(line) {
  return /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
}

function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function parseBlocks(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      blocks.push({ type: "code", text: codeLines.join("\n") });
      continue;
    }

    // Markdown table: header + separator + rows
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(lines[i]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim()) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        text: headingMatch[2],
      });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ type: "quote", text: quoteLines.join(" ") });
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    // Paragraph (stop at next structural block)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("```") &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith(">") &&
      !(
        lines[i].trim().includes("|") &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: "p", text: paraLines.join(" ") });
  }

  return blocks;
}

export default function MarkdownContent({ content }) {
  const blocks = parseBlocks(content);

  return (
    <div className="space-y-3 font-body text-sm leading-[1.6] text-on-surface">
      {blocks.map((block, idx) => {
        if (block.type === "heading") {
          const cls =
            block.level === 1
              ? "text-base font-semibold text-on-surface"
              : block.level === 2
              ? "text-sm font-semibold text-on-surface"
              : "text-xs font-semibold uppercase tracking-wide text-on-surface-variant";
          return (
            <h3 key={idx} className={cls}>
              {renderInline(block.text, `h-${idx}`)}
            </h3>
          );
        }

        if (block.type === "hr") {
          return <hr key={idx} className="border-outline-variant/60" />;
        }

        if (block.type === "code") {
          return (
            <pre
              key={idx}
              className="overflow-x-auto rounded-lg bg-surface-container-low p-3 font-mono text-xs text-on-surface"
            >
              <code>{block.text}</code>
            </pre>
          );
        }

        if (block.type === "quote") {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-primary-container bg-surface-container-low/60 px-3 py-2 text-xs text-on-surface-variant"
            >
              {renderInline(block.text, `q-${idx}`)}
            </blockquote>
          );
        }

        if (block.type === "ul") {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5 text-on-surface">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item, `ul-${idx}-${itemIdx}`)}</li>
              ))}
            </ul>
          );
        }

        if (block.type === "ol") {
          return (
            <ol key={idx} className="list-decimal space-y-1 pl-5 text-on-surface">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item, `ol-${idx}-${itemIdx}`)}</li>
              ))}
            </ol>
          );
        }

        if (block.type === "table") {
          return (
            <div
              key={idx}
              className="overflow-x-auto rounded-lg border border-outline-variant bg-surface-container-lowest"
            >
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-outline-variant bg-surface-container-low text-xs font-semibold text-on-surface-variant">
                    {block.headers.map((head, hIdx) => (
                      <th
                        key={hIdx}
                        className="whitespace-nowrap px-3 py-2 font-medium"
                      >
                        {renderInline(head, `th-${idx}-${hIdx}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="transition-colors hover:bg-surface-container-low/45"
                    >
                      {block.headers.map((_h, cIdx) => {
                        const cell = row[cIdx] ?? "";
                        const isNumeric = /^(₹|INR|\d)/.test(cell.trim());
                        return (
                          <td
                            key={cIdx}
                            className={`px-3 py-2 align-top text-on-surface ${
                              isNumeric ? "tabular-nums" : ""
                            }`}
                          >
                            {renderInline(cell, `td-${idx}-${rIdx}-${cIdx}`)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return (
          <p key={idx} className="break-words text-on-surface">
            {renderInline(block.text, `p-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}
