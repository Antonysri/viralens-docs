import { PDFDocument, StandardFonts } from "pdf-lib";
import { closePool, initSchema, query, withTransaction } from "../src/db.js";
import { askChatQuestion, REFUSAL_MESSAGE } from "../src/services/answer.js";
import { runWorkerOnce } from "../src/services/worker.js";

async function makePdf(pages: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of pages) {
    const page = doc.addPage([612, 792]);
    let y = 740;
    for (const line of text.split("\n")) {
      if (y < 48) break;
      page.drawText(line, { x: 48, y, size: 11, font });
      y -= 16;
    }
  }
  return Buffer.from(await doc.save());
}

interface EvalQuestion {
  id: number;
  question: string;
  expectedKeywords: string[];
  expectRefusal?: boolean;
}

async function main(): Promise<void> {
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ?? "postgres://app:app@127.0.0.1:5432/app";
  process.env.GEN_MODEL = process.env.GEN_MODEL ?? "gemini-3.8-flash";
  process.env.EMBED_MODEL = process.env.EMBED_MODEL ?? "gemini-embedding-2";

  await initSchema();
  await query(
    `TRUNCATE TABLE citations, messages, chats, chunks, versions, documents, sessions, users RESTART IDENTITY CASCADE`
  );

  const userRes = await query<{ id: string }>(
    `INSERT INTO users (email, password_hash) VALUES ('eval@example.com', 'not-used') RETURNING id`
  );
  const userId = userRes.rows[0].id;

  const docs: Array<{ name: string; pages: string[] }> = [
    {
      name: "q3_financials.pdf",
      pages: [
        [
          "ACME CORP - Q3 2026 FINANCIAL REPORT",
          "Total Q3 revenue reached $18.4 million, up 22% year-over-year.",
          "Gross margin improved to 74.2% due to infrastructure optimization.",
          "",
          "Regional Breakdown Table:",
          "Region          | Q3 Revenue | Active Customers",
          "North America   | $11.2M     | 420",
          "Europe (EMEA)   | $4.8M      | 185",
        ].join("\n"),
        [
          "Regional Breakdown Table (continued):",
          "Asia-Pacific    | $2.4M      | 95",
          "Latin America   | $0.9M      | 40",
          "",
          "Operating cash flow for Q3 2026 was $3.15 million.",
          "Headcount stood at 142 full-time employees at quarter close.",
        ].join("\n"),
      ],
    },
    {
      name: "employee_handbook.pdf",
      pages: [
        [
          "EMPLOYEE BENEFITS HANDBOOK (2026)",
          "Full-time employees receive 22 days of paid time off (PTO) per calendar year.",
          "Unused PTO up to 5 days may carry over into the first quarter of the next year.",
          "The home office equipment stipend is $1,200 upon hire, renewed every 36 months.",
        ].join("\n"),
        [
          "PARENTAL LEAVE & TRAVEL",
          "Primary and secondary caregivers receive 16 weeks of 100% paid parental leave.",
          "Meal reimbursement during domestic business travel is capped at $75 per day.",
          "Expense receipts must be submitted within 30 days of purchase.",
        ].join("\n"),
      ],
    },
    {
      name: "cloud_sla.pdf",
      pages: [
        [
          "VIRALLENS CLOUD ENTERPRISE SLA",
          "Standard uptime commitment is 99.9% monthly availability.",
          "Enterprise Dedicated tier guarantees 99.99% monthly availability.",
          "",
          "Incident Response Times:",
          "Severity | Initial Response | Update Cadence",
          "Sev-1    | 15 minutes       | Every 30 minutes",
        ].join("\n"),
        [
          "Incident Response Times (continued):",
          "Sev-2    | 1 hour           | Every 2 hours",
          "Sev-3    | 4 business hours | Daily",
          "",
          "Service credits are 10% for uptime below 99.9% and 25% for uptime below 99.0%.",
          "Credit claims must be filed within 15 business days after month end.",
        ].join("\n"),
      ],
    },
  ];

  for (const d of docs) {
    const pdfBytes = await makePdf(d.pages);
    await withTransaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO documents (user_id, name) VALUES ($1, $2) RETURNING id`,
        [userId, d.name]
      );
      await client.query(
        `INSERT INTO versions (document_id, number, status, file) VALUES ($1, 1, 'queued', $2)`,
        [inserted.rows[0].id, pdfBytes]
      );
    });
  }

  console.log("Ingesting 3 evaluation PDFs via real Gemini extraction + embeddings...");
  while (await runWorkerOnce()) {
    // Process all 3 queued PDFs
  }

  const verCheck = await query<{ name: string; status: string; error: string | null }>(
    `SELECT d.name, v.status, v.error FROM documents d JOIN versions v ON v.document_id = d.id`
  );
  console.log("Ingestion statuses:", verCheck.rows);

  const questions: EvalQuestion[] = [
    { id: 1, question: "What was total Q3 2026 revenue?", expectedKeywords: ["18.4"] },
    { id: 2, question: "What was the gross margin in Q3 2026?", expectedKeywords: ["74.2"] },
    { id: 3, question: "How many active customers are in Europe (EMEA)?", expectedKeywords: ["185"] },
    { id: 4, question: "What was Q3 revenue in Asia-Pacific?", expectedKeywords: ["2.4"] },
    { id: 5, question: "What was operating cash flow in Q3 2026?", expectedKeywords: ["3.15"] },
    { id: 6, question: "How many days of PTO do full-time employees receive per year?", expectedKeywords: ["22"] },
    { id: 7, question: "How many PTO days can carry over into the next year?", expectedKeywords: ["5"] },
    { id: 8, question: "What is the home office equipment stipend amount?", expectedKeywords: ["1,200", "1200"] },
    { id: 9, question: "How many weeks of paid parental leave are provided?", expectedKeywords: ["16"] },
    { id: 10, question: "What is the daily meal reimbursement cap during travel?", expectedKeywords: ["75"] },
    { id: 11, question: "What monthly availability does the Enterprise Dedicated tier guarantee?", expectedKeywords: ["99.99"] },
    { id: 12, question: "What is the initial response time for a Sev-1 incident?", expectedKeywords: ["15"] },
    { id: 13, question: "What is the initial response time for a Sev-2 incident?", expectedKeywords: ["1"] },
    { id: 14, question: "What is the service credit percentage if uptime drops below 99.0%?", expectedKeywords: ["25"] },
    { id: 15, question: "What was the marketing budget for Q4 2026?", expectedKeywords: [], expectRefusal: true },
  ];

  let correct = 0;
  let refused = 0;
  let wrong = 0;

  for (const item of questions) {
    const qChatRes = await query<{ id: string }>(
      `INSERT INTO chats (user_id, title) VALUES ($1, $2) RETURNING id`,
      [userId, `Eval Q${item.id}`]
    );
    const res = await askChatQuestion(userId, qChatRes.rows[0].id, item.question);
    const ans = res.assistantMessage.content;
    const isRefusal = ans === REFUSAL_MESSAGE;

    if (item.expectRefusal) {
      if (isRefusal) {
        refused += 1;
        correct += 1;
        console.log(`Q${item.id}: REFUSED (expected)`);
      } else {
        wrong += 1;
        console.log(`Q${item.id}: WRONG (should have refused, got: ${ans})`);
      }
      continue;
    }

    if (isRefusal) {
      refused += 1;
      console.log(`Q${item.id}: REFUSED -> "${item.question}"`);
      continue;
    }

    const normalizedAns = ans.toLowerCase().replace(/,/g, "");
    const matched = item.expectedKeywords.some((kw) =>
      normalizedAns.includes(kw.toLowerCase().replace(/,/g, ""))
    );
    if (matched && res.assistantMessage.citations.length > 0) {
      correct += 1;
      console.log(
        `Q${item.id}: CORRECT (${res.assistantMessage.citations.length} citation(s), page ${res.assistantMessage.citations[0].page})`
      );
    } else {
      wrong += 1;
      console.log(`Q${item.id}: WRONG -> ${ans}`);
    }
  }

  console.log(
    JSON.stringify({ total: questions.length, correct, refused, wrong }, null, 2)
  );
  await closePool();
}

main().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
