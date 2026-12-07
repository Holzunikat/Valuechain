// Field definitions for activity detail documentation (German UI labels).
export interface MetadataFieldDef {
  key: string;
  label: string;
  multiline?: boolean;
  placeholder?: string;
  searchable?: boolean;
}

export const ELEMENT_METADATA_FIELDS: MetadataFieldDef[] = [
  { key: 'description', label: 'Beschreibung', multiline: true, searchable: true },
  { key: 'responsible', label: 'Verantwortliche Person / Rolle', searchable: true },
  { key: 'input', label: 'Input', multiline: true },
  { key: 'output', label: 'Output', multiline: true },
  { key: 'workInstructions', label: 'Arbeitsanweisung', multiline: true, searchable: true },
  { key: 'documents', label: 'Benötigte Dokumente', multiline: true },
  { key: 'software', label: 'Software', searchable: true },
  { key: 'machines', label: 'Maschinen', searchable: true },
  { key: 'tools', label: 'Werkzeuge', searchable: true },
  { key: 'materials', label: 'Materialien', searchable: true },
  { key: 'processingTime', label: 'Geschätzte Bearbeitungszeit', placeholder: 'z. B. 30 min' },
  { key: 'waitingTime', label: 'Geschätzte Wartezeit', placeholder: 'z. B. 1 Tag' },
  { key: 'qualityRequirements', label: 'Qualitätsanforderungen', multiline: true },
  { key: 'risks', label: 'Risiken', multiline: true },
  { key: 'notes', label: 'Zusätzliche Notizen', multiline: true },
  { key: 'links', label: 'Externe Dokument-Links (eine URL pro Zeile)', multiline: true },
  { key: 'keywords', label: 'Schlagwörter', searchable: true, placeholder: 'kommagetrennt' },
];

export const QC_FIELDS: MetadataFieldDef[] = [
  { key: 'criteria', label: 'Prüfkriterien', multiline: true },
  { key: 'targetValues', label: 'Sollwerte', multiline: true },
  { key: 'tolerances', label: 'Toleranzen', multiline: true },
  { key: 'instruments', label: 'Messmittel', multiline: true },
  { key: 'instructions', label: 'Prüfanweisung', multiline: true },
  { key: 'releaseCriteria', label: 'Freigabekriterien', multiline: true },
  { key: 'correctiveActions', label: 'Korrekturmaßnahmen', multiline: true },
];
