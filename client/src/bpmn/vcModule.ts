/* eslint-disable @typescript-eslint/no-explicit-any */
// Valuechain extensions for bpmn-js: simple/advanced palette, element templates and the quality control loop.
import type { ElementMetadata } from '../../../shared/types';
import { QC_TASK_METADATA, type ElementTemplate } from './activityTemplates';

export type ModelingMode = 'simple' | 'advanced';

export interface VcConfig {
  mode: ModelingMode;
  /** Called when a template created an element that should receive default documentation. */
  onTemplateMetadata?: (elementId: string, data: ElementMetadata) => void;
  pending: Map<string, ElementMetadata>;
}

export function createVcConfig(mode: ModelingMode): VcConfig {
  return { mode, pending: new Map() };
}

const SIMPLE_KEEP = new Set([
  'hand-tool', 'lasso-tool', 'space-tool', 'global-connect-tool', 'tool-separator',
  'create.start-event', 'create.end-event', 'create.exclusive-gateway', 'create.task',
  'create.subprocess-expanded', 'create.participant-expanded',
]);

class VcPaletteProvider {
  static $inject = ['palette', 'create', 'elementFactory', 'bpmnFactory', 'vcConfig', 'translate'];
  constructor(
    palette: any,
    private create: any,
    private elementFactory: any,
    private bpmnFactory: any,
    private config: VcConfig,
    private translate: (s: string) => string,
  ) {
    palette.registerProvider(500, this);
  }

  private entry(group: string, className: string, title: string, attrs: Record<string, any>, opts: { name?: string; meta?: ElementMetadata } = {}) {
    const createShape = () => {
      const bo = this.bpmnFactory.create(attrs.type, opts.name ? { name: opts.name } : {});
      const { eventDefinitionType, ...rest } = attrs;
      const shape = this.elementFactory.createShape({ ...rest, businessObject: bo, ...(eventDefinitionType ? { eventDefinitionType } : {}) });
      if (opts.meta) this.config.pending.set(shape.id, opts.meta);
      return shape;
    };
    const start = (event: any) => this.create.start(event, createShape());
    return { group, className, title, action: { dragstart: start, click: start } };
  }

  getPaletteEntries() {
    const t = this.translate;
    const e = this.entry.bind(this);
    return (entries: Record<string, any>) => {
      const simpleExtras: Record<string, any> = {
        'create.user-task': e('activity', 'bpmn-icon-user-task', t('User task'), { type: 'bpmn:UserTask' }),
        'create.manual-task': e('activity', 'bpmn-icon-manual-task', t('Manual task'), { type: 'bpmn:ManualTask' }),
        'create.service-task': e('activity', 'bpmn-icon-service-task', t('Service task'), { type: 'bpmn:ServiceTask' }),
        'create.send-task': e('activity', 'bpmn-icon-send', t('Send task'), { type: 'bpmn:SendTask' }),
        'create.receive-task': e('activity', 'bpmn-icon-receive', t('Receive task'), { type: 'bpmn:ReceiveTask' }),
        'create.qc-task': e('activity', 'vc-qc-entry', 'Qualitätskontrolle (Vorlage)', { type: 'bpmn:UserTask' }, { name: 'Qualitätskontrolle durchführen', meta: QC_TASK_METADATA }),
        'create.parallel-gateway': e('gateway', 'bpmn-icon-gateway-parallel', t('Parallel gateway'), { type: 'bpmn:ParallelGateway' }),
        'create.text-annotation': e('artifact', 'bpmn-icon-text-annotation', 'Textanmerkung erstellen', { type: 'bpmn:TextAnnotation' }),
      };
      const advancedExtras: Record<string, any> = {
        'create.message-start': e('event', 'bpmn-icon-start-event-message', t('Message start event'), { type: 'bpmn:StartEvent', eventDefinitionType: 'bpmn:MessageEventDefinition' }),
        'create.timer-start': e('event', 'bpmn-icon-start-event-timer', t('Timer start event'), { type: 'bpmn:StartEvent', eventDefinitionType: 'bpmn:TimerEventDefinition' }),
        'create.signal-start': e('event', 'bpmn-icon-start-event-signal', t('Signal start event'), { type: 'bpmn:StartEvent', eventDefinitionType: 'bpmn:SignalEventDefinition' }),
        'create.conditional-start': e('event', 'bpmn-icon-start-event-condition', t('Conditional start event'), { type: 'bpmn:StartEvent', eventDefinitionType: 'bpmn:ConditionalEventDefinition' }),
        'create.message-catch': e('event', 'bpmn-icon-intermediate-event-catch-message', t('Message intermediate catch event'), { type: 'bpmn:IntermediateCatchEvent', eventDefinitionType: 'bpmn:MessageEventDefinition' }),
        'create.message-throw': e('event', 'bpmn-icon-intermediate-event-throw-message', t('Message intermediate throw event'), { type: 'bpmn:IntermediateThrowEvent', eventDefinitionType: 'bpmn:MessageEventDefinition' }),
        'create.timer-catch': e('event', 'bpmn-icon-intermediate-event-catch-timer', t('Timer intermediate catch event'), { type: 'bpmn:IntermediateCatchEvent', eventDefinitionType: 'bpmn:TimerEventDefinition' }),
        'create.signal-catch': e('event', 'bpmn-icon-intermediate-event-catch-signal', t('Signal intermediate catch event'), { type: 'bpmn:IntermediateCatchEvent', eventDefinitionType: 'bpmn:SignalEventDefinition' }),
        'create.message-end': e('event', 'bpmn-icon-end-event-message', t('Message end event'), { type: 'bpmn:EndEvent', eventDefinitionType: 'bpmn:MessageEventDefinition' }),
        'create.error-end': e('event', 'bpmn-icon-end-event-error', t('Error end event'), { type: 'bpmn:EndEvent', eventDefinitionType: 'bpmn:ErrorEventDefinition' }),
        'create.terminate-end': e('event', 'bpmn-icon-end-event-terminate', t('Terminate end event'), { type: 'bpmn:EndEvent', eventDefinitionType: 'bpmn:TerminateEventDefinition' }),
        'create.inclusive-gateway': e('gateway', 'bpmn-icon-gateway-or', t('Inclusive gateway'), { type: 'bpmn:InclusiveGateway' }),
        'create.event-gateway': e('gateway', 'bpmn-icon-gateway-eventbased', t('Event-based gateway'), { type: 'bpmn:EventBasedGateway' }),
        'create.complex-gateway': e('gateway', 'bpmn-icon-gateway-complex', t('Complex gateway'), { type: 'bpmn:ComplexGateway' }),
        'create.script-task': e('activity', 'bpmn-icon-script-task', t('Script task'), { type: 'bpmn:ScriptTask' }),
        'create.rule-task': e('activity', 'bpmn-icon-business-rule-task', t('Business rule task'), { type: 'bpmn:BusinessRuleTask' }),
        'create.call-activity': e('activity', 'bpmn-icon-call-activity', t('Call activity'), { type: 'bpmn:CallActivity' }),
        'create.subprocess-collapsed': e('activity', 'bpmn-icon-subprocess-collapsed', t('Sub-process (collapsed)'), { type: 'bpmn:SubProcess', isExpanded: false }),
        'create.participant-collapsed': e('collaboration', 'bpmn-icon-lane', 'Black-Box-Pool (zugeklappt) erstellen', { type: 'bpmn:Participant', isExpanded: false }),
      };
      if (this.config.mode === 'simple') {
        const out: Record<string, any> = {};
        for (const [k, v] of Object.entries(entries)) if (SIMPLE_KEEP.has(k)) out[k] = v;
        return { ...out, ...simpleExtras };
      }
      return { ...entries, ...simpleExtras, ...advancedExtras };
    };
  }
}

/** Creates the complete quality-control loop as ONE undoable command. */
class QcLoopHandler {
  static $inject = ['modeling', 'elementFactory', 'bpmnFactory', 'spaceTool', 'elementRegistry'];
  constructor(private modeling: any, private elementFactory: any, private bpmnFactory: any, private spaceTool: any, private elementRegistry: any) {}

  private shape(type: string, name: string) {
    return this.elementFactory.createShape({ type, businessObject: this.bpmnFactory.create(type, { name }) });
  }

  preExecute(ctx: any) {
    const m = this.modeling;
    const { source, position, parent } = ctx;
    const existing: any[] = source ? (source.outgoing ?? []).filter((c: any) => c.type === 'bpmn:SequenceFlow') : [];
    if (existing.length) {
      // make room to the right of the source so that following elements do not overlap
      const SHIFT = 380;
      const start = source.x + source.width + 5;
      const adj = this.spaceTool.calculateAdjustments(this.elementRegistry.getAll(), 'x', SHIFT, start);
      m.createSpace(adj.movingShapes, adj.resizingShapes, { x: SHIFT, y: 0 }, 'e', start);
    }
    let qc: any;
    if (source) {
      qc = m.appendShape(source, this.shape('bpmn:UserTask', 'Qualitätskontrolle durchführen'), { x: source.x + source.width + 100, y: source.y + source.height / 2 }, source.parent);
    } else {
      qc = m.createShape(this.shape('bpmn:UserTask', 'Qualitätskontrolle durchführen'), position, parent);
    }
    const cy = qc.y + qc.height / 2;
    const gw = m.appendShape(qc, this.shape('bpmn:ExclusiveGateway', 'Qualität in Ordnung?'), { x: qc.x + qc.width + 105, y: cy }, qc.parent);
    const gx = gw.x + gw.width / 2;
    let ok: any = null;
    if (existing.length) {
      // positive path continues with the original successor(s)
      for (const c of existing) m.reconnectStart(c, gw, { x: gx, y: cy });
      if (!existing[0].businessObject.name) m.updateLabel(existing[0], 'Ja');
    } else {
      ok = m.appendShape(gw, this.shape('bpmn:Task', 'Freigabe erteilen'), { x: gw.x + gw.width + 130, y: cy }, qc.parent);
      m.updateLabel(ok.incoming[0], 'Ja');
    }
    const fix = m.appendShape(gw, this.shape('bpmn:ManualTask', 'Korrekturmaßnahme durchführen'), { x: gx, y: cy + 140 }, qc.parent);
    m.updateLabel(fix.incoming[0], 'Nein');
    const back = m.connect(fix, qc, { type: 'bpmn:SequenceFlow' });
    m.updateLabel(back, 'Erneute Prüfung');
    ctx.created = { qc, gw, ok, fix, back };
  }
  execute() {
    return [];
  }
  revert() {
    return [];
  }
}

class VcTemplates {
  static $inject = ['eventBus', 'commandStack', 'modeling', 'elementFactory', 'bpmnFactory', 'canvas', 'selection', 'autoPlace', 'vcConfig'];
  constructor(
    eventBus: any,
    private commandStack: any,
    private modeling: any,
    private elementFactory: any,
    private bpmnFactory: any,
    private canvas: any,
    private selection: any,
    private autoPlace: any,
    private config: VcConfig,
  ) {
    commandStack.registerHandler('vc.qc-loop', QcLoopHandler);
    eventBus.on('commandStack.shape.create.postExecuted', (e: any) => {
      const id = e.context?.shape?.id;
      if (id && this.config.pending.has(id)) {
        const data = this.config.pending.get(id)!;
        this.config.pending.delete(id);
        this.config.onTemplateMetadata?.(id, data);
      }
    });
  }

  /** Flow node that new elements can be appended to (current selection). */
  private appendSource(): any {
    const sel = this.selection.get();
    const el = sel.length === 1 ? sel[0] : null;
    if (!el || el.waypoints || el.type === 'label') return null;
    if (['bpmn:Participant', 'bpmn:Lane', 'bpmn:TextAnnotation', 'bpmn:Group', 'bpmn:DataObjectReference', 'bpmn:DataStoreReference', 'bpmn:EndEvent'].includes(el.type)) return null;
    return el;
  }

  /** Center of the visible area and the container (pool/process) found there. */
  private dropTarget(): { position: { x: number; y: number }; parent: any } {
    const vb = this.canvas.viewbox();
    const position = { x: Math.round(vb.x + vb.width / 2), y: Math.round(vb.y + vb.height / 2) };
    const root = this.canvas.getRootElement();
    const participants = (root.children ?? []).filter((c: any) => c.type === 'bpmn:Participant' && c.businessObject.processRef);
    const inside = participants.find((p: any) => position.x > p.x && position.x < p.x + p.width && position.y > p.y && position.y < p.y + p.height);
    const parent = inside ?? participants[0] ?? root;
    if (!inside && parent !== root) {
      position.x = parent.x + Math.min(parent.width - 80, 200);
      position.y = parent.y + parent.height / 2;
    }
    return { position, parent };
  }

  insertTemplate(tpl: ElementTemplate): any {
    const bo = this.bpmnFactory.create(tpl.type, { name: tpl.name });
    const shape = this.elementFactory.createShape({
      type: tpl.type,
      businessObject: bo,
      ...(tpl.eventDefinition ? { eventDefinitionType: tpl.eventDefinition } : {}),
    });
    if (tpl.metadata) this.config.pending.set(shape.id, tpl.metadata);
    const source = this.appendSource();
    let created;
    if (source) created = this.autoPlace.append(source, shape);
    else {
      const { position, parent } = this.dropTarget();
      created = this.modeling.createShape(shape, position, parent);
    }
    this.selection.select(created);
    return created;
  }

  qcLoop(): any {
    const source = this.appendSource();
    const ctx: any = source ? { source } : this.dropTarget();
    this.commandStack.execute('vc.qc-loop', ctx);
    const { qc } = ctx.created;
    this.config.onTemplateMetadata?.(qc.id, QC_TASK_METADATA);
    this.selection.select(qc);
    return qc;
  }
}

class VcContextPad {
  static $inject = ['contextPad', 'vcTemplates', 'selection'];
  constructor(contextPad: any, private templates: VcTemplates, private selection: any) {
    contextPad.registerProvider(500, this);
  }
  getContextPadEntries(element: any) {
    const flowNode = /bpmn:(Task|UserTask|ManualTask|ServiceTask|SendTask|ReceiveTask|ScriptTask|BusinessRuleTask|CallActivity|SubProcess|StartEvent|IntermediateCatchEvent|IntermediateThrowEvent|ExclusiveGateway|ParallelGateway|InclusiveGateway)$/.test(element.type);
    if (!flowNode) return {};
    return {
      'append.vc-qc-loop': {
        group: 'model',
        className: 'vc-qc-entry',
        title: 'Qualitätskontroll-Schleife anhängen',
        action: {
          click: () => {
            this.selection.select(element);
            this.templates.qcLoop();
          },
        },
      },
    };
  }
}

export function createVcModule(config: VcConfig) {
  return {
    __init__: ['vcPaletteProvider', 'vcTemplates', 'vcContextPad'],
    vcConfig: ['value', config],
    vcPaletteProvider: ['type', VcPaletteProvider],
    vcTemplates: ['type', VcTemplates],
    vcContextPad: ['type', VcContextPad],
  };
}
