const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[|*_#`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const numbers = (s: string): string[] =>
  s.replace(/,/g, "").match(/\d+(\.\d+)?/g) ?? [];

export function isSupported(claim: string, quote: string, source: string): boolean {
  const q = norm(quote);
  if (q.length < 8 || !norm(source).includes(q)) return false;
  const inQuote = new Set(numbers(quote));
  return numbers(claim).every((n) => inQuote.has(n));
}

export interface RawClaim {
  text: string;
  sourceId: string;
  quote: string;
}

export interface SourceEntry {
  sourceId: string;
  documentId: string;
  documentName: string;
  versionId: string;
  versionNumber: number;
  page: number;
  content: string;
}

export interface VerifiedClaim {
  text: string;
  sourceId: string;
  quote: string;
  documentId: string;
  documentName: string;
  versionId: string;
  versionNumber: number;
  page: number;
}

export function verifyClaims(
  rawClaims: RawClaim[],
  sourcesById: Map<string, SourceEntry>
): { supported: VerifiedClaim[]; droppedCount: number } {
  const supported: VerifiedClaim[] = [];
  let droppedCount = 0;

  for (const raw of rawClaims) {
    const src = sourcesById.get(raw.sourceId);
    if (!src || !raw.text.trim() || !raw.quote.trim()) {
      droppedCount += 1;
      continue;
    }

    const escapedDocName = src.documentName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const claimForVerify = src.documentName
      ? raw.text.replace(new RegExp(escapedDocName, "gi"), " ")
      : raw.text;

    if (!isSupported(claimForVerify, raw.quote, src.content)) {
      droppedCount += 1;
      continue;
    }

    supported.push({
      text: raw.text.trim(),
      sourceId: raw.sourceId,
      quote: raw.quote.trim(),
      documentId: src.documentId,
      documentName: src.documentName,
      versionId: src.versionId,
      versionNumber: src.versionNumber,
      page: src.page,
    });
  }

  return { supported, droppedCount };
}
