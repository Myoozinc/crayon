export type BookBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'blockquote'; text: string }
  | { type: 'divider' }
  | { type: 'image'; src: string; alt: string };

export function parseChapterHtmlToBlocks(html: string): BookBlock[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return [];

  const blocks: BookBlock[] = [];

  function walk(node: Element) {
    const tag = node.tagName.toLowerCase();

    if (tag === 'img') {
      const src = node.getAttribute('src') || '';
      if (src) {
        blocks.push({ type: 'image', src, alt: node.getAttribute('alt') || '' });
      }
      return;
    }

    if (tag === 'hr') {
      blocks.push({ type: 'divider' });
      return;
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) blocks.push({ type: 'heading', level: tag === 'h3' ? 3 : 2, text });
      return;
    }

    if (tag === 'blockquote') {
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) blocks.push({ type: 'blockquote', text });
      return;
    }

    if (tag === 'p' || tag === 'li') {
      const imgs = node.querySelectorAll('img');
      if (imgs.length > 0) {
        imgs.forEach((img) => {
          const src = img.getAttribute('src') || '';
          if (src) blocks.push({ type: 'image', src, alt: img.getAttribute('alt') || '' });
        });
      }
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) blocks.push({ type: 'paragraph', text });
      return;
    }

    if (node.children.length > 0) {
      Array.from(node.children).forEach(walk);
    } else {
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) blocks.push({ type: 'paragraph', text });
    }
  }

  Array.from(root.children).forEach(walk);
  return blocks;
}

export async function imageSrcToJpegOrPngBytes(
  src: string
): Promise<{ bytes: Uint8Array; format: 'png' | 'jpeg'; width: number; height: number } | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = src;
    });

    const w = img.naturalWidth || 800;
    const h = img.naturalHeight || 800;
    const maxDim = 2200;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const cw = Math.round(w * scale);
    const ch = Math.round(h * scale);

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);

    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
    if (!blob) return null;
    const buf = new Uint8Array(await blob.arrayBuffer());
    return { bytes: buf, format: 'jpeg', width: cw, height: ch };
  } catch {
    return null;
  }
}
