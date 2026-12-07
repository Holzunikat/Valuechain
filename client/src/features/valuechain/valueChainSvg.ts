import type { ActivityWithProcesses, Project } from '../../../../shared/types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function wrap(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxChars && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

function truncate(s: string, max: number) {
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/** Renders the value chain as standalone SVG (for SVG/PNG/PDF export). */
export function valueChainSvg(project: Project, activities: ActivityWithProcesses[]): string {
  const W = 1500;
  const PAD = 24;
  const showMargin = project.settings.showMargin !== false;
  const marginW = showMargin ? 90 : 0;
  const contentW = W - PAD * 2 - marginW;
  const supporting = activities.filter((a) => a.activityType === 'supporting').sort((a, b) => a.displayOrder - b.displayOrder);
  const primary = activities.filter((a) => a.activityType === 'primary').sort((a, b) => a.displayOrder - b.displayOrder);
  const out: string[] = [];
  let y = PAD;
  out.push(`<text x="${PAD}" y="${y + 18}" font-size="20" font-weight="bold" fill="#0f172a">${esc(project.name)} – Wertschöpfungskette</text>`);
  y += 40;
  const top = y;
  out.push(`<text x="${PAD}" y="${y + 10}" font-size="10" font-weight="bold" fill="#94a3b8">${esc((project.settings.supportingLabel || 'Unterstützende Aktivitäten').toUpperCase())}</text>`);
  y += 18;
  for (const a of supporting) {
    const h = Math.max(48, Math.round((a.displayConfig.height ?? 64) * 0.85));
    out.push(`<rect x="${PAD}" y="${y}" width="${contentW}" height="${h}" rx="5" fill="${esc(a.color)}" stroke="#94a3b8" stroke-opacity=".5"/>`);
    const nameLines = wrap(a.name, 30);
    nameLines.forEach((l, i) => out.push(`<text x="${PAD + 12}" y="${y + h / 2 - (nameLines.length - 1) * 8 + i * 16 + 5}" font-size="14" font-weight="bold" fill="#1e293b">${esc(l)}</text>`));
    out.push(`<line x1="${PAD + 250}" y1="${y + 6}" x2="${PAD + 250}" y2="${y + h - 6}" stroke="#000" stroke-opacity=".1"/>`);
    const procText = a.processes.map((p) => p.name).join('  ·  ');
    const maxChars = Math.floor((contentW - 280) / 6.2);
    const lines = wrap(procText, maxChars).slice(0, Math.max(1, Math.floor((h - 12) / 15)));
    lines.forEach((l, i) => out.push(`<text x="${PAD + 264}" y="${y + 20 + i * 15}" font-size="11" fill="#334155">${esc(l)}</text>`));
    y += h + 6;
  }
  y += 10;
  out.push(`<text x="${PAD}" y="${y + 10}" font-size="10" font-weight="bold" fill="#94a3b8">${esc((project.settings.primaryLabel || 'Primäre Aktivitäten').toUpperCase())}</text>`);
  y += 18;
  const totalW = primary.reduce((s, a) => s + (a.displayConfig.width ?? 1), 0) || 1;
  const maxProc = Math.max(0, ...primary.map((a) => a.processes.length));
  const primH = Math.max(220, 70 + Math.min(maxProc, 20) * 15);
  let x = PAD;
  const tip = 16;
  primary.forEach((a, i) => {
    const w = (contentW * (a.displayConfig.width ?? 1)) / totalW;
    const x0 = x, x1 = x + w;
    const pts = i === 0
      ? `${x0},${y} ${x1 - tip},${y} ${x1},${y + primH / 2} ${x1 - tip},${y + primH} ${x0},${y + primH}`
      : `${x0 - 4},${y} ${x1 - tip},${y} ${x1},${y + primH / 2} ${x1 - tip},${y + primH} ${x0 - 4},${y + primH} ${x0 + tip - 4},${y + primH / 2}`;
    out.push(`<polygon points="${pts}" fill="${esc(a.color)}" stroke="#ffffff" stroke-width="2"/>`);
    const tx = x0 + (i === 0 ? 10 : tip + 4);
    const chars = Math.max(8, Math.floor((w - tip * 2 - 10) / 7.5));
    const nameLines = wrap(a.name, chars);
    nameLines.forEach((l, j) => out.push(`<text x="${tx}" y="${y + 22 + j * 16}" font-size="13" font-weight="bold" fill="#1e293b">${esc(l)}</text>`));
    const startY = y + 30 + nameLines.length * 16;
    const maxLines = Math.floor((primH - (startY - y) - 10) / 15);
    const pchars = Math.max(8, Math.floor((w - tip * 2 - 10) / 5.8));
    a.processes.slice(0, maxLines).forEach((p, j) => {
      const label = j === maxLines - 1 && a.processes.length > maxLines ? `+ ${a.processes.length - j} weitere` : truncate(p.name, pchars);
      out.push(`<text x="${tx}" y="${startY + j * 15}" font-size="11" fill="#334155">${esc(label)}</text>`);
    });
    x += w;
  });
  y += primH;
  if (showMargin) {
    const mx = PAD + contentW + 8;
    out.push(`<polygon points="${mx},${top + 18} ${mx + marginW * 0.5},${top + 18} ${mx + marginW - 8},${(top + 18 + y) / 2} ${mx + marginW * 0.5},${y} ${mx},${y}" fill="#cbd5e1"/>`);
    const cx = mx + marginW * 0.3;
    const cy = (top + 18 + y) / 2;
    out.push(`<text x="${cx}" y="${cy}" font-size="13" font-weight="bold" fill="#475569" text-anchor="middle" transform="rotate(-90 ${cx} ${cy})">${esc((project.settings.marginLabel || 'Gewinnspanne').toUpperCase())}</text>`);
  }
  const H = y + PAD;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif"><rect width="100%" height="100%" fill="#ffffff"/>${out.join('')}</svg>`;
}
