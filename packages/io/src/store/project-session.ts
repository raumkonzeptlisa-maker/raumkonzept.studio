import {
  execute,
  nextRevision,
  redo,
  startHistory,
  undo,
  type Command,
  type History,
  type Patch,
  type ProjectDocument,
} from '@interior-studio/core';
import { ConflictError } from './database';
import type { LoadResult, ProjectStore } from './project-store';

/**
 * - `saving`: Änderungen sind unterwegs
 * - `error`: Schreiben fehlgeschlagen, die Änderungen sind noch im Arbeitsspeicher
 * - `conflict`: Ein anderer Tab hat das Projekt geändert, hier wird nichts mehr geschrieben
 */
export type SaveState = 'saved' | 'saving' | 'error' | 'conflict';

export interface SessionState {
  readonly history: History;
  readonly save: SaveState;
}

/**
 * Ein geöffnetes Projekt. Änderungen gelten sofort und werden im Hintergrund der Reihe nach
 * gespeichert. Was während eines Schreibvorgangs dazukommt, geht gesammelt in den nächsten.
 */
export class ProjectSession {
  readonly readOnly: boolean;
  private state: SessionState;
  private pending: Patch[][] = [];
  private writing: Promise<void> | undefined;
  private readonly listeners = new Set<() => void>();

  private constructor(
    private readonly store: ProjectStore,
    private head: number,
    document: ProjectDocument,
    readOnly: boolean,
    private readonly now: () => string,
  ) {
    this.readOnly = readOnly;
    this.state = { history: startHistory(document), save: 'saved' };
  }

  /** Liefert die Sitzung oder den Grund, warum sich das Projekt nicht öffnen lässt. */
  static async open(
    store: ProjectStore,
    id: string,
    now = () => new Date().toISOString(),
    { readOnly = false } = {},
  ): Promise<ProjectSession | Exclude<LoadResult, { status: 'ok' }>> {
    const loaded = await store.load(id);
    if (loaded.status !== 'ok') return loaded;
    const locked = readOnly || loaded.unknownFeatures.length > 0;
    return new ProjectSession(store, loaded.head, loaded.document, locked, now);
  }

  readonly getState = (): SessionState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get canUndo(): boolean {
    return this.editable && this.state.history.undoable !== undefined;
  }

  get canRedo(): boolean {
    return this.editable && this.state.history.redoable !== undefined;
  }

  /** Nummer der letzten gespeicherten Änderung, auf der diese Sitzung beruht. */
  get savedHead(): number {
    return this.head;
  }

  /** Falsch ohne Recht zum Ändern, bei unbekannten Funktionen und nach einem Konflikt. */
  get editable(): boolean {
    return !this.readOnly && this.state.save !== 'conflict';
  }

  /** Ein ungültiger Befehl löst einen CommandError aus und ändert nichts. */
  execute(command: Command): void {
    if (!this.editable) return;
    const before = this.state.history;
    const after = execute(before, command, this.now());
    if (after !== before) this.accept(after, after.undoable?.step.patches);
  }

  undo(): void {
    if (!this.canUndo) return;
    const { history } = this.state;
    this.accept(undo(history), history.undoable?.step.inverse);
  }

  redo(): void {
    if (!this.canRedo) return;
    const { history } = this.state;
    this.accept(redo(history), history.redoable?.step.patches);
  }

  /** Wartet, bis alles geschrieben ist. Wahr, wenn nichts offen blieb. */
  async flush(): Promise<boolean> {
    if (this.pending.length > 0) this.startWriting();
    while (this.writing) await this.writing;
    return this.state.save === 'saved';
  }

  /** Erhöht die Nummer des Speicherstands, etwa vor einem Export, und liefert das Dokument. */
  async saveRevision(): Promise<ProjectDocument> {
    if (this.readOnly) return this.state.history.document;
    if (!(await this.flush())) throw new Error('Offene Änderungen ließen sich nicht speichern.');
    const { document } = nextRevision(this.state.history);
    // Läuft als Schreibvorgang, damit gleichzeitige Änderungen warten, bis der Kopf feststeht.
    const checkpoint = Promise.resolve().then(() => this.writeCheckpoint(document));
    this.writing = checkpoint
      .catch(() => undefined)
      .finally(() => {
        this.writing = undefined;
        if (this.pending.length > 0 && this.editable) this.startWriting();
      });
    await checkpoint;
    return document;
  }

  private async writeCheckpoint(document: ProjectDocument): Promise<void> {
    try {
      this.head = await this.store.checkpoint(this.head, document);
    } catch (error) {
      if (error instanceof ConflictError) this.update({ save: 'conflict' });
      throw error;
    }
    // Inzwischen kann weitergearbeitet worden sein. Übernommen wird nur die Nummer.
    const { history } = this.state;
    const { revision } = document;
    this.update({ history: { ...history, document: { ...history.document, revision } } });
  }

  private accept(history: History, patches: Patch[] | undefined): void {
    if (patches) this.pending.push(patches);
    this.update({ history, save: 'saving' });
    this.startWriting();
  }

  private startWriting(): void {
    this.writing ??= this.write().finally(() => {
      this.writing = undefined;
    });
  }

  private async write(): Promise<void> {
    while (this.pending.length > 0) {
      const batch = this.pending;
      this.pending = [];
      try {
        this.head = await this.store.append(this.head, batch.flat(), this.state.history.document);
      } catch (error) {
        this.pending = [...batch, ...this.pending];
        this.update({ save: error instanceof ConflictError ? 'conflict' : 'error' });
        return;
      }
    }
    this.update({ save: 'saved' });
  }

  private update(change: Partial<SessionState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}
