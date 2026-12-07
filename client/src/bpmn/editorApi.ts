import type { ElementMetadata } from '../../../shared/types';
import type { ElementTemplate } from './activityTemplates';
import type { ValidationIssue } from './validation';

export type SaveStatus = 'loading' | 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

export const SAVE_STATUS_LABEL: Record<SaveStatus, string> = {
  loading: 'Wird geladen …',
  saved: 'Gespeichert',
  dirty: 'Ungespeicherte Änderungen',
  saving: 'Wird gespeichert …',
  error: 'Speichern fehlgeschlagen',
  conflict: 'Konflikt',
};

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface SelectedElement {
  id: string;
  type: string;
  name: string;
  laneNames: string[];
  isTask: boolean;
  raw: any;
}

export interface EditorApi {
  diagramId: string;
  saveSvg(): Promise<string>;
  saveXml(): Promise<string>;
  selectElement(id: string): void;
  setName(id: string, name: string): void;
  getMetadata(id: string): ElementMetadata;
  setMetadata(id: string, data: ElementMetadata): void;
  insertTemplate(tpl: ElementTemplate): void;
  qcLoop(): void;
  undo(): void;
  redo(): void;
  zoom(step: number): void;
  fit(): void;
  validate(): ValidationIssue[];
  saveNow(createVersion?: boolean): Promise<boolean>;
  reload(): Promise<void>;
  describe(id: string): SelectedElement | null;
  listElements(): SelectedElement[];
}
