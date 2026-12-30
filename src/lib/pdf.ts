import { PDFDocument } from 'pdf-lib';

const PAGE_WIDTH = 595; // A4 in points

export interface PdfPart {
  bytes: ArrayBuffer;
  mime: string;
}

/** Puts photos and PDFs into one PDF, in the given order. Long photos get a long page. */
export async function joinAsPdf(parts: PdfPart[], title: string): Promise<Uint8Array> {
  // A single PDF is sent exactly as the shop made it, signatures and locks included.
  if (parts.length === 1 && parts[0].mime === 'application/pdf') return new Uint8Array(parts[0].bytes);

  const result = await PDFDocument.create();
  result.setTitle(title);
  result.setCreator('eParagon');
  for (const part of parts) {
    if (part.mime === 'application/pdf') {
      // Throws if the PDF is locked, because its pages can't be copied.
      const source = await PDFDocument.load(part.bytes);
      for (const page of await result.copyPages(source, source.getPageIndices())) result.addPage(page);
    } else {
      const image = await result.embedJpg(part.bytes);
      const height = (PAGE_WIDTH * image.height) / image.width;
      result.addPage([PAGE_WIDTH, height]).drawImage(image, { x: 0, y: 0, width: PAGE_WIDTH, height });
    }
  }
  return result.save();
}
