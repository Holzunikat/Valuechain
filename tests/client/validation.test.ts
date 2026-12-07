import { describe, expect, it } from 'vitest';
import { validateElements } from '../../client/src/bpmn/validation';
import { extractBpmnElements, looksLikeBpmn } from '../../shared/bpmnText';
import { blankDiagramXml } from '../../shared/blankDiagram';

/* eslint-disable @typescript-eslint/no-explicit-any */
function shape(id: string, type: string, parent: any, name = '') {
  return { id, type, parent, businessObject: { name }, incoming: [] as any[], outgoing: [] as any[] };
}
function flow(id: string, type: string, source: any, target: any, name = '') {
  const f = { id, type, source, target, businessObject: { name }, waypoints: [] };
  source.outgoing.push(f);
  target.incoming.push(f);
  return f;
}

describe('BPMN validation', () => {
  it('reports sequence flows crossing pools as errors and drafts as warnings', () => {
    const root = { id: 'c', type: 'bpmn:Collaboration' };
    const poolA = shape('A', 'bpmn:Participant', root, 'Tischlerei');
    const poolB = shape('B', 'bpmn:Participant', root, 'Kunde');
    const t1 = shape('T1', 'bpmn:Task', poolA, 'Angebot erstellen');
    const t2 = shape('T2', 'bpmn:Task', poolB, '');
    const bad = flow('F1', 'bpmn:SequenceFlow', t1, t2);
    const issues = validateElements([poolA, poolB, t1, t2, bad] as any);
    expect(issues.find((i) => i.elementId === 'F1')?.severity).toBe('error');
    expect(issues.some((i) => i.elementId === 'T2' && i.message.includes('Bezeichnung'))).toBe(true);
    expect(issues.some((i) => i.message.includes('kein Startereignis'))).toBe(true);
  });

  it('requires message flows between different pools', () => {
    const root = { id: 'c', type: 'bpmn:Collaboration' };
    const pool = shape('A', 'bpmn:Participant', root, 'Tischlerei');
    const s = shape('S', 'bpmn:SendTask', pool, 'senden');
    const r = shape('R', 'bpmn:ReceiveTask', pool, 'empfangen');
    const mf = flow('M', 'bpmn:MessageFlow', s, r);
    const issues = validateElements([pool, s, r, mf] as any);
    expect(issues.find((i) => i.elementId === 'M')?.severity).toBe('error');
  });

  it('accepts a complete simple process', () => {
    const root = { id: 'c', type: 'bpmn:Collaboration' };
    const pool = shape('A', 'bpmn:Participant', root, 'Tischlerei');
    const s = shape('S', 'bpmn:StartEvent', pool, 'Start');
    const t = shape('T', 'bpmn:UserTask', pool, 'Prüfen');
    const e = shape('E', 'bpmn:EndEvent', pool, 'Ende');
    const f1 = flow('F1', 'bpmn:SequenceFlow', s, t);
    const f2 = flow('F2', 'bpmn:SequenceFlow', t, e);
    expect(validateElements([pool, s, t, e, f1, f2] as any)).toEqual([]);
  });
});

describe('BPMN text helpers', () => {
  it('extracts ids and names from blank diagrams', () => {
    const xml = blankDiagramXml('Test & <Prozess>');
    expect(looksLikeBpmn(xml)).toBe(true);
    const els = extractBpmnElements(xml);
    expect(els.find((e) => e.type === 'participant')?.name).toBe('Test & <Prozess>');
    expect(els.filter((e) => e.type === 'lane')).toHaveLength(2);
  });
});
