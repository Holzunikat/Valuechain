import type { ActivityWithProcesses, DiagramSummary, Process, ValueChainActivity } from '../../../../shared/types';
import { PROCESS_STATUS_LABELS } from '../../../../shared/types';
import { ELEMENT_METADATA_FIELDS, QC_FIELDS } from '../../../../shared/metadataFields';
import type { EditorApi } from '../../bpmn/editorApi';
import { typeLabel } from '../../bpmn/typeLabels';
import { combineSvgs, PdfBuilder, svgToPng } from '../../lib/exporters';
import { downloadBlob, downloadText, safeFilename } from '../../lib/download';

export async function exportDiagram(api: EditorApi, d: DiagramSummary, fmt: 'bpmn' | 'svg' | 'png' | 'pdf') {
  const base = safeFilename(d.name);
  if (fmt === 'bpmn') return downloadText(await api.saveXml(), `${base}.bpmn`, 'application/xml');
  const svg = await api.saveSvg();
  if (fmt === 'svg') return downloadText(svg, `${base}.svg`, 'image/svg+xml');
  const png = await svgToPng(svg, 2);
  if (fmt === 'png') return downloadBlob(png.blob, `${base}.png`);
  const pdf = new PdfBuilder();
  pdf.title(d.name, d.description || undefined);
  pdf.image(png.dataUrl, png.width, png.height);
  pdf.footer(`Valuechain · ${d.name} · Revision ${d.revision}`);
  downloadBlob(pdf.blob(), `${base}.pdf`);
}

export async function exportCombined(items: Array<{ api: EditorApi; diagram: DiagramSummary }>, direction: 'horizontal' | 'vertical', fmt: 'svg' | 'png', name: string) {
  const svgs = await Promise.all(items.map(async (i) => ({ title: i.diagram.name, svg: await i.api.saveSvg() })));
  const svg = combineSvgs(svgs, direction);
  const base = safeFilename(name);
  if (fmt === 'svg') downloadText(svg, `${base}.svg`, 'image/svg+xml');
  else downloadBlob((await svgToPng(svg, 1.5)).blob, `${base}.png`);
}

export interface ProcessPdfOptions {
  includeInfo: boolean;
  includeDetails: boolean;
}

/** Process documentation as PDF: information, displayed diagrams and activity details. */
export async function exportProcessPdf(
  process: Process,
  activity: ValueChainActivity,
  items: Array<{ api: EditorApi; diagram: DiagramSummary }>,
  opts: ProcessPdfOptions,
  related: ActivityWithProcesses[] = [],
) {
  const pdf = new PdfBuilder();
  pdf.title(process.name, `Wertschöpfungskette / ${activity.name} / ${process.name} · Stand ${new Date().toLocaleDateString('de-DE')}`);
  if (opts.includeInfo) {
    const m = process.metadata;
    const names = new Map(related.flatMap((a) => a.processes.map((p) => [p.id, p.name] as const)));
    pdf.heading('Prozessinformationen');
    pdf.fields([
      ['Beschreibung', process.description],
      ['Ziel', m.objective],
      ['Prozessverantwortlich', process.owner],
      ['Abteilung', m.department],
      ['Auslöser', m.trigger],
      ['Input', m.input],
      ['Output', m.output],
      ['Verwandte Prozesse', (m.relatedProcessIds ?? []).map((id) => names.get(id) ?? id).join(', ')],
      ['Version', m.version],
      ['Status', PROCESS_STATUS_LABELS[process.status]],
      ['Zuletzt geändert', new Date(process.updatedAt).toLocaleString('de-DE')],
    ]);
  }
  for (const { api, diagram } of items) {
    pdf.newPage();
    pdf.heading(`Diagramm: ${diagram.name}`);
    const png = await svgToPng(await api.saveSvg(), 2);
    pdf.image(png.dataUrl, png.width, png.height);
    if (opts.includeDetails) {
      const elements = api.listElements().filter((e) => e.name || Object.keys(api.getMetadata(e.id)).length);
      const withDetails = elements.filter((e) => Object.values(api.getMetadata(e.id)).some((v) => (Array.isArray(v) ? v.length : v && (typeof v !== 'object' || Object.values(v).some(Boolean)))));
      if (withDetails.length) {
        pdf.newPage();
        pdf.heading(`Aktivitätsdetails – ${diagram.name}`);
        for (const el of withDetails) {
          const md = api.getMetadata(el.id);
          pdf.ensure(20);
          pdf.doc.setFont('helvetica', 'bold');
          pdf.doc.setFontSize(11);
          pdf.doc.text(`${el.name || el.id} (${typeLabel(el.type)})`, pdf.margin, pdf.y + 4);
          pdf.y += 7;
          const rows: Array<[string, string | undefined]> = [];
          if (el.laneNames.length) rows.push(['Swimlane', el.laneNames.join(', ')]);
          for (const f of ELEMENT_METADATA_FIELDS) rows.push([f.label, md[f.key] as string | undefined]);
          if (Array.isArray(md.checklist) && md.checklist.length) rows.push(['Checkliste', md.checklist.map((c, i) => `${i + 1}. ${c.text}`).join('\n')]);
          if (md.qc) for (const f of QC_FIELDS) rows.push([f.label, md.qc[f.key as keyof typeof md.qc]]);
          pdf.fields(rows);
        }
      }
    }
  }
  pdf.footer(`Valuechain · ${process.name}`);
  downloadBlob(pdf.blob(), `${safeFilename(process.name)}-Dokumentation.pdf`);
}
