import { describe, expect, it } from "vitest";
import { chunkPages } from "../src/services/chunk.js";

describe("chunkPages", () => {
  it("never crosses page boundaries", () => {
    const chunks = chunkPages([
      { page: 1, markdown: "Page one short paragraph." },
      { page: 2, markdown: "Page two short paragraph." },
    ]);
    expect(chunks).toEqual([
      { page: 1, content: "Page one short paragraph." },
      { page: 2, content: "Page two short paragraph." },
    ]);
  });

  it("repeats table header when splitting an oversized table by rows", () => {
    const rows = Array.from({ length: 30 }, (_, i) => `| Row ${i + 1} | Value ${(i + 1) * 10} | Long description text to exceed limit |`);
    const table = [
      "| Item | Amount | Notes |",
      "| --- | --- | --- |",
      ...rows,
    ].join("\n");

    const chunks = chunkPages([{ page: 3, markdown: table }], 500);
    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.page).toBe(3);
      expect(chunk.content.startsWith("| Item | Amount | Notes |\n| --- | --- | --- |")).toBe(true);
    }
  });

  it("carries over table header from previous page when next page continues without header", () => {
    const chunks = chunkPages([
      {
        page: 1,
        markdown: [
          "# Financial Summary",
          "",
          "| Category | Q1 | Q2 |",
          "| --- | --- | --- |",
          "| Compute | $1,000 | $1,100 |",
        ].join("\n"),
      },
      {
        page: 2,
        markdown: [
          "| Bandwidth | $300 | $350 |",
          "| Support | $200 | $200 |",
        ].join("\n"),
      },
    ]);

    expect(chunks).toHaveLength(2);
    expect(chunks[1].page).toBe(2);
    expect(chunks[1].content).toContain("| Category | Q1 | Q2 |");
    expect(chunks[1].content).toContain("| Bandwidth | $300 | $350 |");
  });
});
