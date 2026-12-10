export interface PageMarkdown {
  page: number;
  markdown: string;
}

export interface PageChunk {
  page: number;
  content: string;
}

const DEFAULT_MAX_CHARS = 1500;
const TABLE_SEPARATOR_RE = /^\s*\|(?:\s*:?-{2,}:?\s*\|)+\s*$/;
const TABLE_ROW_RE = /^\s*\|.*\|\s*$/;

interface Block {
  kind: "heading" | "paragraph" | "table";
  text: string;
  tableHeader?: [string, string]; // [headerRow, separatorRow]
}

function isTableRow(line: string): boolean {
  return TABLE_ROW_RE.test(line);
}

function isTableSeparator(line: string): boolean {
  return TABLE_SEPARATOR_RE.test(line);
}

function parseBlocks(
  markdown: string,
  carriedHeader: [string, string] | null
): { blocks: Block[]; trailingTableHeader: [string, string] | null } {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let trailingTableHeader: [string, string] | null = null;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (line.trim() === "") {
      i += 1;
      continue;
    }

    // Markdown heading
    if (/^\s*#{1,6}\s+/.test(line)) {
      blocks.push({ kind: "heading", text: line.trimEnd() });
      trailingTableHeader = null;
      i += 1;
      continue;
    }

    // Markdown table with header + separator
    if (
      i + 1 < lines.length &&
      isTableRow(line) &&
      isTableSeparator(lines[i + 1])
    ) {
      const header: [string, string] = [line.trimEnd(), lines[i + 1].trimEnd()];
      const tableLines: string[] = [header[0], header[1]];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) {
        tableLines.push(lines[i].trimEnd());
        i += 1;
      }
      blocks.push({
        kind: "table",
        text: tableLines.join("\n"),
        tableHeader: header,
      });
      trailingTableHeader = header;
      continue;
    }

    // Continuation table at start of page (rows without header)
    if (carriedHeader && blocks.length === 0 && isTableRow(line)) {
      const tableLines: string[] = [carriedHeader[0], carriedHeader[1]];
      while (i < lines.length && isTableRow(lines[i])) {
        tableLines.push(lines[i].trimEnd());
        i += 1;
      }
      blocks.push({
        kind: "table",
        text: tableLines.join("\n"),
        tableHeader: carriedHeader,
      });
      trailingTableHeader = carriedHeader;
      continue;
    }

    // Paragraph (collect until blank line, heading, or table)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^\s*#{1,6}\s+/.test(lines[i]) &&
      !(i + 1 < lines.length && isTableRow(lines[i]) && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trimEnd());
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ kind: "paragraph", text: paraLines.join("\n") });
      trailingTableHeader = null;
    }
  }

  return { blocks, trailingTableHeader };
}

function splitOversizedTable(
  tableText: string,
  header: [string, string],
  maxChars: number
): string[] {
  const lines = tableText.split("\n");
  const headerBlock = `${header[0]}\n${header[1]}`;
  const dataRows = lines.slice(2);
  if (dataRows.length === 0) {
    return [headerBlock];
  }

  const chunks: string[] = [];
  let current = headerBlock;

  for (const row of dataRows) {
    const candidate = `${current}\n${row}`;
    if (candidate.length > maxChars && current !== headerBlock) {
      chunks.push(current);
      current = `${headerBlock}\n${row}`;
    } else {
      current = candidate;
    }
  }

  if (current !== headerBlock || chunks.length === 0) {
    chunks.push(current);
  }

  return chunks;
}

function splitOversizedParagraph(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const parts: string[] = [];
  let remaining = text;
  while (remaining.length > maxChars) {
    let splitIdx = remaining.lastIndexOf("\n", maxChars);
    if (splitIdx < maxChars * 0.4) {
      splitIdx = remaining.lastIndexOf(" ", maxChars);
    }
    if (splitIdx < maxChars * 0.4) {
      splitIdx = maxChars;
    }
    parts.push(remaining.slice(0, splitIdx).trim());
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining.length > 0) {
    parts.push(remaining);
  }
  return parts;
}

export function chunkPages(
  pages: PageMarkdown[],
  maxChars = DEFAULT_MAX_CHARS
): PageChunk[] {
  const sorted = [...pages].sort((a, b) => a.page - b.page);
  const allChunks: PageChunk[] = [];
  let carriedHeader: [string, string] | null = null;

  for (const pageEntry of sorted) {
    const trimmed = pageEntry.markdown.trim();
    if (!trimmed) {
      carriedHeader = null;
      continue;
    }

    const { blocks, trailingTableHeader } = parseBlocks(trimmed, carriedHeader);
    carriedHeader = trailingTableHeader;

    let current = "";
    const flush = () => {
      const cleaned = current.trim();
      if (cleaned.length > 0) {
        allChunks.push({ page: pageEntry.page, content: cleaned });
      }
      current = "";
    };

    for (const block of blocks) {
      // Split headings into a fresh chunk if current already has substantial content
      if (
        block.kind === "heading" &&
        current.length > 0 &&
        current.length + 2 + block.text.length > maxChars * 0.85
      ) {
        flush();
      }

      if (block.kind === "table" && block.tableHeader && block.text.length > maxChars) {
        if (current.length > 0) flush();
        const tableParts = splitOversizedTable(block.text, block.tableHeader, maxChars);
        for (const part of tableParts) {
          allChunks.push({ page: pageEntry.page, content: part });
        }
        continue;
      }

      if (block.kind === "paragraph" && block.text.length > maxChars) {
        if (current.length > 0) flush();
        const paraParts = splitOversizedParagraph(block.text, maxChars);
        for (const part of paraParts) {
          allChunks.push({ page: pageEntry.page, content: part });
        }
        continue;
      }

      const separator = current.length > 0 ? "\n\n" : "";
      if (current.length + separator.length + block.text.length > maxChars) {
        flush();
        current = block.text;
      } else {
        current = `${current}${separator}${block.text}`;
      }
    }

    flush();
  }

  return allChunks;
}
