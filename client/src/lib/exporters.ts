import { jsPDF } from 'jspdf';

export interface SvgSize {
  width: number;
  height: number;
}

export function svgSize(svg: string): SvgSize {
  const vb = /viewBox="\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/.exec(svg);
  if (vb) return { width: parseFloat(vb[3]), height: parseFloat(vb[4]) };
  const w = /<svg[^>]*\swidth="([\d.]+)/.exec(svg);
  const h = /<svg[^>]*\sheight="([\d.]+)/.exec(svg);
  return { width: w ? parseFloat(w[1]) : 800, height: h ? parseFloat(h[1]) : 600 };
}

/** Rasterizes an SVG string to a PNG blob (white background). */
export async function svgToPng(svg: string, scale = 2, maxPixels = 16_000_000): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const { width, height } = svgSize(svg);
  let s = scale;
  while (width * height * s * s > maxPixels && s > 0.25) s /= 1.5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * s));
  canvas.height = Math.max(1, Math.round(height * s));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Ensure explicit pixel size so the browser renders at the intended resolution.
  const sized = /<svg\b[^>]*\swidth=/.test(svg) ? svg : svg.replace(/<svg\b/, `<svg width="${width}" height="${height}"`);
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('SVG konnte nicht gerendert werden.'));
    img.src = src;
  });
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
  return { blob, dataUrl, width: canvas.width, height: canvas.height };
}

function stripXmlDecl(svg: string): string {
  return svg.replace(/<\?xml[^>]*\?>/, '').replace(/<!DOCTYPE[^>]*>/, '').trim();
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Places several SVGs next to (or below) each other with a title above each. */
export function combineSvgs(items: Array<{ title: string; svg: string }>, direction: 'horizontal' | 'vertical'): string {
  const GAP = 40;
  const TITLE = 34;
  let x = 0;
  let y = 0;
  let maxW = 0;
  let maxH = 0;
  const parts: string[] = [];
  for (const it of items) {
    const { width, height } = svgSize(it.svg);
    const inner = stripXmlDecl(it.svg).replace(/<svg\b([^>]*)>/, (_m, attrs: string) => {
      const cleaned = attrs.replace(/\s(width|height|x|y)="[^"]*"/g, '');
      return `<svg${cleaned} x="${x}" y="${y + TITLE}" width="${width}" height="${height}">`;
    });
    parts.push(`<text x="${x + 4}" y="${y + 22}" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#0f172a">${esc(it.title)}</text>`);
    parts.push(inner);
    if (direction === 'horizontal') {
      x += width + GAP;
      maxW = x - GAP;
      maxH = Math.max(maxH, height + TITLE);
    } else {
      y += height + TITLE + GAP;
      maxH = y - GAP;
      maxW = Math.max(maxW, width);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${maxW}" height="${maxH}" viewBox="0 0 ${maxW} ${maxH}"><rect width="100%" height="100%" fill="#fff"/>${parts.join('\n')}</svg>`;
}

// ---- PDF -------------------------------------------------------------------

/** jsPDF standard fonts support WinAnsi only – replace unsupported characters. */
export function pdfText(s: string): string {
  return s
    .replace(/[≤]/g, '<=')
    .replace(/[≥]/g, '>=')
    .replace(/[±]/g, '±')
    .replace(/[→]/g, '->')
    .replace(/[„“]/g, '"')
    .replace(/[^\u0000-ÿ€–—…‘’“”•]/g, '?');
}

export class PdfBuilder {
  doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  y = 15;
  readonly margin = 14;
  get pageW() {
    return this.doc.internal.pageSize.getWidth();
  }
  get pageH() {
    return this.doc.internal.pageSize.getHeight();
  }

  title(text: string, sub?: string) {
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(18);
    this.doc.text(pdfText(text), this.margin, this.y + 4);
    this.y += 10;
    if (sub) {
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(10);
      this.doc.setTextColor(100);
      this.doc.text(pdfText(sub), this.margin, this.y);
      this.doc.setTextColor(0);
      this.y += 6;
    }
  }

  heading(text: string) {
    this.ensure(14);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(13);
    this.doc.text(pdfText(text), this.margin, this.y + 4);
    this.y += 9;
  }

  ensure(h: number) {
    if (this.y + h > this.pageH - this.margin) this.newPage();
  }

  newPage() {
    this.doc.addPage();
    this.y = 15;
  }

  /** Key/value rows (only non-empty values). */
  fields(rows: Array<[string, string | undefined]>) {
    const keyW = 55;
    const valW = this.pageW - this.margin * 2 - keyW;
    this.doc.setFontSize(9.5);
    for (const [k, v] of rows) {
      if (!v || !v.trim()) continue;
      const lines = this.doc.splitTextToSize(pdfText(v), valW) as string[];
      const h = lines.length * 4.4 + 1.5;
      this.ensure(h);
      this.doc.setFont('helvetica', 'bold');
      this.doc.text(pdfText(k), this.margin, this.y + 3.5);
      this.doc.setFont('helvetica', 'normal');
      this.doc.text(lines, this.margin + keyW, this.y + 3.5);
      this.y += h;
    }
    this.y += 2;
  }

  /** Adds a PNG fitted to the remaining page area (starts new page if too little space). */
  image(dataUrl: string, pxW: number, pxH: number) {
    const maxW = this.pageW - this.margin * 2;
    let avail = this.pageH - this.margin - this.y;
    if (avail < 60) {
      this.newPage();
      avail = this.pageH - this.margin - this.y;
    }
    const ratio = Math.min(maxW / pxW, avail / pxH);
    const w = pxW * ratio;
    const h = pxH * ratio;
    this.doc.addImage(dataUrl, 'PNG', this.margin, this.y, w, h, undefined, 'FAST');
    this.y += h + 6;
  }

  footer(text: string) {
    const n = this.doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      this.doc.setPage(i);
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8);
      this.doc.setTextColor(130);
      this.doc.text(pdfText(text), this.margin, this.pageH - 6);
      this.doc.text(`Seite ${i} / ${n}`, this.pageW - this.margin, this.pageH - 6, { align: 'right' });
      this.doc.setTextColor(0);
    }
  }

  blob(): Blob {
    return this.doc.output('blob');
  }
}
