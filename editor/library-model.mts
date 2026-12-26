import { normalizeDesign } from '../model.mjs';
import type { Design } from '../model.mjs';

export interface Revision {
  id: string;
  name: string;
  created: number;
  design: Design;
}
export interface LocalProject {
  id: string;
  name: string;
  revisions: Revision[];
}
export interface Library {
  version: 1;
  generation: number;
  projects: LocalProject[];
  recovery: Revision[];
}
export type LibraryChange =
  | { kind: 'create'; name: string; revision: string; design: Design }
  | { kind: 'append'; projectId: string; revision: string; design: Design }
  | { kind: 'duplicate'; revisionId: string; name: string }
  | { kind: 'recover'; revisionId: string; draft: Design }
  | { kind: 'deleteRevision'; revisionId: string }
  | { kind: 'deleteProject'; projectId: string; draftId?: string };
const MAX_PROJECTS = 24,
  MAX_REVISIONS = 16,
  MAX_RECOVERY = 12;
const utf8 = new TextEncoder();
const MAX_LIBRARY = 8 * 1024 * 1024;
const MAX_DESIGN = 1024 * 1024;
function object(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw Error('Invalid local library record.');
  const record: Record<string, unknown> = Object.fromEntries(Object.entries(raw));
  if (Object.keys(record).length !== keys.length || keys.some((k) => !Object.hasOwn(record, k)))
    throw Error('Invalid local library fields.');
  return record;
}
function name(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.trim().length > 80 ||
    Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    throw Error('Enter a name of 1 to 80 characters.');
  return value.trim();
}
export function checkedDesign(raw: unknown): Design {
  const design = normalizeDesign(raw);
  if (utf8.encode(JSON.stringify(design)).length > MAX_DESIGN)
    throw Error('Design exceeds the 1 MiB revision limit.');
  return design;
}
export function emptyLibrary(): Library {
  return { version: 1, generation: 0, projects: [], recovery: [] };
}
export function validateLibrary(raw: unknown): Library {
  if (raw === undefined) return emptyLibrary();
  if (utf8.encode(JSON.stringify(raw)).length > MAX_LIBRARY)
    throw Error(
      'Local library exceeds 8 MiB. Export and explicitly delete snapshots before saving more.',
    );
  const r = object(raw, ['version', 'generation', 'projects', 'recovery']),
    generation = r['generation'];
  if (
    r['version'] !== 1 ||
    typeof generation !== 'number' ||
    !Number.isSafeInteger(generation) ||
    generation < 0 ||
    !Array.isArray(r['projects']) ||
    !Array.isArray(r['recovery'])
  )
    throw Error('Unsupported or corrupt local library.');
  const projects: unknown[] = r['projects'],
    recovery: unknown[] = r['recovery'];
  if (projects.length > MAX_PROJECTS || recovery.length > MAX_RECOVERY)
    throw Error('Local library count limit exceeded.');
  const ids = new Set<string>();
  function id(value: unknown): string {
    if (
      typeof value !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value) ||
      ids.has(value)
    )
      throw Error('Invalid or duplicate library identity.');
    ids.add(value);
    return value;
  }
  function revision(raw: unknown): Revision {
    const v = object(raw, ['id', 'name', 'created', 'design']),
      created = v['created'];
    if (
      typeof created !== 'number' ||
      !Number.isSafeInteger(created) ||
      created < 0 ||
      created > 8.64e15
    )
      throw Error('Invalid revision date.');
    const design = checkedDesign(v['design']);
    if (JSON.stringify(design) !== JSON.stringify(v['design']))
      throw Error('Invalid saved revision geometry.');
    return { id: id(v['id']), name: name(v['name']), created, design };
  }
  return {
    version: 1,
    generation,
    projects: projects.map((raw) => {
      const p = object(raw, ['id', 'name', 'revisions']);
      if (
        !Array.isArray(p['revisions']) ||
        !p['revisions'].length ||
        p['revisions'].length > MAX_REVISIONS
      )
        throw Error('Invalid project: maximum 16 revisions.');
      const revisions: unknown[] = p['revisions'];
      return { id: id(p['id']), name: name(p['name']), revisions: revisions.map(revision) };
    }),
    recovery: recovery.map(revision),
  };
}
export function findRevision(library: Library, id: string): Revision | undefined {
  return [...library.projects.flatMap((p) => p.revisions), ...library.recovery].find(
    (r) => r.id === id,
  );
}
function snapshot(label: string, design: Design): Revision {
  return {
    id: crypto.randomUUID(),
    name: name(label),
    created: Date.now(),
    design: checkedDesign(design),
  };
}
export function changeLibrary(source: Library, change: LibraryChange): Library {
  const next = validateLibrary(source);
  function project(id: string): LocalProject {
    const p = next.projects.find((p) => p.id === id);
    if (!p) throw Error('Project no longer exists.');
    return p;
  }
  function revision(id: string): Revision {
    const r = findRevision(next, id);
    if (!r) throw Error('Revision no longer exists.');
    return r;
  }
  function create(label: string, r: Revision): void {
    if (next.projects.length >= MAX_PROJECTS)
      throw Error('Library is limited to 24 projects. Export and explicitly delete one first.');
    next.projects.push({ id: crypto.randomUUID(), name: name(label), revisions: [r] });
  }
  switch (change.kind) {
    case 'create':
      create(change.name, snapshot(change.revision, change.design));
      break;
    case 'append': {
      const p = project(change.projectId);
      if (p.revisions.length >= MAX_REVISIONS)
        throw Error(
          'Project is limited to 16 revisions. Export and explicitly delete a revision first.',
        );
      p.revisions.push(snapshot(change.revision, change.design));
      break;
    }
    case 'duplicate':
      create(
        change.name,
        snapshot(
          'Copy of ' + revision(change.revisionId).name.slice(0, 72),
          revision(change.revisionId).design,
        ),
      );
      break;
    case 'recover': {
      revision(change.revisionId);
      const draft = checkedDesign(change.draft),
        serialized = JSON.stringify(draft);
      if (
        ![...next.projects.flatMap((p) => p.revisions), ...next.recovery].some(
          (r) => JSON.stringify(r.design) === serialized,
        )
      ) {
        if (next.recovery.length >= MAX_RECOVERY)
          throw Error(
            'Recovery is full (12 snapshots). Export or explicitly delete a recovery snapshot before switching.',
          );
        next.recovery.push(
          snapshot('Before opening: ' + (draft.title ?? 'Untitled draft').slice(0, 63), draft),
        );
      }
      break;
    }
    case 'deleteRevision': {
      revision(change.revisionId);
      const p = next.projects.find((p) => p.revisions.some((r) => r.id === change.revisionId));
      if (p) {
        if (p.revisions.length === 1)
          throw Error('Delete the project explicitly to remove its last revision.');
        p.revisions = p.revisions.filter((r) => r.id !== change.revisionId);
      } else next.recovery = next.recovery.filter((r) => r.id !== change.revisionId);
      break;
    }
    case 'deleteProject':
      project(change.projectId);
      next.projects = next.projects.filter((p) => p.id !== change.projectId);
      break;
  }
  next.generation++;
  return validateLibrary(next);
}
