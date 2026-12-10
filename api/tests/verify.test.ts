import { describe, expect, it } from "vitest";
import { isSupported, verifyClaims, SourceEntry } from "../src/services/verify.js";

describe("isSupported", () => {
  it("accepts exact normalized quote with matching numbers", () => {
    const source = "## Revenue\n| Quarter | Revenue |\n| --- | --- |\n| Q3 2026 | $1,250.50 |\n";
    expect(
      isSupported(
        "Q3 2026 revenue was 1250.50 dollars.",
        "Q3 2026 | $1,250.50",
        source
      )
    ).toBe(true);
  });

  it("rejects short quotes under 8 normalized chars", () => {
    expect(isSupported("Revenue is 100.", "100", "Revenue is 100 million")).toBe(false);
  });

  it("rejects fabricated quotes not present in source", () => {
    expect(
      isSupported(
        "Revenue grew by 42%.",
        "Revenue grew by 42% year over year",
        "Revenue declined slightly in Q4."
      )
    ).toBe(false);
  });

  it("rejects claims containing numbers not present in the quote", () => {
    const source = "Operating margin reached 18.5% in FY2025 after cost reductions.";
    expect(
      isSupported(
        "Operating margin reached 19.5% in FY2025.",
        "Operating margin reached 18.5% in FY2025",
        source
      )
    ).toBe(false);
  });
});

describe("verifyClaims", () => {
  const sources = new Map<string, SourceEntry>([
    [
      "S1",
      {
        sourceId: "S1",
        documentId: "doc-1",
        documentName: "report.pdf",
        versionId: "ver-1",
        versionNumber: 1,
        page: 2,
        content: "| Item | Cost |\n| --- | --- |\n| Server Hosting | $450 |\n| Storage | $120 |",
      },
    ],
  ]);

  it("filters out unsupported claims and counts dropped claims", () => {
    const { supported, droppedCount } = verifyClaims(
      [
        {
          text: "Server Hosting costs $450.",
          sourceId: "S1",
          quote: "| Server Hosting | $450 |",
        },
        {
          text: "Total cost is $570.",
          sourceId: "S1",
          quote: "| Server Hosting | $450 |",
        },
        {
          text: "Marketing cost is $900.",
          sourceId: "S99",
          quote: "Marketing cost is $900",
        },
      ],
      sources
    );

    expect(supported).toHaveLength(1);
    expect(supported[0].page).toBe(2);
    expect(droppedCount).toBe(2);
  });

  it("ignores digits inside literal document filename when verifying claim numbers", () => {
    const fileSources = new Map<string, SourceEntry>([
      [
        "S1",
        {
          sourceId: "S1",
          documentId: "doc-2",
          documentName: "virallens_sample_v1.pdf",
          versionId: "ver-2",
          versionNumber: 1,
          page: 1,
          content: "Standard uptime SLA is 99.5% monthly availability.",
        },
      ],
    ]);

    const { supported, droppedCount } = verifyClaims(
      [
        {
          text: "The standard uptime SLA is 99.5% monthly availability according to virallens_sample_v1.pdf.",
          sourceId: "S1",
          quote: "Standard uptime SLA is 99.5% monthly availability.",
        },
      ],
      fileSources
    );
    expect(supported).toHaveLength(1);
    expect(droppedCount).toBe(0);
  });
});
