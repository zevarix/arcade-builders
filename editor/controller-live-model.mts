// The browser reports logical inputs. A device name, index or button number
// cannot identify a physical panel, firmware assignment or encoder terminal.
export interface LivePad {
  index: number;
  signature: string;
  active: string[];
}
type PadReading = Pick<Gamepad, 'index' | 'id' | 'mapping' | 'buttons' | 'axes' | 'connected'>;
export function livePads(devices: readonly (PadReading | null)[], previous: LivePad[] = []) {
  const pads: LivePad[] = [];
  for (const pad of devices) {
    if (!pad?.connected) continue;
    const { index, id, mapping, buttons, axes } = pad;
    const signature = JSON.stringify([id, mapping, buttons.length, axes.length]);
    const held = previous.find((p) => p.index === index && p.signature === signature)?.active;
    const active: string[] = [];
    for (const [i, b] of buttons.entries()) {
      if (b.pressed) active.push('Button ' + i);
    }
    for (const [i, value] of axes.entries()) {
      const name = 'Axis ' + i + (value < 0 ? '−' : '+');
      if (Number.isFinite(value) && Math.abs(value) >= (held?.includes(name) ? 0.35 : 0.65))
        active.push(name);
    }
    pads.push({ index, signature, active });
  }
  return pads;
}
export interface Contact {
  player: number;
  id: string;
  label: string;
  direction?: string;
}
type Mode = 'pair' | 'learn' | 'check';
interface Prompt {
  mode: Mode;
  steps: Contact[][];
  stage: 'neutral' | 'press' | 'release';
  since: number;
  input?: { index: number; name: string };
  partial?: string[];
}
export function diagonalSteps(stick: Contact[]) {
  const steps: Contact[][] = [];
  for (const vertical of ['Up', 'Down']) {
    for (const horizontal of ['Left', 'Right']) {
      const v = stick.find((c) => c.direction === vertical);
      const h = stick.find((c) => c.direction === horizontal);
      if (v && h) steps.push([v, h]);
    }
  }
  return steps;
}
export class Player {
  index: number | undefined;
  readonly learned = new Map<string, string>();
  readonly results = new Map<string, string>();
  reset(index?: number) {
    this.index = index;
    this.learned.clear();
    this.results.clear();
  }
}

const who = (player: number) => 'P' + (player + 1);
const device = (index: number) => 'Pad ' + (index + 1);
export const contactName = (c: Contact) => who(c.player) + ' · ' + c.label;
const key = (index: number, name: string) => index + '/' + name;

export class LiveSession {
  readonly players = [new Player(), new Player()];
  pads: LivePad[] = [];
  task: Prompt | undefined;
  message = 'Pair a player to begin.';
  notice = '';
  get step() {
    return this.task?.steps[0] ?? [];
  }
  pad(player: number) {
    return this.pads.find((p) => p.index === this.players[player]?.index);
  }
  input(contact: Contact) {
    return this.players[contact.player]?.learned.get(contact.id);
  }
  active(contact: Contact) {
    const name = this.input(contact);
    return !!name && !!this.pad(contact.player)?.active.includes(name);
  }
  begin(mode: Mode, steps: Contact[][], now: number) {
    if (this.task) return;
    const first = steps[0]?.[0];
    if (!first || steps.some((s) => !s.length)) return;
    if (mode !== 'pair' && steps.flat().some((c) => !this.pad(c.player))) {
      this.message = 'Pair each participating player first.';
      return;
    }
    if (mode === 'check' && steps.flat().some((c) => !this.input(c))) {
      this.message = 'Learn each requested control before checking it.';
      return;
    }
    if (mode === 'pair') this.players[first.player]?.reset();
    this.notice = '';
    this.task = { mode, steps, stage: 'neutral', since: now };
    this.message = this.pads.length
      ? 'Release all inputs to start.'
      : 'Wake the gamepad with a button, then release it.';
  }
  cancel(message = 'Check cancelled.') {
    this.task = undefined;
    this.message = message;
    this.notice = '';
  }
  swap() {
    const [one, two] = this.players;
    if (!one || !two || one.index === undefined || two.index === undefined) return;
    const first = one.index;
    one.reset(two.index);
    two.reset(first);
    this.cancel('Players swapped. Learn controls again on each panel.');
  }
  disconnect(index: number) {
    this.pads = this.pads.filter((p) => p.index !== index);
    const player = this.players.findIndex((p) => p.index === index);
    if (player >= 0) this.players[player]?.reset();
    if (player >= 0 || this.task?.input?.index === index) {
      this.cancel(
        (player >= 0 ? who(player) + ' · ' : '') +
          device(index) +
          ' disconnected or changed. Reconnect and pair again.',
      );
    }
  }
  private record(result: string) {
    if (this.task?.mode === 'pair' || this.step.length > 1) return;
    for (const c of this.step) this.players[c.player]?.results.set(c.id, result);
  }
  private fail(result: string, details: string) {
    this.record(result);
    this.cancel(result + ' · ' + this.step.map(contactName).join(' + ') + '. ' + details);
  }
  next(reason: 'Skipped' | 'No response' | 'Stuck' | 'Done', now: number) {
    const task = this.task;
    if (!task) return;
    const label = this.step.map(contactName).join(' + ');
    if (reason === 'Stuck') {
      this.fail('Stuck', 'Check switch return, NO/NC terminals and shorts with USB disconnected.');
      return;
    }
    if (reason === 'No response') {
      this.fail(
        'No response',
        'Check controller mode and cable. Disconnect USB before inspecting the signal and return.',
      );
      return;
    }
    const result = task.mode === 'learn' ? 'Learned' : 'Released';
    this.record(reason === 'Done' ? result : reason);
    const message = (reason === 'Done' ? result : reason) + ' · ' + label + '.';
    this.cancel(message);
    if (task.steps.length > 1) {
      this.begin(task.mode, task.steps.slice(1), now);
      this.message = message + ' Release all inputs to continue.';
    }
  }
  // Call after every animation frame, including frames with no active controls.
  // A held input on entry cannot satisfy a prompt until after a neutral sample.
  observe(pads: LivePad[], now: number) {
    for (const old of this.pads) {
      if (!pads.some((p) => old.index === p.index && old.signature === p.signature))
        this.disconnect(old.index);
    }
    // A newly exposed gamepad may first appear with the wake button held.
    if (
      this.task?.mode === 'pair' &&
      this.task.stage === 'press' &&
      (!pads.length ||
        pads.some((p) => p.active.length && !this.pads.some((prev) => prev.index === p.index)))
    ) {
      this.task.stage = 'neutral';
      this.task.since = now;
    }
    this.pads = pads;
    const task = this.task;
    const first = this.step[0];
    const player = first && this.players[first.player];
    if (!task || !first || !player) return;
    const inputs = pads.flatMap((p) => p.active.map((name) => ({ index: p.index, name })));
    const keys = inputs.map((i) => key(i.index, i.name));
    const selected = this.step.map(contactName).join(' + ');
    const time = now - task.since;
    this.notice = '';
    if (task.stage === 'neutral') {
      if (!pads.length) {
        this.message = 'Wake the gamepad with a button, then release it.';
      } else if (inputs.length) {
        this.message = 'Release all inputs before testing ' + selected + '.';
        if (time > 3000)
          this.notice = 'Still held. Check for a stuck switch or an axis that rests off centre.';
      } else {
        task.stage = 'press';
        task.since = now;
        this.message =
          task.mode === 'pair'
            ? 'Press one button on ' + who(first.player) + ' only.'
            : 'Press ' + selected + (this.step.length > 1 ? ' together.' : '.');
      }
      return;
    }
    if (task.stage === 'press' && time > 8000)
      this.notice = 'No complete response yet. Check the selected pad, host mode and signal path.';
    if (task.stage === 'release' && !inputs.length) {
      if (task.mode === 'pair' && task.input) {
        player.reset(task.input.index);
        this.cancel(
          who(first.player) +
            ' paired with ' +
            device(task.input.index) +
            '. Learn controls on this panel.',
        );
      } else {
        if (task.mode === 'learn' && task.input) player.learned.set(first.id, task.input.name);
        this.next('Done', now);
      }
      return;
    }
    const input = inputs[0];
    if (task.mode !== 'check') {
      if (!input) return;
      const owner = this.players.findIndex((p) => p.index === input.index);
      if (task.mode === 'pair' && owner >= 0) {
        this.cancel(
          device(input.index) +
            ' is already paired with ' +
            who(owner) +
            '. Use the other device or reassign players.',
        );
        return;
      }
      if (task.mode === 'learn' && input.index !== player.index) {
        this.fail('Wrong player', 'Check device pairing and USB order.');
        return;
      }
      if (
        inputs.length !== 1 ||
        (task.input && (input.index !== task.input.index || input.name !== task.input.name))
      ) {
        this.fail(
          'Multiple inputs',
          'Press one control. Inspect duplicate mappings and mirrored axes.',
        );
        return;
      }
      if (
        task.mode === 'learn' &&
        [...player.learned].some(([id, name]) => name === input.name && id !== first.id)
      ) {
        this.fail(
          'Duplicate input',
          input.name +
            ' is already learned on this panel. Inspect shared assignments or re-pair to start again.',
        );
        return;
      }
      task.input = input;
    } else {
      const wanted = this.step.map((c) =>
        key(this.players[c.player]?.index ?? -1, this.input(c) ?? ''),
      );
      const wrong = inputs.find((i) => !wanted.includes(key(i.index, i.name)));
      if (wrong) {
        const other = this.step.every((c) => this.players[c.player]?.index !== wrong.index);
        this.fail(
          other ? 'Wrong player' : 'Unexpected input',
          device(wrong.index) +
            ' · ' +
            wrong.name +
            '. Check pairing, switch orientation and firmware mappings.',
        );
        return;
      }
      if (task.stage === 'press' && task.partial?.some((k) => !keys.includes(k))) {
        this.fail('Early release', 'Hold the requested combination together, then release.');
        return;
      }
      if (task.stage === 'press' && keys.length < wanted.length) {
        task.partial = keys;
        return;
      }
    }
    if (task.stage !== 'release') {
      this.notice = '';
      task.stage = 'release';
      task.since = now;
      this.message = 'Release ' + selected + ' to finish.';
    } else if (time > 3000)
      this.notice = 'Still held. If already released, check for a stuck switch or a short.';
  }
}
