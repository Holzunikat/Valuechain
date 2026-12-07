/**
 * Generates the example BPMN 2.0 diagrams in templates/diagrams/ and templates/examples.json
 * from a compact layout description. Run: npm run generate:examples
 */
import fs from 'node:fs';
import path from 'node:path';
import { escapeXml } from '../shared/blankDiagram.js';

type Kind =
  | 'start' | 'end' | 'terminate' | 'msgStart' | 'msgEnd' | 'msgCatch' | 'msgThrow' | 'timerStart' | 'timerCatch'
  | 'task' | 'user' | 'manual' | 'service' | 'send' | 'receive' | 'call' | 'sub'
  | 'xor' | 'and' | 'or' | 'evgw';

interface N { id: string; kind: Kind; name: string; lane: number; col: number }
interface Pool { id: string; name: string; blackbox?: boolean; lanes?: string[]; nodes?: N[]; flows?: Array<[string, string, string?]> }
interface Example {
  key: string;
  name: string;
  description: string;
  pools: Pool[];
  messages: Array<[string, string, string?]>;
  links: Array<[string, string]>;
  metadata?: Record<string, Record<string, unknown>>;
}

const POOL_X = 160, LABEL = 30, LANE_H = 130, COL_W = 160, FIRST = 90, GAP = 50, BLACKBOX_H = 70;

const TAG: Record<Kind, string> = {
  start: 'startEvent', end: 'endEvent', terminate: 'endEvent', msgStart: 'startEvent', msgEnd: 'endEvent',
  msgCatch: 'intermediateCatchEvent', msgThrow: 'intermediateThrowEvent', timerStart: 'startEvent', timerCatch: 'intermediateCatchEvent',
  task: 'task', user: 'userTask', manual: 'manualTask', service: 'serviceTask', send: 'sendTask', receive: 'receiveTask',
  call: 'callActivity', sub: 'subProcess', xor: 'exclusiveGateway', and: 'parallelGateway', or: 'inclusiveGateway', evgw: 'eventBasedGateway',
};
const size = (k: Kind) =>
  ['xor', 'and', 'or', 'evgw'].includes(k) ? { w: 50, h: 50 } : TAG[k].endsWith('Event') ? { w: 36, h: 36 } : { w: 100, h: 80 };
const prefix = (k: Kind) => (TAG[k].endsWith('Event') ? 'Event' : TAG[k].endsWith('Gateway') ? 'Gateway' : 'Activity');

interface Box { x: number; y: number; w: number; h: number; cx: number; cy: number; pool: string; lane: number; gw: boolean }

function generate(ex: Example): string {
  const maxCol = Math.max(...ex.pools.flatMap((p) => (p.nodes ?? []).map((n) => n.col)));
  const poolW = LABEL + LABEL + FIRST + (maxCol + 1) * COL_W;
  const nodeId = (n: N) => `${prefix(n.kind)}_${n.id}`;
  const boxes = new Map<string, Box>();
  const poolBounds = new Map<string, { x: number; y: number; w: number; h: number }>();
  let y = 60;
  for (const p of ex.pools) {
    const h = p.blackbox ? BLACKBOX_H : (p.lanes?.length ?? 1) * LANE_H;
    poolBounds.set(p.id, { x: POOL_X, y, w: poolW, h });
    for (const n of p.nodes ?? []) {
      const s = size(n.kind);
      const cx = POOL_X + LABEL + LABEL + FIRST + n.col * COL_W - 20;
      const cy = y + n.lane * LANE_H + LANE_H / 2;
      boxes.set(n.id, { x: cx - s.w / 2, y: cy - s.h / 2, w: s.w, h: s.h, cx, cy, pool: p.id, lane: n.lane, gw: s.w === 50 });
    }
    y += h + GAP;
  }

  const sem: string[] = [];
  const di: string[] = [];
  const participants: string[] = [];
  const msgXml: string[] = [];

  for (const p of ex.pools) {
    const pb = poolBounds.get(p.id)!;
    const partId = `Participant_${p.id}`;
    if (p.blackbox) {
      participants.push(`    <bpmn:participant id="${partId}" name="${escapeXml(p.name)}" />`);
      di.push(shape(partId, pb, ' isHorizontal="true"'));
      continue;
    }
    const procId = `Process_${p.id}`;
    participants.push(`    <bpmn:participant id="${partId}" name="${escapeXml(p.name)}" processRef="${procId}" />`);
    di.push(shape(partId, pb, ' isHorizontal="true"'));
    const lanes = p.lanes ?? ['Rolle'];
    const body: string[] = [];
    body.push(`    <bpmn:laneSet id="LaneSet_${p.id}">`);
    lanes.forEach((ln, i) => {
      const laneId = `Lane_${p.id}_${i + 1}`;
      body.push(`      <bpmn:lane id="${laneId}" name="${escapeXml(ln)}">`);
      for (const n of (p.nodes ?? []).filter((n) => n.lane === i)) body.push(`        <bpmn:flowNodeRef>${nodeId(n)}</bpmn:flowNodeRef>`);
      body.push('      </bpmn:lane>');
      di.push(shape(laneId, { x: pb.x + LABEL, y: pb.y + i * LANE_H, w: pb.w - LABEL, h: LANE_H }, ' isHorizontal="true"'));
    });
    body.push('    </bpmn:laneSet>');
    const flows = (p.flows ?? []).map(([a, b, label], i) => ({ id: `Flow_${p.id}_${i + 1}`, a, b, label }));
    const msgs = ex.messages.map(([a, b, label], i) => ({ id: `MessageFlow_${i + 1}`, a, b, label }));
    for (const n of p.nodes ?? []) {
      const nid = nodeId(n);
      const inc = flows.filter((f) => f.b === n.id).map((f) => `      <bpmn:incoming>${f.id}</bpmn:incoming>`);
      const out = flows.filter((f) => f.a === n.id).map((f) => `      <bpmn:outgoing>${f.id}</bpmn:outgoing>`);
      let inner = [...inc, ...out];
      if (['msgStart', 'msgEnd', 'msgCatch', 'msgThrow'].includes(n.kind)) inner.push(`      <bpmn:messageEventDefinition id="MED_${n.id}" />`);
      if (['timerStart', 'timerCatch'].includes(n.kind)) inner.push(`      <bpmn:timerEventDefinition id="TED_${n.id}" />`);
      if (n.kind === 'terminate') inner.push(`      <bpmn:terminateEventDefinition id="TerminateED_${n.id}" />`);
      void msgs;
      inner = inner.length ? inner : [];
      body.push(
        inner.length
          ? `    <bpmn:${TAG[n.kind]} id="${nid}" name="${escapeXml(n.name)}">\n${inner.join('\n')}\n    </bpmn:${TAG[n.kind]}>`
          : `    <bpmn:${TAG[n.kind]} id="${nid}" name="${escapeXml(n.name)}" />`,
      );
      di.push(shape(nid, boxes.get(n.id)!, n.kind === 'xor' ? ' isMarkerVisible="true"' : ''));
    }
    const nodeById = new Map((p.nodes ?? []).map((n) => [n.id, n]));
    for (const f of flows) {
      const a = nodeById.get(f.a), b = nodeById.get(f.b);
      if (!a || !b) throw new Error(`${ex.key}: unknown flow ${f.a} -> ${f.b}`);
      body.push(
        `    <bpmn:sequenceFlow id="${f.id}"${f.label ? ` name="${escapeXml(f.label)}"` : ''} sourceRef="${nodeId(a)}" targetRef="${nodeId(b)}" />`,
      );
      di.push(edge(f.id, seqWaypoints(boxes.get(f.a)!, boxes.get(f.b)!)));
    }
    sem.push(`  <bpmn:process id="${procId}" isExecutable="false">\n${body.join('\n')}\n  </bpmn:process>`);
  }

  // message flows
  const allNodes = new Map<string, { node: N; pool: Pool }>();
  for (const p of ex.pools) for (const n of p.nodes ?? []) allNodes.set(n.id, { node: n, pool: p });
  ex.messages.forEach(([a, b, label], i) => {
    const id = `MessageFlow_${i + 1}`;
    const ref = (k: string) => (allNodes.has(k) ? nodeId(allNodes.get(k)!.node) : `Participant_${k}`);
    msgXml.push(`    <bpmn:messageFlow id="${id}"${label ? ` name="${escapeXml(label)}"` : ''} sourceRef="${ref(a)}" targetRef="${ref(b)}" />`);
    di.push(edge(id, msgWaypoints(a, b)));
  });

  function anchorX(k: string, other: string): number {
    if (boxes.has(k)) return boxes.get(k)!.cx;
    return boxes.get(other)!.cx;
  }
  function vBounds(k: string) {
    if (boxes.has(k)) { const b = boxes.get(k)!; return { top: b.y, bottom: b.y + b.h, pool: b.pool }; }
    const pb = poolBounds.get(k)!; return { top: pb.y, bottom: pb.y + pb.h, pool: k };
  }
  function msgWaypoints(a: string, b: string): Array<[number, number]> {
    const va = vBounds(a), vb = vBounds(b);
    const down = va.top < vb.top;
    const ax = anchorX(a, b), bx = anchorX(b, a);
    const y1 = down ? va.bottom : va.top;
    const y2 = down ? vb.top : vb.bottom;
    if (Math.abs(ax - bx) < 1) return [[ax, y1], [bx, y2]];
    const pa = poolBounds.get(va.pool)!;
    const mid = down ? pa.y + pa.h + GAP / 2 : pa.y - GAP / 2;
    return [[ax, y1], [ax, mid], [bx, mid], [bx, y2]];
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_${ex.key}" targetNamespace="http://bpmn.io/schema/bpmn" exporter="Valuechain" exporterVersion="1.0">
  <bpmn:collaboration id="Collaboration_${ex.key}">
${participants.join('\n')}
${msgXml.join('\n')}
  </bpmn:collaboration>
${sem.join('\n')}
  <bpmndi:BPMNDiagram id="BPMNDiagram_${ex.key}">
    <bpmndi:BPMNPlane id="BPMNPlane_${ex.key}" bpmnElement="Collaboration_${ex.key}">
${di.join('\n')}
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>
`;
  return xml.replace(/\n\n+/g, '\n');
}

function shape(id: string, b: { x: number; y: number; w: number; h: number }, extra = ''): string {
  return `      <bpmndi:BPMNShape id="${id}_di" bpmnElement="${id}"${extra}>\n        <dc:Bounds x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" />\n      </bpmndi:BPMNShape>`;
}
function edge(id: string, pts: Array<[number, number]>): string {
  return `      <bpmndi:BPMNEdge id="${id}_di" bpmnElement="${id}">\n${pts
    .map(([x, y]) => `        <di:waypoint x="${Math.round(x)}" y="${Math.round(y)}" />`)
    .join('\n')}\n      </bpmndi:BPMNEdge>`;
}

function seqWaypoints(s: Box, t: Box): Array<[number, number]> {
  const right = (b: Box) => b.x + b.w, left = (b: Box) => b.x, top = (b: Box) => b.y, bottom = (b: Box) => b.y + b.h;
  if (Math.abs(s.cx - t.cx) < 1) return s.cy < t.cy ? [[s.cx, bottom(s)], [t.cx, top(t)]] : [[s.cx, top(s)], [t.cx, bottom(t)]];
  if (t.cx > s.cx) {
    if (Math.abs(s.cy - t.cy) < 1) return [[right(s), s.cy], [left(t), t.cy]];
    if (s.gw) return [[s.cx, t.cy > s.cy ? bottom(s) : top(s)], [s.cx, t.cy], [left(t), t.cy]];
    const mx = (right(s) + left(t)) / 2;
    return [[right(s), s.cy], [mx, s.cy], [mx, t.cy], [left(t), t.cy]];
  }
  // backwards (loop)
  if (s.lane === t.lane) {
    const ly = Math.max(bottom(s), bottom(t)) + 16;
    return [[s.cx, bottom(s)], [s.cx, ly], [t.cx, ly], [t.cx, bottom(t)]];
  }
  return [[left(s), s.cy], [t.cx, s.cy], [t.cx, t.cy > s.cy ? top(t) : bottom(t)]];
}

const n = (id: string, kind: Kind, name: string, lane: number, col: number): N => ({ id, kind, name, lane, col });

const EXAMPLES: Example[] = [
  {
    key: 'kundenanfrage',
    name: 'Kundenanfrage bis Auftragsbestätigung',
    description: 'Vom ersten Kundenkontakt über Beratung, Aufmaß und Angebot bis zur Auftragsbestätigung.',
    pools: [
      { id: 'Kunde', name: 'Kunde', blackbox: true },
      {
        id: 'Tischlerei', name: 'Tischlerei', lanes: ['Vertrieb', 'Planung', 'Geschäftsführung'],
        nodes: [
          n('s', 'msgStart', 'Kundenanfrage eingegangen', 0, 0),
          n('erfassen', 'user', 'Anfrage erfassen', 0, 1),
          n('beratung', 'manual', 'Kundenberatung und Bedarfsermittlung', 0, 2),
          n('g_aufmass', 'xor', 'Aufmaß vor Ort nötig?', 0, 3),
          n('aufmass', 'manual', 'Aufmaß und Naturmaß', 1, 4),
          n('g_merge', 'xor', '', 0, 5),
          n('entwurf', 'user', 'Entwurf erstellen', 1, 6),
          n('kalkulation', 'user', 'Kalkulation erstellen', 0, 7),
          n('g_wert', 'xor', 'Auftragswert > 20.000 €?', 0, 8),
          n('freigabe', 'user', 'Angebot freigeben', 2, 9),
          n('g_merge2', 'xor', '', 0, 10),
          n('versand', 'send', 'Angebot versenden', 0, 11),
          n('rueckmeldung', 'receive', 'Rückmeldung des Kunden empfangen', 0, 12),
          n('g_auftrag', 'xor', 'Auftrag erteilt?', 0, 13),
          n('bestaetigung', 'send', 'Auftragsbestätigung versenden', 0, 14),
          n('e_ok', 'end', 'Auftrag bestätigt', 0, 15),
          n('e_nok', 'end', 'Anfrage ohne Auftrag abgeschlossen', 1, 14),
        ],
        flows: [
          ['s', 'erfassen'], ['erfassen', 'beratung'], ['beratung', 'g_aufmass'],
          ['g_aufmass', 'aufmass', 'Ja'], ['g_aufmass', 'g_merge', 'Nein'], ['aufmass', 'g_merge'],
          ['g_merge', 'entwurf'], ['entwurf', 'kalkulation'], ['kalkulation', 'g_wert'],
          ['g_wert', 'freigabe', 'Ja'], ['g_wert', 'g_merge2', 'Nein'], ['freigabe', 'g_merge2'],
          ['g_merge2', 'versand'], ['versand', 'rueckmeldung'], ['rueckmeldung', 'g_auftrag'],
          ['g_auftrag', 'bestaetigung', 'Ja'], ['g_auftrag', 'e_nok', 'Nein'], ['bestaetigung', 'e_ok'],
        ],
      },
    ],
    messages: [['Kunde', 's', 'Anfrage'], ['versand', 'Kunde', 'Angebot'], ['Kunde', 'rueckmeldung', 'Zusage / Absage'], ['bestaetigung', 'Kunde', 'Auftragsbestätigung']],
    links: [['Marketing und Vertrieb', 'Kundenanfrage'], ['Marketing und Vertrieb', 'Angebotserstellung'], ['Marketing und Vertrieb', 'Auftragsbestätigung']],
    metadata: {
      Activity_kalkulation: { responsible: 'Vertrieb', software: 'Kalkulationssoftware, Branchensoftware', processingTime: '2–4 h', description: 'Material, Fertigungszeiten, Montage und Zuschläge kalkulieren.' },
      Activity_aufmass: { responsible: 'Planung', tools: 'Laser-Entfernungsmesser, Zollstock, Wasserwaage', processingTime: '1–2 h', waitingTime: '3–5 Tage bis Termin' },
    },
  },
  {
    key: 'materialbeschaffung',
    name: 'Materialbeschaffung',
    description: 'Bedarfsprüfung, Angebotseinholung, Bestellung und Rechnungsprüfung für Holz, Platten und Beschläge.',
    pools: [
      {
        id: 'Tischlerei', name: 'Tischlerei', lanes: ['Arbeitsvorbereitung', 'Einkauf', 'Buchhaltung'],
        nodes: [
          n('s', 'start', 'Materialbedarf festgestellt', 0, 0),
          n('stueckliste', 'user', 'Stückliste prüfen', 0, 1),
          n('bestand', 'user', 'Lagerbestand prüfen', 0, 2),
          n('g_vorrat', 'xor', 'Material vorrätig?', 0, 3),
          n('reservieren', 'manual', 'Material reservieren', 0, 4),
          n('e_bereit', 'end', 'Material bereitgestellt', 0, 5),
          n('angebote', 'send', 'Angebote einholen', 1, 4),
          n('angebote_empf', 'receive', 'Angebote empfangen', 1, 5),
          n('auswahl', 'user', 'Lieferant auswählen', 1, 6),
          n('bestellung', 'send', 'Bestellung versenden', 1, 7),
          n('lieferbest', 'receive', 'Lieferbestätigung empfangen', 1, 8),
          n('termin', 'user', 'Liefertermin überwachen', 1, 9),
          n('rechnung', 'user', 'Eingangsrechnung prüfen', 2, 10),
          n('e_fertig', 'end', 'Beschaffung abgeschlossen', 2, 11),
        ],
        flows: [
          ['s', 'stueckliste'], ['stueckliste', 'bestand'], ['bestand', 'g_vorrat'],
          ['g_vorrat', 'reservieren', 'Ja'], ['reservieren', 'e_bereit'], ['g_vorrat', 'angebote', 'Nein'],
          ['angebote', 'angebote_empf'], ['angebote_empf', 'auswahl'], ['auswahl', 'bestellung'], ['bestellung', 'lieferbest'],
          ['lieferbest', 'termin'], ['termin', 'rechnung'], ['rechnung', 'e_fertig'],
        ],
      },
      { id: 'Lieferant', name: 'Lieferant', blackbox: true },
    ],
    messages: [['angebote', 'Lieferant', 'Anfrage'], ['Lieferant', 'angebote_empf', 'Angebot'], ['bestellung', 'Lieferant', 'Bestellung'], ['Lieferant', 'lieferbest', 'Lieferbestätigung'], ['Lieferant', 'rechnung', 'Rechnung']],
    links: [['Beschaffung', 'Materialeinkauf'], ['Beschaffung', 'Bestellmanagement']],
    metadata: { Activity_auswahl: { responsible: 'Einkauf', description: 'Auswahl nach Preis, Lieferzeit, Qualität und Lieferantenbewertung.', software: 'ERP / Branchensoftware' } },
  },
  {
    key: 'wareneingang',
    name: 'Wareneingangskontrolle',
    description: 'Prüfung gelieferter Materialien auf Menge, Maße, Holzfeuchte und Transportschäden.',
    pools: [
      { id: 'Lieferant', name: 'Lieferant', blackbox: true },
      {
        id: 'Tischlerei', name: 'Tischlerei', lanes: ['Lager', 'Qualitätskontrolle', 'Einkauf'],
        nodes: [
          n('s', 'msgStart', 'Lieferung eingetroffen', 0, 0),
          n('abgleich', 'manual', 'Lieferschein mit Bestellung abgleichen', 0, 1),
          n('sicht', 'manual', 'Sichtprüfung auf Transportschäden', 0, 2),
          n('pruefen', 'manual', 'Maße, Menge und Holzfeuchte prüfen', 1, 3),
          n('g_ok', 'xor', 'Ware in Ordnung?', 1, 4),
          n('buchen', 'user', 'Wareneingang buchen', 0, 5),
          n('einlagern', 'manual', 'Material einlagern', 0, 6),
          n('e_ok', 'end', 'Material eingelagert', 0, 7),
          n('mangel', 'user', 'Mangel dokumentieren', 1, 5),
          n('reklamation', 'send', 'Reklamation an Lieferant senden', 2, 8),
          n('e_rekl', 'end', 'Reklamation ausgelöst', 2, 9),
        ],
        flows: [
          ['s', 'abgleich'], ['abgleich', 'sicht'], ['sicht', 'pruefen'], ['pruefen', 'g_ok'],
          ['g_ok', 'buchen', 'Ja'], ['buchen', 'einlagern'], ['einlagern', 'e_ok'],
          ['g_ok', 'mangel', 'Nein'], ['mangel', 'reklamation'], ['reklamation', 'e_rekl'],
        ],
      },
    ],
    messages: [['Lieferant', 's', 'Lieferung'], ['reklamation', 'Lieferant', 'Reklamation']],
    links: [['Eingangslogistik', 'Wareneingangskontrolle'], ['Eingangslogistik', 'Wareneingang']],
    metadata: {
      Activity_pruefen: {
        responsible: 'Qualitätskontrolle',
        tools: 'Holzfeuchtemessgerät, Messschieber, Maßband',
        qc: { criteria: 'Abmessungen, Stückzahl, Holzfeuchte, Oberflächenqualität', targetValues: 'Holzfeuchte 8–10 %', tolerances: 'Plattenstärke ± 0,3 mm', instruments: 'Holzfeuchtemessgerät, Messschieber', releaseCriteria: 'Alle Kriterien innerhalb der Toleranz' },
        checklist: [{ id: 'c1', text: 'Stückzahl laut Lieferschein' }, { id: 'c2', text: 'Maße stichprobenartig geprüft' }, { id: 'c3', text: 'Holzfeuchte gemessen' }, { id: 'c4', text: 'Keine Transportschäden' }],
      },
    },
  },
  {
    key: 'arbeitsvorbereitung',
    name: 'Arbeitsvorbereitung',
    description: 'Technische Planung, Stücklisten, CNC-Programme und Materialdisposition bis zur Produktionsfreigabe.',
    pools: [
      {
        id: 'Tischlerei', name: 'Tischlerei', lanes: ['Planung', 'Arbeitsvorbereitung', 'Einkauf'],
        nodes: [
          n('s', 'start', 'Auftrag übergeben', 0, 0),
          n('cad', 'user', 'Technische Planung und CAD-Konstruktion', 0, 1),
          n('stueckliste', 'service', 'Stückliste und CNC-Programme generieren', 1, 2),
          n('split', 'and', '', 1, 3),
          n('planung', 'user', 'Produktionsplanung erstellen', 1, 4),
          n('beschaffung', 'call', 'Materialbeschaffung', 2, 4),
          n('join', 'and', '', 1, 5),
          n('unterlagen', 'manual', 'Arbeitsunterlagen bereitstellen', 1, 6),
          n('e', 'end', 'Produktion freigegeben', 1, 7),
        ],
        flows: [
          ['s', 'cad'], ['cad', 'stueckliste'], ['stueckliste', 'split'], ['split', 'planung'], ['split', 'beschaffung'],
          ['planung', 'join'], ['beschaffung', 'join'], ['join', 'unterlagen'], ['unterlagen', 'e'],
        ],
      },
    ],
    messages: [],
    links: [['Produktion', 'Arbeitsvorbereitung']],
    metadata: {
      Activity_cad: { responsible: 'Planung', software: 'CAD/CAM-System', processingTime: '4–16 h' },
      Activity_beschaffung: { linkedDiagramKey: 'materialbeschaffung', description: 'Ruft den Prozess „Materialbeschaffung" auf.' },
    },
  },
  {
    key: 'moebelproduktion',
    name: 'Möbelproduktion',
    description: 'Fertigung vom Zuschnitt über CNC-Bearbeitung, Verleimung und Oberfläche bis zum Zusammenbau.',
    pools: [
      {
        id: 'Werkstatt', name: 'Werkstatt', lanes: ['Arbeitsvorbereitung', 'Maschinenraum', 'Bankraum', 'Oberfläche', 'Qualitätskontrolle'],
        nodes: [
          n('s', 'start', 'Produktionsauftrag freigegeben', 0, 0),
          n('material', 'manual', 'Material bereitstellen', 0, 1),
          n('zuschnitt', 'manual', 'Zuschnitt', 1, 2),
          n('cnc', 'service', 'CNC-Bearbeitung (Bohren und Fräsen)', 1, 3),
          n('kante', 'manual', 'Kantenbearbeitung', 1, 4),
          n('verleimung', 'manual', 'Verleimung', 2, 5),
          n('schleifen', 'manual', 'Schleifen', 2, 6),
          n('oberflaeche', 'manual', 'Oberflächenbehandlung', 3, 7),
          n('trocknung', 'timerCatch', 'Trocknungszeit abgelaufen', 3, 8),
          n('montage', 'manual', 'Zusammenbau und Beschlagmontage', 2, 9),
          n('qk', 'call', 'Qualitätskontrolle', 4, 10),
          n('e', 'end', 'Möbel fertiggestellt', 4, 11),
        ],
        flows: [
          ['s', 'material'], ['material', 'zuschnitt'], ['zuschnitt', 'cnc'], ['cnc', 'kante'], ['kante', 'verleimung'],
          ['verleimung', 'schleifen'], ['schleifen', 'oberflaeche'], ['oberflaeche', 'trocknung'], ['trocknung', 'montage'],
          ['montage', 'qk'], ['qk', 'e'],
        ],
      },
    ],
    messages: [],
    links: [['Produktion', 'Zusammenbau'], ['Produktion', 'Qualitätskontrolle']],
    metadata: {
      Activity_zuschnitt: { machines: 'Formatkreissäge, Plattenaufteilsäge', responsible: 'Maschinenraum', workInstructions: 'Zuschnittliste beachten, Faserrichtung prüfen, Reststücke kennzeichnen.' },
      Activity_cnc: { machines: 'CNC-Bearbeitungszentrum', software: 'CAM-Software', tools: 'Bohrer, Fräser, Spannmittel' },
      Activity_kante: { machines: 'Kantenanleimmaschine' },
      Activity_oberflaeche: { materials: 'Lack, Öl, Beize', machines: 'Spritzkabine', risks: 'Lösemitteldämpfe – Atemschutz tragen.' },
      Activity_qk: { linkedDiagramKey: 'qualitaetskontrolle' },
    },
  },
  {
    key: 'qualitaetskontrolle',
    name: 'Qualitätskontrolle',
    description: 'Prüfung mit Korrekturmaßnahme und erneuter Prüfung (Prüfschleife) bis zur Freigabe.',
    pools: [
      {
        id: 'Tischlerei', name: 'Tischlerei', lanes: ['Produktion', 'Qualitätskontrolle'],
        nodes: [
          n('s', 'start', 'Bauteil fertiggestellt', 0, 0),
          n('pruefung', 'user', 'Qualitätskontrolle durchführen', 1, 1),
          n('g_ok', 'xor', 'Qualität in Ordnung?', 1, 2),
          n('korrektur', 'manual', 'Korrekturmaßnahme durchführen', 0, 2),
          n('freigabe', 'user', 'Freigabe dokumentieren', 1, 3),
          n('e', 'end', 'Qualität freigegeben', 1, 4),
        ],
        flows: [
          ['s', 'pruefung'], ['pruefung', 'g_ok'], ['g_ok', 'freigabe', 'Ja'], ['g_ok', 'korrektur', 'Nein'],
          ['korrektur', 'pruefung', 'Erneute Prüfung'], ['freigabe', 'e'],
        ],
      },
    ],
    messages: [],
    links: [['Produktion', 'Qualitätskontrolle'], ['Ausgangslogistik – Lieferung und Montage', 'Endkontrolle']],
    metadata: {
      Activity_pruefung: {
        responsible: 'Qualitätskontrolle',
        description: 'Prüfung des Bauteils bzw. Möbels gegen Zeichnung und Kundenauftrag.',
        qc: {
          criteria: 'Maßhaltigkeit, Oberflächenqualität, Funktion der Beschläge, Fugenbild',
          targetValues: 'Maße laut Zeichnung',
          tolerances: '± 0,5 mm bei Korpusmaßen, Fugen ≤ 2 mm gleichmäßig',
          instruments: 'Maßband, Messschieber, Winkel, Streiflicht',
          instructions: 'Prüfung bei Tageslicht oder Streiflicht. Alle Türen und Auszüge betätigen.',
          releaseCriteria: 'Alle Prüfpunkte erfüllt und dokumentiert',
          correctiveActions: 'Nacharbeit, Austausch des Bauteils, Neueinstellung der Beschläge',
        },
        checklist: [{ id: 'q1', text: 'Maße geprüft' }, { id: 'q2', text: 'Oberfläche fehlerfrei' }, { id: 'q3', text: 'Beschläge eingestellt' }, { id: 'q4', text: 'Fugenbild gleichmäßig' }],
      },
      Activity_korrektur: { responsible: 'Produktion', description: 'Festgestellte Mängel beheben und Bauteil zur erneuten Prüfung übergeben.' },
    },
  },
  {
    key: 'lieferung',
    name: 'Lieferung und Montage',
    description: 'Terminabstimmung, Transport, Montage beim Kunden, Endkontrolle und Übergabe.',
    pools: [
      {
        id: 'Tischlerei', name: 'Tischlerei', lanes: ['Arbeitsvorbereitung', 'Montage'],
        nodes: [
          n('s', 'start', 'Möbel versandbereit', 0, 0),
          n('termin', 'user', 'Liefertermin planen', 0, 1),
          n('abstimmen', 'send', 'Liefertermin mit Kunde abstimmen', 0, 2),
          n('bestaetigung', 'receive', 'Terminbestätigung empfangen', 0, 3),
          n('tour', 'user', 'Tour planen', 0, 4),
          n('verladen', 'manual', 'Verpacken und verladen', 1, 5),
          n('transport', 'manual', 'Transport zur Baustelle', 1, 6),
          n('montage', 'manual', 'Montage beim Kunden', 1, 7),
          n('endkontrolle', 'manual', 'Endkontrolle', 1, 8),
          n('abnahme', 'user', 'Kundenabnahme durchführen', 1, 9),
          n('g_maengel', 'xor', 'Mängel festgestellt?', 1, 10),
          n('nachbesserung', 'manual', 'Nachbesserung durchführen', 0, 10),
          n('uebergabe', 'user', 'Übergabe und Dokumentation', 1, 11),
          n('e', 'end', 'Auftrag übergeben', 1, 12),
        ],
        flows: [
          ['s', 'termin'], ['termin', 'abstimmen'], ['abstimmen', 'bestaetigung'], ['bestaetigung', 'tour'], ['tour', 'verladen'],
          ['verladen', 'transport'], ['transport', 'montage'], ['montage', 'endkontrolle'], ['endkontrolle', 'abnahme'],
          ['abnahme', 'g_maengel'], ['g_maengel', 'nachbesserung', 'Ja'], ['nachbesserung', 'endkontrolle'], ['g_maengel', 'uebergabe', 'Nein'],
          ['uebergabe', 'e'],
        ],
      },
      { id: 'Kunde', name: 'Kunde', blackbox: true },
    ],
    messages: [['abstimmen', 'Kunde', 'Terminvorschlag'], ['Kunde', 'bestaetigung', 'Terminbestätigung'], ['abnahme', 'Kunde', 'Abnahmeprotokoll']],
    links: [['Ausgangslogistik – Lieferung und Montage', 'Montage beim Kunden'], ['Ausgangslogistik – Lieferung und Montage', 'Lieferterminplanung']],
    metadata: { Activity_montage: { responsible: 'Montageteam', tools: 'Akkuschrauber, Wasserwaage, Montagematerial', processingTime: '4–8 h' } },
  },
  {
    key: 'rechnungsstellung',
    name: 'Rechnungsstellung',
    description: 'Rechnung erstellen und versenden, Zahlungseingang überwachen, bei Verzug Zahlungserinnerung.',
    pools: [
      { id: 'Kunde', name: 'Kunde', blackbox: true },
      {
        id: 'Tischlerei', name: 'Tischlerei', lanes: ['Buchhaltung', 'Forderungsmanagement'],
        nodes: [
          n('s', 'start', 'Kundenabnahme erfolgt', 0, 0),
          n('leistungen', 'user', 'Leistungen und Nachträge erfassen', 0, 1),
          n('rechnung', 'user', 'Rechnung erstellen', 0, 2),
          n('versand', 'send', 'Rechnung versenden', 0, 3),
          n('evgw', 'evgw', '', 0, 4),
          n('zahlung', 'msgCatch', 'Zahlung eingegangen', 0, 5),
          n('buchen', 'user', 'Zahlungseingang buchen', 0, 6),
          n('e_ok', 'end', 'Rechnung bezahlt', 0, 7),
          n('frist', 'timerCatch', 'Zahlungsziel überschritten (14 Tage)', 1, 5),
          n('erinnerung', 'send', 'Zahlungserinnerung versenden', 1, 8),
          n('e_mahn', 'end', 'An Mahnwesen übergeben', 1, 9),
        ],
        flows: [
          ['s', 'leistungen'], ['leistungen', 'rechnung'], ['rechnung', 'versand'], ['versand', 'evgw'],
          ['evgw', 'zahlung'], ['zahlung', 'buchen'], ['buchen', 'e_ok'], ['evgw', 'frist'], ['frist', 'erinnerung'], ['erinnerung', 'e_mahn'],
        ],
      },
    ],
    messages: [['versand', 'Kunde', 'Rechnung'], ['Kunde', 'zahlung', 'Zahlung'], ['erinnerung', 'Kunde', 'Zahlungserinnerung']],
    links: [['Unternehmensführung und Finanzen', 'Rechnungsstellung'], ['Ausgangslogistik – Lieferung und Montage', 'Übergabe']],
    metadata: { Activity_rechnung: { responsible: 'Buchhaltung', software: 'Buchhaltungssoftware', documents: 'Auftragsbestätigung, Abnahmeprotokoll, Regieberichte' } },
  },
  {
    key: 'reklamation',
    name: 'Reklamationsmanagement',
    description: 'Erfassung, Begutachtung und Bearbeitung von Kundenreklamationen.',
    pools: [
      { id: 'Kunde', name: 'Kunde', blackbox: true },
      {
        id: 'Tischlerei', name: 'Tischlerei', lanes: ['Kundenservice', 'Geschäftsführung', 'Montage'],
        nodes: [
          n('s', 'msgStart', 'Reklamation eingegangen', 0, 0),
          n('erfassen', 'user', 'Reklamation erfassen', 0, 1),
          n('begutachten', 'manual', 'Schaden vor Ort begutachten', 2, 2),
          n('g_berechtigt', 'xor', 'Reklamation berechtigt?', 0, 3),
          n('ablehnung', 'send', 'Ablehnung begründet mitteilen', 0, 4),
          n('e_abgelehnt', 'end', 'Reklamation abgelehnt', 0, 5),
          n('massnahme', 'user', 'Maßnahme festlegen (Reparatur / Ersatz)', 1, 4),
          n('nachbesserung', 'manual', 'Nachbesserung durchführen', 2, 5),
          n('abnahme', 'user', 'Nachbesserung abnehmen lassen', 2, 6),
          n('abschluss', 'send', 'Abschluss bestätigen', 0, 7),
          n('e_ok', 'end', 'Reklamation erledigt', 0, 8),
        ],
        flows: [
          ['s', 'erfassen'], ['erfassen', 'begutachten'], ['begutachten', 'g_berechtigt'],
          ['g_berechtigt', 'ablehnung', 'Nein'], ['ablehnung', 'e_abgelehnt'], ['g_berechtigt', 'massnahme', 'Ja'],
          ['massnahme', 'nachbesserung'], ['nachbesserung', 'abnahme'], ['abnahme', 'abschluss'], ['abschluss', 'e_ok'],
        ],
      },
    ],
    messages: [['Kunde', 's', 'Reklamation'], ['ablehnung', 'Kunde', 'Ablehnung'], ['abschluss', 'Kunde', 'Abschlussbestätigung']],
    links: [['Kundenservice', 'Reklamationsmanagement']],
  },
  {
    key: 'maschinenwartung',
    name: 'Maschinenwartung',
    description: 'Planmäßige Wartung von Maschinen inkl. Beauftragung externer Servicetechniker bei Defekten.',
    pools: [
      {
        id: 'Tischlerei', name: 'Tischlerei', lanes: ['Produktion', 'Instandhaltung'],
        nodes: [
          n('s', 'timerStart', 'Wartungsintervall erreicht', 1, 0),
          n('plan', 'user', 'Wartungsplan prüfen', 1, 1),
          n('stillsetzen', 'manual', 'Maschine stillsetzen und sichern', 0, 2),
          n('wartung', 'manual', 'Wartung gemäß Checkliste durchführen', 1, 3),
          n('g_defekt', 'xor', 'Defekt festgestellt?', 1, 4),
          n('beauftragen', 'send', 'Servicetechniker beauftragen', 1, 5),
          n('bericht', 'receive', 'Reparaturbericht empfangen', 1, 6),
          n('doku', 'user', 'Reparatur dokumentieren', 1, 7),
          n('freigeben', 'manual', 'Maschine wieder freigeben', 0, 8),
          n('e', 'end', 'Maschine betriebsbereit', 0, 9),
        ],
        flows: [
          ['s', 'plan'], ['plan', 'stillsetzen'], ['stillsetzen', 'wartung'], ['wartung', 'g_defekt'],
          ['g_defekt', 'beauftragen', 'Ja'], ['beauftragen', 'bericht'], ['bericht', 'doku'], ['doku', 'freigeben'],
          ['g_defekt', 'freigeben', 'Nein'], ['freigeben', 'e'],
        ],
      },
      { id: 'Dienstleister', name: 'Externer Dienstleister', blackbox: true },
    ],
    messages: [['beauftragen', 'Dienstleister', 'Serviceauftrag'], ['Dienstleister', 'bericht', 'Reparaturbericht']],
    links: [['Technologie und Entwicklung', 'Maschinenwartung'], ['Technologie und Entwicklung', 'Maschineninstandhaltung']],
    metadata: {
      Activity_wartung: {
        responsible: 'Instandhaltung',
        machines: 'Formatkreissäge, CNC-Bearbeitungszentrum, Kantenanleimmaschine, Absauganlage',
        tools: 'Fettpresse, Drehmomentschlüssel, Reinigungsset',
        workInstructions: 'Wartung gemäß Herstellerhandbuch. Sicherheitseinrichtungen prüfen.',
        checklist: [{ id: 'w1', text: 'Sägeblätter / Werkzeuge geprüft' }, { id: 'w2', text: 'Führungen geschmiert' }, { id: 'w3', text: 'Absaugung gereinigt' }, { id: 'w4', text: 'Not-Aus getestet' }],
        risks: 'Unerwarteter Wiederanlauf – Maschine gegen Einschalten sichern.',
      },
    },
  },
];

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'templates', 'diagrams');
fs.mkdirSync(outDir, { recursive: true });
const manifest = {
  diagrams: EXAMPLES.map((ex) => {
    const file = `${ex.key}.bpmn`;
    fs.writeFileSync(path.join(outDir, file), generate(ex));
    return {
      key: ex.key,
      file,
      name: ex.name,
      description: ex.description,
      links: ex.links.map(([activity, process]) => ({ activity, process })),
      metadata: ex.metadata ?? {},
    };
  }),
  layouts: [
    { activity: 'Produktion', process: 'Qualitätskontrolle', layout: { mode: 'horizontal', visible: ['qualitaetskontrolle', 'moebelproduktion'] } },
  ],
};
fs.writeFileSync(path.join(root, 'templates', 'examples.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`${EXAMPLES.length} Beispieldiagramme erzeugt.`);
