/**
 * Turns the scanned pages of the signed sale document into a single PDF (A4 portrait, one page per photo) and keeps
 * a scanner-like high-contrast grayscale look. Everything happens in the browser; no PDF library is needed.
 */

function bytesFromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function base64FromBytes(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function dataUrlParts(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error('La imagen no tiene un formato válido.');
  return { mime: match[1], bytes: bytesFromBase64(match[2]) };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    image.src = src;
  });
}

/** Grayscale, contrast and white background, so a photographed document reads like a scan. */
export async function enhanceScan(dataUrl: string): Promise<string> {
  const image = await loadImage(dataUrl);
  const maxEdge = 1800;
  const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
  const width = Math.max(1, Math.round((image.naturalWidth || image.width) * scale));
  const height = Math.max(1, Math.round((image.naturalHeight || image.height) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const contrasted = Math.max(0, Math.min(255, (gray - 128) * 1.35 + 140));
    data[i] = contrasted;
    data[i + 1] = contrasted;
    data[i + 2] = contrasted;
  }
  ctx.putImageData(pixels, 0, 0);
  let quality = 0.86;
  let output = canvas.toDataURL('image/jpeg', quality);
  while (output.length > 4 * 1024 * 1024 && quality > 0.4) {
    quality -= 0.1;
    output = canvas.toDataURL('image/jpeg', quality);
  }
  return output;
}

const A4_WIDTH = 595;
const A4_HEIGHT = 842;
const MARGIN = 24;

/** Builds a PDF data URL with one JPEG image per page, fitted and centred on A4 portrait. */
export async function imagesToPdfDataUrl(images: string[]): Promise<string> {
  if (images.length === 0) throw new Error('Agrega al menos una página del documento.');
  const encoder = new TextEncoder();
  const pages: { bytes: Uint8Array; width: number; height: number }[] = [];
  for (const image of images) {
    const { mime, bytes } = dataUrlParts(image);
    if (mime !== 'image/jpeg') throw new Error('Las páginas deben estar en formato JPG.');
    const element = await loadImage(image);
    pages.push({
      bytes,
      width: element.naturalWidth || element.width,
      height: element.naturalHeight || element.height,
    });
  }

  const totalObjects = 2 + pages.length * 3;
  const bodies: Uint8Array[] = new Array(totalObjects + 1);
  const kids: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    const pageId = 3 + i * 3;
    const imageId = 4 + i * 3;
    const contentId = 5 + i * 3;
    kids.push(`${pageId} 0 R`);
    bodies[pageId] = encoder.encode(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH} ${A4_HEIGHT}] ` +
        `/Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    const page = pages[i];
    const scale = Math.min(
      (A4_WIDTH - MARGIN * 2) / page.width,
      (A4_HEIGHT - MARGIN * 2) / page.height,
    );
    const drawWidth = page.width * scale;
    const drawHeight = page.height * scale;
    const x = (A4_WIDTH - drawWidth) / 2;
    const y = A4_HEIGHT - MARGIN - drawHeight;
    const content = `q\n${drawWidth.toFixed(2)} 0 0 ${drawHeight.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm\n/Im0 Do\nQ\n`;
    const contentBytes = encoder.encode(content);
    bodies[contentId] = encoder.encode(
      `<< /Length ${contentBytes.length} >>\nstream\n${content}endstream`,
    );
    const imageHeader = encoder.encode(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`,
    );
    const imageFooter = encoder.encode('\nendstream');
    const merged = new Uint8Array(imageHeader.length + page.bytes.length + imageFooter.length);
    merged.set(imageHeader, 0);
    merged.set(page.bytes, imageHeader.length);
    merged.set(imageFooter, imageHeader.length + page.bytes.length);
    bodies[imageId] = merged;
  }
  bodies[1] = encoder.encode('<< /Type /Catalog /Pages 2 0 R >>');
  bodies[2] = encoder.encode(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`);

  const chunks: Uint8Array[] = [];
  const offsets: number[] = new Array(totalObjects + 1).fill(0);
  let length = 0;
  const push = (chunk: Uint8Array) => {
    chunks.push(chunk);
    length += chunk.length;
  };
  push(encoder.encode('%PDF-1.4\n'));
  for (let id = 1; id <= totalObjects; id++) {
    offsets[id] = length;
    push(encoder.encode(`${id} 0 obj\n`));
    push(bodies[id]);
    push(encoder.encode('\nendobj\n'));
  }
  const xrefOffset = length;
  let xref = `xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= totalObjects; id++) {
    xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  push(encoder.encode(xref));

  const file = new Uint8Array(length);
  let position = 0;
  for (const chunk of chunks) {
    file.set(chunk, position);
    position += chunk.length;
  }
  return `data:application/pdf;base64,${base64FromBytes(file)}`;
}
