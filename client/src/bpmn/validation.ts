/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * BPMN validation with German messages.
 * - "error":   violates BPMN 2.0 modeling rules (invalid model)
 * - "warning": allowed in BPMN, but the draft looks incomplete
 */
export interface ValidationIssue {
  severity: 'error' | 'warning';
  elementId: string;
  elementName: string;
  message: string;
}

interface Shape {
  id: string;
  type: string;
  businessObject: any;
  incoming?: any[];
  outgoing?: any[];
  parent?: Shape;
  waypoints?: unknown;
  source?: Shape;
  target?: Shape;
}

const is = (el: Shape, t: string) => el.type === t;
const isAny = (el: Shape, types: string[]) => types.includes(el.type);
const TASKS = ['bpmn:Task', 'bpmn:UserTask', 'bpmn:ManualTask', 'bpmn:ServiceTask', 'bpmn:SendTask', 'bpmn:ReceiveTask', 'bpmn:ScriptTask', 'bpmn:BusinessRuleTask', 'bpmn:CallActivity', 'bpmn:SubProcess'];
const GATEWAYS = ['bpmn:ExclusiveGateway', 'bpmn:ParallelGateway', 'bpmn:InclusiveGateway', 'bpmn:EventBasedGateway', 'bpmn:ComplexGateway'];
const EVENTS = ['bpmn:StartEvent', 'bpmn:EndEvent', 'bpmn:IntermediateCatchEvent', 'bpmn:IntermediateThrowEvent', 'bpmn:BoundaryEvent'];
const FLOW_NODES = [...TASKS, ...GATEWAYS, ...EVENTS];

function participantOf(el: Shape | undefined): Shape | undefined {
  let cur = el;
  while (cur) {
    if (is(cur, 'bpmn:Participant')) return cur;
    cur = cur.parent;
  }
  return undefined;
}

function scopeOf(el: Shape): Shape | undefined {
  let cur = el.parent;
  while (cur) {
    if (isAny(cur, ['bpmn:Participant', 'bpmn:SubProcess', 'bpmn:Process'])) return cur;
    if (!cur.parent) return cur;
    cur = cur.parent;
  }
  return undefined;
}

const nameOf = (el: Shape) => (el.businessObject?.name as string | undefined)?.trim() || '';
const seq = (list: any[] = []) => list.filter((c) => c.type === 'bpmn:SequenceFlow');
const hasEventDef = (el: Shape, def: string) => (el.businessObject?.eventDefinitions ?? []).some((d: any) => d.$type === def);

export function validateElements(elements: Shape[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (severity: ValidationIssue['severity'], el: Shape, message: string) =>
    issues.push({ severity, elementId: el.id, elementName: nameOf(el) || el.id, message });

  const nodes = elements.filter((e) => FLOW_NODES.includes(e.type));

  for (const el of elements) {
    if (is(el, 'bpmn:SequenceFlow') && el.source && el.target) {
      if (participantOf(el.source) !== participantOf(el.target)) {
        add('error', el, 'Sequenzflüsse dürfen nur innerhalb eines Pools verlaufen. Zwischen Pools Nachrichtenflüsse verwenden.');
      }
    }
    if (is(el, 'bpmn:MessageFlow') && el.source && el.target) {
      const a = participantOf(el.source) ?? el.source;
      const b = participantOf(el.target) ?? el.target;
      if (a === b) add('error', el, 'Nachrichtenflüsse müssen zwei verschiedene Pools verbinden.');
    }
  }

  for (const el of nodes) {
    const inc = seq(el.incoming);
    const out = seq(el.outgoing);
    const n = nameOf(el);
    if (is(el, 'bpmn:StartEvent')) {
      if (inc.length) add('error', el, 'Ein Startereignis darf keinen eingehenden Sequenzfluss haben.');
      if (!out.length) add('warning', el, 'Das Startereignis hat keinen ausgehenden Sequenzfluss.');
      continue;
    }
    if (is(el, 'bpmn:EndEvent')) {
      if (out.length) add('error', el, 'Ein Endereignis darf keinen ausgehenden Sequenzfluss haben.');
      if (!inc.length) add('warning', el, 'Das Endereignis hat keinen eingehenden Sequenzfluss.');
      continue;
    }
    if (is(el, 'bpmn:BoundaryEvent')) {
      if (inc.length) add('error', el, 'Ein angeheftetes Ereignis darf keinen eingehenden Sequenzfluss haben.');
      if (!out.length && !hasEventDef(el, 'bpmn:CompensateEventDefinition')) add('warning', el, 'Das angeheftete Ereignis hat keinen ausgehenden Sequenzfluss.');
      continue;
    }
    if (is(el, 'bpmn:IntermediateCatchEvent') && hasEventDef(el, 'bpmn:LinkEventDefinition')) continue;
    if (is(el, 'bpmn:IntermediateThrowEvent') && hasEventDef(el, 'bpmn:LinkEventDefinition')) continue;
    if (el.businessObject?.isForCompensation) continue;
    const isEventSub = is(el, 'bpmn:SubProcess') && el.businessObject?.triggeredByEvent;
    if (!isEventSub) {
      if (!inc.length) add('warning', el, 'Element hat keinen eingehenden Sequenzfluss.');
      if (!out.length) add('warning', el, 'Element hat keinen ausgehenden Sequenzfluss.');
    }
    if (TASKS.includes(el.type) && !n) add('warning', el, 'Aufgabe ohne Bezeichnung.');
    if (GATEWAYS.includes(el.type)) {
      if (inc.length <= 1 && out.length <= 1 && inc.length + out.length > 0) add('warning', el, 'Gateway ohne Verzweigung oder Zusammenführung – ist es notwendig?');
      if (isAny(el, ['bpmn:ExclusiveGateway', 'bpmn:InclusiveGateway']) && out.length > 1) {
        const defaultFlow = el.businessObject?.default;
        const unnamed = out.filter((f) => !f.businessObject?.name && f.businessObject !== defaultFlow && !f.businessObject?.conditionExpression);
        if (unnamed.length) add('warning', el, `Verzweigung mit ${unnamed.length} unbeschrifteten ausgehenden Fluss/Flüssen (z. B. „Ja"/„Nein").`);
      }
      if (is(el, 'bpmn:EventBasedGateway')) {
        for (const f of out) {
          const t = f.target as Shape;
          const ok = is(t, 'bpmn:ReceiveTask') || (is(t, 'bpmn:IntermediateCatchEvent') && !hasEventDef(t, 'bpmn:LinkEventDefinition'));
          if (!ok) add('error', el, 'Nach einem ereignisbasierten Gateway dürfen nur empfangende Zwischenereignisse oder Empfangsaufgaben folgen.');
        }
        if (out.length < 2) add('warning', el, 'Ein ereignisbasiertes Gateway sollte mindestens zwei Ereignisse verbinden.');
      }
    }
  }

  // Per process scope: start / end events
  const scopes = new Map<Shape, Shape[]>();
  for (const el of nodes) {
    if (is(el, 'bpmn:BoundaryEvent')) continue;
    const s = scopeOf(el);
    if (!s) continue;
    scopes.set(s, [...(scopes.get(s) ?? []), el]);
  }
  for (const [scope, list] of scopes) {
    if (is(scope, 'bpmn:SubProcess') && scope.businessObject?.triggeredByEvent) continue;
    const label = is(scope, 'bpmn:SubProcess') ? 'Teilprozess' : is(scope, 'bpmn:Participant') ? `Pool „${nameOf(scope) || 'ohne Name'}"` : 'Prozess';
    if (!list.some((e) => is(e, 'bpmn:StartEvent'))) add('warning', scope, `${label} hat kein Startereignis.`);
    if (!list.some((e) => is(e, 'bpmn:EndEvent'))) add('warning', scope, `${label} hat kein Endereignis.`);
  }
  for (const el of elements) {
    if (is(el, 'bpmn:Participant') && !nameOf(el)) add('warning', el, 'Pool ohne Bezeichnung.');
    if (is(el, 'bpmn:Lane') && !nameOf(el)) add('warning', el, 'Swimlane ohne Bezeichnung (Rolle / Abteilung).');
  }
  return issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
}
