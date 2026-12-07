export function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function rid(): string {
  return Math.random().toString(36).slice(2, 9);
}

/** A new diagram: one pool with two horizontal swimlanes and a start event. */
export function blankDiagramXml(name: string): string {
  const s = rid();
  const pool = escapeXml(name || 'Prozess');
  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_${s}" targetNamespace="http://bpmn.io/schema/bpmn" exporter="Valuechain" exporterVersion="1.0">
  <bpmn:collaboration id="Collaboration_${s}">
    <bpmn:participant id="Participant_${s}" name="${pool}" processRef="Process_${s}" />
  </bpmn:collaboration>
  <bpmn:process id="Process_${s}" isExecutable="false">
    <bpmn:laneSet id="LaneSet_${s}">
      <bpmn:lane id="Lane_${s}_1" name="Rolle 1">
        <bpmn:flowNodeRef>StartEvent_${s}</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_${s}_2" name="Rolle 2" />
    </bpmn:laneSet>
    <bpmn:startEvent id="StartEvent_${s}" name="Start" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_${s}">
    <bpmndi:BPMNPlane id="BPMNPlane_${s}" bpmnElement="Collaboration_${s}">
      <bpmndi:BPMNShape id="Participant_${s}_di" bpmnElement="Participant_${s}" isHorizontal="true">
        <dc:Bounds x="160" y="80" width="900" height="320" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_${s}_1_di" bpmnElement="Lane_${s}_1" isHorizontal="true">
        <dc:Bounds x="190" y="80" width="870" height="160" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_${s}_2_di" bpmnElement="Lane_${s}_2" isHorizontal="true">
        <dc:Bounds x="190" y="240" width="870" height="160" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="StartEvent_${s}_di" bpmnElement="StartEvent_${s}">
        <dc:Bounds x="252" y="142" width="36" height="36" />
        <bpmndi:BPMNLabel><dc:Bounds x="257" y="185" width="26" height="14" /></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>
`;
}
