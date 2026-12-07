import type { ElementMetadata } from '../../../shared/types';

export interface ElementTemplate {
  id: string;
  name: string;
  type: string;
  eventDefinition?: string;
  group: 'activity' | 'communication';
  metadata?: ElementMetadata;
}

const qc = (criteria: string): ElementMetadata => ({
  qc: { criteria, targetValues: '', tolerances: '', instruments: '', instructions: '', releaseCriteria: '', correctiveActions: '' },
  checklist: [],
});

/** Predefined activity templates for carpentry processes (standard BPMN element types only). */
export const ACTIVITY_TEMPLATES: ElementTemplate[] = [
  { id: 'qc', name: 'Qualitätskontrolle durchführen', type: 'bpmn:UserTask', group: 'activity', metadata: { responsible: 'Qualitätskontrolle', ...qc('') } },
  { id: 'measure', name: 'Maße überprüfen', type: 'bpmn:ManualTask', group: 'activity', metadata: { tools: 'Maßband, Messschieber', ...qc('Maßhaltigkeit laut Zeichnung') } },
  { id: 'goods-in', name: 'Wareneingang kontrollieren', type: 'bpmn:ManualTask', group: 'activity', metadata: { responsible: 'Lager', ...qc('Menge, Maße, Beschädigungen, Holzfeuchte') } },
  { id: 'order-material', name: 'Material bestellen', type: 'bpmn:UserTask', group: 'activity', metadata: { responsible: 'Einkauf' } },
  { id: 'create-offer', name: 'Angebot erstellen', type: 'bpmn:UserTask', group: 'activity', metadata: { responsible: 'Vertrieb', software: 'Kalkulations-/Branchensoftware' } },
  { id: 'send-offer', name: 'Angebot versenden', type: 'bpmn:SendTask', group: 'activity', metadata: { responsible: 'Vertrieb' } },
  { id: 'approval', name: 'Freigabe einholen', type: 'bpmn:UserTask', group: 'activity', metadata: { responsible: 'Geschäftsführung' } },
  { id: 'invoice', name: 'Rechnung erstellen', type: 'bpmn:UserTask', group: 'activity', metadata: { responsible: 'Buchhaltung', software: 'Buchhaltungssoftware' } },
  { id: 'maintain', name: 'Maschine warten', type: 'bpmn:ManualTask', group: 'activity', metadata: { responsible: 'Instandhaltung', checklist: [] } },
  { id: 'acceptance', name: 'Kundenabnahme durchführen', type: 'bpmn:ManualTask', group: 'activity', metadata: { responsible: 'Montage', documents: 'Abnahmeprotokoll' } },
  { id: 'complaint', name: 'Reklamation bearbeiten', type: 'bpmn:UserTask', group: 'activity', metadata: { responsible: 'Kundenservice' } },
];

/** Communication templates – combine with message flows to other pools. */
export const COMMUNICATION_TEMPLATES: ElementTemplate[] = [
  { id: 'rcv-inquiry', name: 'Kundenanfrage empfangen', type: 'bpmn:ReceiveTask', group: 'communication' },
  { id: 'snd-offer', name: 'Angebot versenden', type: 'bpmn:SendTask', group: 'communication' },
  { id: 'snd-confirmation', name: 'Auftragsbestätigung versenden', type: 'bpmn:SendTask', group: 'communication' },
  { id: 'snd-order', name: 'Bestellung versenden', type: 'bpmn:SendTask', group: 'communication' },
  { id: 'rcv-delivery', name: 'Lieferbestätigung empfangen', type: 'bpmn:ReceiveTask', group: 'communication' },
  { id: 'snd-invoice', name: 'Rechnung versenden', type: 'bpmn:SendTask', group: 'communication' },
  { id: 'rcv-complaint', name: 'Reklamation empfangen', type: 'bpmn:ReceiveTask', group: 'communication' },
  { id: 'evt-msg-start', name: 'Nachricht eingegangen', type: 'bpmn:StartEvent', eventDefinition: 'bpmn:MessageEventDefinition', group: 'communication' },
  { id: 'evt-msg-catch', name: 'Nachricht empfangen', type: 'bpmn:IntermediateCatchEvent', eventDefinition: 'bpmn:MessageEventDefinition', group: 'communication' },
  { id: 'evt-msg-throw', name: 'Nachricht senden', type: 'bpmn:IntermediateThrowEvent', eventDefinition: 'bpmn:MessageEventDefinition', group: 'communication' },
  { id: 'evt-msg-end', name: 'Nachricht versendet', type: 'bpmn:EndEvent', eventDefinition: 'bpmn:MessageEventDefinition', group: 'communication' },
];

export const QC_TASK_METADATA: ElementMetadata = {
  responsible: 'Qualitätskontrolle',
  qc: { criteria: '', targetValues: '', tolerances: '', instruments: '', instructions: '', releaseCriteria: '', correctiveActions: '' },
  checklist: [],
};
