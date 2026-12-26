import JSZip from 'jszip';
import type { BookProject } from '../types/book';
import { imageSrcToJpegOrPngBytes, parseChapterHtmlToBlocks } from './htmlParser';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function exportEpub3(
  project: BookProject,
  onProgress?: (msg: string) => void
): Promise<Blob> {
  onProgress?.('Preparando estructura oficial EPUB 3 para Amazon Kindle...');
  const zip = new JSZip();
  const bookUuid = `urn:uuid:crayon-${project.id}-${Date.now()}`;
  const modifiedIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const lang = project.language || 'es';

  // Per EPUB 3 spec, mimetype MUST be first and stored UNCOMPRESSED
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  const css = `body {
  font-family: Georgia, "Times New Roman", serif;
  line-height: 1.58;
  margin: 5%;
  color: #181615;
}
h1, h2, h3 {
  font-family: Georgia, serif;
  line-height: 1.2;
  page-break-after: avoid;
}
h1.chapter-title {
  text-align: center;
  margin-top: 2.2em;
  margin-bottom: 0.4em;
  font-size: 1.65em;
}
p.chapter-sub {
  text-align: center;
  font-style: italic;
  color: #555;
  margin-bottom: 2em;
}
p {
  margin: 0 0 0.7em 0;
  text-indent: 1.2em;
}
p.first {
  text-indent: 0;
}
blockquote {
  margin: 1.2em 1.5em;
  padding-left: 0.9em;
  border-left: 2px solid #A96852;
  font-style: italic;
  color: #3a3532;
}
figure {
  margin: 1.4em 0;
  text-align: center;
  page-break-inside: avoid;
}
figure img {
  max-width: 100%;
  height: auto;
}
figcaption {
  font-size: 0.85em;
  font-style: italic;
  color: #555;
  margin-top: 0.4em;
}
hr.scene-break {
  border: 0;
  text-align: center;
  margin: 1.6em 0;
}
hr.scene-break::after {
  content: "* * *";
  color: #777;
}
.title-page {
  text-align: center;
  margin-top: 22%;
}
.imprint {
  margin-top: 4em;
  font-size: 0.8em;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #666;
}`;

  zip.file('OEBPS/styles.css', css);

  const manifestItems: string[] = [
    '<item id="css" href="styles.css" media-type="text/css"/>',
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
    '<item id="titlepage" href="title.xhtml" media-type="application/xhtml+xml"/>',
  ];
  const spineItems: string[] = ['<itemref idref="titlepage"/>'];
  const navLinks: string[] = [];
  const ncxPoints: string[] = [];
  let playOrder = 1;

  // Optional cover image
  let hasCover = false;
  if (project.cover.frontImageUrl) {
    onProgress?.('Incrustando portada en EPUB 3...');
    const cov = await imageSrcToJpegOrPngBytes(project.cover.frontImageUrl);
    if (cov) {
      hasCover = true;
      zip.file('OEBPS/images/cover.jpg', cov.bytes);
      manifestItems.push('<item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>');
      manifestItems.push('<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>');
      spineItems.unshift('<itemref idref="cover"/>');
      zip.file(
        'OEBPS/cover.xhtml',
        `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}">
<head><title>${escapeXml(project.title)}</title><link rel="stylesheet" href="styles.css"/></head>
<body style="margin:0;padding:0;text-align:center;">
  <img src="images/cover.jpg" alt="${escapeXml(project.title)}" style="max-width:100%;max-height:100vh;"/>
</body>
</html>`
      );
    }
  }

  // Title page XHTML
  zip.file(
    'OEBPS/title.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}">
<head><title>${escapeXml(project.title)}</title><link rel="stylesheet" href="styles.css"/></head>
<body>
  <div class="title-page">
    <h1>${escapeXml(project.title)}</h1>
    ${project.subtitle.trim() ? `<p class="chapter-sub">${escapeXml(project.subtitle)}</p>` : ''}
    <p class="first" style="margin-top:2em;font-weight:bold;">${escapeXml(project.author)}</p>
    ${project.dedication.trim() ? `<p class="first" style="margin-top:2.5em;font-style:italic;">${escapeXml(project.dedication)}</p>` : ''}
    <p class="first imprint">${escapeXml(project.imprint || 'Editorial MYOOZ InC')}</p>
  </div>
</body>
</html>`
  );

  // Chapters + embedded images
  let imgCounter = 0;
  for (let i = 0; i < project.chapters.length; i++) {
    const ch = project.chapters[i];
    onProgress?.(`Empaquetando ${ch.title} (${i + 1}/${project.chapters.length})...`);
    const blocks = parseChapterHtmlToBlocks(ch.html);
    const bodyParts: string[] = [
      `<h1 class="chapter-title">${escapeXml(ch.title)}</h1>`,
      ...(ch.subtitle?.trim() ? [`<p class="chapter-sub">${escapeXml(ch.subtitle)}</p>`] : []),
    ];

    let isFirst = true;
    for (const blk of blocks) {
      if (blk.type === 'heading') {
        bodyParts.push(`<h${blk.level}>${escapeXml(blk.text)}</h${blk.level}>`);
        isFirst = true;
      } else if (blk.type === 'blockquote') {
        bodyParts.push(`<blockquote><p class="first">${escapeXml(blk.text)}</p></blockquote>`);
        isFirst = true;
      } else if (blk.type === 'divider') {
        bodyParts.push('<hr class="scene-break"/>');
        isFirst = true;
      } else if (blk.type === 'image') {
        const imgBytes = await imageSrcToJpegOrPngBytes(blk.src);
        if (imgBytes) {
          imgCounter += 1;
          const imgName = `img-${imgCounter}.jpg`;
          zip.file(`OEBPS/images/${imgName}`, imgBytes.bytes);
          manifestItems.push(`<item id="img-${imgCounter}" href="images/${imgName}" media-type="image/jpeg"/>`);
          bodyParts.push(
            `<figure><img src="images/${imgName}" alt="${escapeXml(blk.alt || ch.title)}"/>${
              blk.alt.trim() ? `<figcaption>${escapeXml(blk.alt)}</figcaption>` : ''
            }</figure>`
          );
        }
      } else {
        bodyParts.push(`<p${isFirst ? ' class="first"' : ''}>${escapeXml(blk.text)}</p>`);
        isFirst = false;
      }
    }

    const fileName = `chapter-${i + 1}.xhtml`;
    zip.file(
      `OEBPS/${fileName}`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}">
<head><title>${escapeXml(ch.title)}</title><link rel="stylesheet" href="styles.css"/></head>
<body>
${bodyParts.join('\n')}
</body>
</html>`
    );

    manifestItems.push(`<item id="ch-${i + 1}" href="${fileName}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="ch-${i + 1}"/>`);
    navLinks.push(`<li><a href="${fileName}">${escapeXml(ch.title)}</a></li>`);
    ncxPoints.push(`<navPoint id="np-${playOrder}" playOrder="${playOrder}">
      <navLabel><text>${escapeXml(ch.title)}</text></navLabel>
      <content src="${fileName}"/>
    </navPoint>`);
    playOrder += 1;
  }

  // EPUB 3 Navigation Document
  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}">
<head><title>Índice</title><link rel="stylesheet" href="styles.css"/></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Índice</h1>
    <ol>${navLinks.join('\n')}</ol>
  </nav>
</body>
</html>`
  );

  // Legacy NCX for older Kindle devices
  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${bookUuid}"/>
  </head>
  <docTitle><text>${escapeXml(project.title)}</text></docTitle>
  <navMap>${ncxPoints.join('\n')}</navMap>
</ncx>`
  );

  // OPF Package Document
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId" xml:lang="${lang}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">${bookUuid}</dc:identifier>
    <dc:title>${escapeXml(project.title)}</dc:title>
    <dc:creator>${escapeXml(project.author || 'MYOOZ InC')}</dc:creator>
    <dc:publisher>${escapeXml(project.imprint || 'Editorial MYOOZ InC')}</dc:publisher>
    <dc:language>${lang}</dc:language>
    <dc:description>${escapeXml(project.synopsis || '')}</dc:description>
    <meta property="dcterms:modified">${modifiedIso}</meta>
    ${hasCover ? '<meta name="cover" content="cover-image"/>' : ''}
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>`
  );

  onProgress?.('Generando archivo .epub final...');
  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
}
