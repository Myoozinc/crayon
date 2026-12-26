import {
  AlignmentType,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  TextRun,
} from 'docx';
import type { BookProject } from '../types/book';
import { imageSrcToJpegOrPngBytes, parseChapterHtmlToBlocks } from './htmlParser';

export async function exportBookDocx(
  project: BookProject,
  onProgress?: (msg: string) => void
): Promise<Blob> {
  onProgress?.('Construyendo manuscrito editable en formato Word (.docx)...');
  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 1800, after: 240 },
      children: [new TextRun({ text: project.title || 'Sin título', bold: true, size: 52 })],
    }),
  ];

  if (project.subtitle.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 360 },
        children: [new TextRun({ text: project.subtitle, italics: true, size: 28, color: '666666' })],
      })
    );
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 800, after: 400 },
      children: [new TextRun({ text: project.author || '', size: 26 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: project.imprint || 'Editorial MYOOZ InC', size: 20, color: '888888' })],
    }),
    new Paragraph({ children: [new PageBreak()] })
  );

  if (project.dedication.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 2000 },
        children: [new TextRun({ text: project.dedication, italics: true, size: 24 })],
      }),
      new Paragraph({ children: [new PageBreak()] })
    );
  }

  for (let i = 0; i < project.chapters.length; i++) {
    const ch = project.chapters[i];
    if (i > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        spacing: { before: 400, after: 160 },
        children: [new TextRun({ text: ch.title, bold: true, size: 36 })],
      })
    );
    if (ch.subtitle?.trim()) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 300 },
          children: [new TextRun({ text: ch.subtitle, italics: true, size: 22, color: '666666' })],
        })
      );
    }

    const blocks = parseChapterHtmlToBlocks(ch.html);
    for (const blk of blocks) {
      if (blk.type === 'heading') {
        children.push(
          new Paragraph({
            heading: blk.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
            spacing: { before: 280, after: 120 },
            children: [new TextRun({ text: blk.text, bold: true, size: blk.level === 2 ? 28 : 24 })],
          })
        );
      } else if (blk.type === 'blockquote') {
        children.push(
          new Paragraph({
            indent: { left: 560, right: 400 },
            spacing: { before: 160, after: 160 },
            children: [new TextRun({ text: blk.text, italics: true, size: 22, color: '444444' })],
          })
        );
      } else if (blk.type === 'divider') {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 200, after: 200 },
            children: [new TextRun({ text: '*   *   *', color: '888888', size: 22 })],
          })
        );
      } else if (blk.type === 'image') {
        const img = await imageSrcToJpegOrPngBytes(blk.src);
        if (img) {
          const maxW = 460;
          const scale = Math.min(1, maxW / img.width);
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 200, after: 120 },
              children: [
                new ImageRun({
                  data: img.bytes,
                  type: 'jpg',
                  transformation: {
                    width: Math.round(img.width * scale),
                    height: Math.round(img.height * scale),
                  },
                }),
              ],
            })
          );
          if (blk.alt.trim()) {
            children.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 200 },
                children: [new TextRun({ text: blk.alt, italics: true, size: 18, color: '666666' })],
              })
            );
          }
        }
      } else {
        children.push(
          new Paragraph({
            spacing: { after: 160, line: 340 },
            children: [new TextRun({ text: blk.text, size: 23 })],
          })
        );
      }
    }
  }

  const doc = new Document({
    creator: project.author || 'Editorial MYOOZ InC',
    title: project.title,
    description: project.synopsis,
    sections: [{ children }],
  });

  return Packer.toBlob(doc);
}
