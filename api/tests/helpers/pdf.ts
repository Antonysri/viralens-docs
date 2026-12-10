import { PDFDocument, StandardFonts } from "pdf-lib";

export async function makePdfBuffer(pagesText: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (const text of pagesText) {
    const page = doc.addPage([612, 792]);
    const lines = text.split("\n");
    let y = 740;
    for (const line of lines) {
      if (y < 50) break;
      page.drawText(line.slice(0, 90), {
        x: 50,
        y,
        size: 11,
        font,
      });
      y -= 16;
    }
  }

  return Buffer.from(await doc.save());
}
