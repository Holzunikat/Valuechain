// Lightweight, dependency-free extraction of element ids/names from BPMN XML.
// Used for search indexing and metadata cleanup (no full XML parsing needed).

export interface BpmnElementInfo {
  id: string;
  type: string;
  name: string;
}

const TAG_RE = /<([A-Za-z_][\w.-]*:)?([A-Za-z_][\w.-]*)\b([^<>]*?)\/?>/g;
const ATTR_RE = /([A-Za-z_][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;

export function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

const SKIP = new Set(['BPMNShape', 'BPMNEdge', 'BPMNDiagram', 'BPMNPlane', 'BPMNLabel', 'Bounds', 'waypoint', 'definitions']);

export function extractBpmnElements(xml: string): BpmnElementInfo[] {
  const result: BpmnElementInfo[] = [];
  for (const m of xml.matchAll(TAG_RE)) {
    const type = m[2];
    if (SKIP.has(type)) continue;
    let id = '';
    let name = '';
    for (const a of m[3].matchAll(ATTR_RE)) {
      const val = a[3] ?? a[4] ?? '';
      if (a[1] === 'id') id = val;
      else if (a[1] === 'name') name = decodeXmlEntities(val);
    }
    if (id) result.push({ id, type, name });
  }
  return result;
}

export function looksLikeBpmn(xml: string): boolean {
  return /<([A-Za-z_][\w.-]*:)?definitions\b[^>]*http:\/\/www\.omg\.org\/spec\/BPMN\/20100524\/MODEL/.test(xml);
}
