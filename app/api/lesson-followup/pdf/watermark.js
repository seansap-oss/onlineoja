import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';

export async function watermarkPdf(bytes, reference) {
  if (!/^[a-f0-9]{12}$/.test(reference)) throw new Error('Invalid PDF reference.');
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const pages = document.getPages();
  if (pages.length < 1 || pages.length > 30) throw new Error('Use a lesson PDF with one to 30 pages.');
  const font = await document.embedFont(StandardFonts.HelveticaBold);
  const text = `OnlineOja | Copy ${reference.toUpperCase()}`;
  for (const page of pages) {
    const { width, height } = page.getSize();
    const size = Math.min(26, width * .72 / font.widthOfTextAtSize(text, 1));
    page.drawText(text, {
      x: Math.max(4, width * .12), y: height * .43, size, font, rotate: degrees(26),
      opacity: .18, color: rgb(.07, .23, .17)
    });
  }
  document.setTitle('OnlineOja lesson material');
  return document.save();
}
