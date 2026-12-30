import type { ArtProject } from './art-model.mjs';
import type { Unit } from './plan-document.mjs';
import { button, node } from './legend-elements.mjs';
import { controllerGroups, signalGroups } from './controller-project.mjs';
import { livePads, LiveSession, type Contact } from './controller-live-model.mjs';
import { hostChecklist } from './controller-host.mjs';
import { livePanel } from './controller-live-panel.mjs';

const priority = (id: string) =>
  id.startsWith('dock:') || id.startsWith('players:')
    ? 0
    : id.startsWith('mount:') || id === 'controller'
      ? 1
      : 2;
export function controllerLive(project: ArtProject, unit: Unit, root: HTMLElement) {
  const allGroups = controllerGroups(project);
  const groups = signalGroups(allGroups).sort((a, b) => priority(a.id) - priority(b.id));
  const session = new LiveSession();
  const tester = node('div', 'cl-tester');
  const banner = node('div', 'cl-banner');
  const actions = node('div', 'cl-actions');
  const start = button('Start live test', startTest, 'cl-start');
  const stop = button('Stop and clear', () => end('Stopped. Pairings and live readings cleared.'));
  const manual = button('Manual check', () => {
    end(
      'Open the host input utility. Select each control here, press and release it, then record what you observed.',
    );
    checkingManually = true;
    refresh();
  });
  actions.append(start, manual, stop);
  const privacy = node(
    'p',
    '',
    'Gamepad access starts on request. Readings stay here until you stop or leave this tab. Browser inputs cannot verify GPIO pins. Compare with your firmware and host.',
  );
  const status = node('div', 'cl-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  status.tabIndex = -1;
  const message = node('strong');
  const warning = node('span');
  status.append(message, warning);
  const devices = node('div', 'cl-devices');
  const instructions = node('p', 'cl-instructions');
  const transport = node('div', 'cl-actions');
  const skip = button('Skip', () => finish('Skipped'));
  const missing = button('No response', () => finish('No response'));
  const stuck = button('Stuck', () => finish('Stuck'));
  const cancel = button('Cancel prompt', () => {
    session.cancel();
    refresh();
  });
  const swap = button('Swap players', () => {
    session.swap();
    refresh();
  });
  const both = button('Check both players', () => {
    const chosen = panels.flatMap((p) => p.selection() ?? []);
    if (chosen.length === 2) run('check', [chosen]);
  });
  transport.append(skip, missing, stuck, cancel, swap, both);
  const panelList = node('div', 'cl-panels');
  const selectors = node('div', 'cl-selectors');
  let panels: ReturnType<typeof livePanel>[] = [];
  const options = ['P1', 'P2'].map((title, i) => {
    const label = node('label', '', title + ' panel');
    const picker = node('select');
    if (i === 1) picker.append(new Option('One player', ''));
    for (const group of groups) picker.append(new Option(group.name, group.id));
    picker.value = i === 0 || priority(groups[i]?.id ?? '') === 0 ? (groups[i]?.id ?? '') : '';
    let previous = picker.value;
    picker.onchange = () => {
      if (!host.replace()) {
        picker.value = previous;
        return;
      }
      previous = picker.value;
      host.render();
      session.players[i]?.reset();
      session.cancel(
        checkingManually
          ? 'Select a control and record what you observe in the host utility.'
          : live
            ? picker.value
              ? 'Panel changed. Pair ' + title + ' again.'
              : 'One player selected.'
            : initial,
      );
      buildPanels(i);
    };
    label.append(picker);
    selectors.append(label);
    return picker;
  });
  const host = hostChecklist(() =>
    options.flatMap((picker) => allGroups.find((g) => g.id === picker.value) ?? []),
  );
  host.box.hidden = !groups.length;
  function buildPanels(changed?: number) {
    panels = options.flatMap((picker, number) => {
      const player = session.players[number];
      const group = groups.find((g) => g.id === picker.value);
      for (const option of picker.options)
        option.disabled = !!option.value && option.value === options[1 - number]?.value;
      const retained = panels[number];
      if (changed !== undefined && changed !== number && retained) return [retained];
      return group && player
        ? [livePanel({ group, number, player, session, unit, refresh, run })]
        : [];
    });
    panelList.replaceChildren(...panels.map((panel) => panel.box));
    refresh();
  }
  function run(mode: 'pair' | 'learn' | 'check', steps: Contact[][]) {
    session.begin(mode, steps, performance.now());
    refresh();
    status.focus();
  }
  function finish(reason: 'Skipped' | 'No response' | 'Stuck') {
    session.next(reason, performance.now());
    refresh();
    status.focus();
  }
  const guide = node('details', 'cl-guide');
  guide.append(node('summary', '', 'Troubleshoot gamepad input'));
  const hints = node('ul');
  for (const text of [
    'No pad visible? Focus this page and press a gamepad button. Check the USB data cable, adapter and controller mode in the host input utility.',
    'Wrong player? Pair one controller at a time, even for identical models. Swap players if reversed. Re-pair after reconnecting.',
    'Wrong or duplicate input? Compare learned codes with your host and firmware settings. Look for a mirrored axis, shared input or reversed stick.',
    'Missing or stuck? Disconnect USB before inspecting switch travel, normally open terminals, signal, common return and shorts.',
    'Keyboard encoders, shared encoders, mirrored signals or axes that never centre? Use Manual check. Verify diagonals, simultaneous presses, release and reconnection in the host utility.',
  ])
    hints.append(node('li', '', text));
  guide.append(hints);
  banner.append(actions, privacy, selectors, status, devices, instructions, transport);
  tester.append(banner, host.box, panelList, guide);
  root.replaceChildren(tester);
  let live = false;
  let checkingManually = false;
  let frame = 0;
  const supported = typeof navigator.getGamepads === 'function';
  const initial =
    groups.length === 0
      ? 'This project has no digital signals to test. Use the host utility for other inputs.'
      : supported
        ? 'Connect a gamepad to test this project.'
        : 'Gamepad API unavailable. Use Manual check in your host utility.';
  session.message = initial;
  function refresh() {
    const task = session.task;
    start.hidden = live;
    start.disabled = !supported || !groups.length;
    manual.hidden = checkingManually || !groups.length;
    stop.hidden = !live && !checkingManually;
    transport.hidden = !live || (!task && panels.length !== 2);
    for (const picker of options) picker.disabled = !!task;
    selectors.hidden = groups.length < 2;
    if (message.textContent !== session.message) message.textContent = session.message;
    if (warning.textContent !== session.notice) warning.textContent = session.notice;
    skip.hidden = !task || task.mode === 'pair';
    cancel.hidden = !task;
    missing.hidden = !task || task.stage === 'release';
    stuck.hidden = !task || task.stage === 'press';
    swap.hidden = both.hidden = !live || !!task || panels.length !== 2;
    swap.disabled = both.disabled = session.players.some((p) => p.index === undefined);
    devices.hidden = !live;
    if (!live) devices.textContent = '';
    if (live) {
      devices.textContent =
        session.pads
          .map((p) => {
            const owner = session.players.findIndex((t) => t.index === p.index);
            return (
              'Pad ' +
              (p.index + 1) +
              (owner >= 0 ? ' · P' + (owner + 1) : ' · unpaired') +
              ' · ' +
              (p.active.join(' + ') || 'Neutral')
            );
          })
          .join('   /   ') ||
        'No pad visible yet. Keep this page focused, press a button and release it.';
    }
    instructions.hidden = !live;
    instructions.textContent = task
      ? task.steps.length +
        ' prompt' +
        (task.steps.length === 1 ? '' : 's') +
        ' left · ' +
        (task.mode === 'check'
          ? 'Match the learned inputs, then return to neutral.'
          : 'Use one input at a time.')
      : 'Pair each pad, learn one control at a time, then check the learned inputs. Select a control on each panel to test both together.';
    for (const panel of panels) panel.update(live, checkingManually);
  }
  function disconnected(event: GamepadEvent) {
    session.disconnect(event.gamepad.index);
    refresh();
  }
  function visibility() {
    if (document.hidden) end('Page hidden. Pair again to resume testing.');
  }
  function poll() {
    if (!live) return;
    if (!root.isConnected || root.closest('[hidden]') || document.hidden) {
      end('Page hidden. Pair again to resume testing.');
      return;
    }
    const previous = session.pads;
    let pads;
    try {
      pads = livePads(navigator.getGamepads(), previous);
    } catch {
      end('Gamepad access blocked or unavailable. Check browser permissions or use Manual check.');
      return;
    }
    const task = session.task,
      stage = task?.stage,
      notice = session.notice,
      old = session.message;
    session.observe(pads, performance.now());
    if (
      task !== session.task ||
      stage !== session.task?.stage ||
      notice !== session.notice ||
      old !== session.message ||
      pads.length !== previous.length ||
      pads.some(
        (p, i) => p.index !== previous[i]?.index || p.active.join() !== previous[i]?.active.join(),
      )
    )
      refresh();
    frame = requestAnimationFrame(poll);
  }
  function startTest() {
    if (live || !supported) return;
    live = true;
    checkingManually = false;
    session.cancel('Pair one player at a time. Press a button only when prompted.');
    window.addEventListener('gamepaddisconnected', disconnected);
    document.addEventListener('visibilitychange', visibility);
    refresh();
    poll();
    status.focus();
  }
  function end(reason: string) {
    live = checkingManually = false;
    cancelAnimationFrame(frame);
    window.removeEventListener('gamepaddisconnected', disconnected);
    document.removeEventListener('visibilitychange', visibility);
    session.pads = [];
    for (const p of session.players) p.reset();
    session.cancel(reason);
    buildPanels();
  }
  buildPanels();
  return { cleanup: () => end(initial), canLeave: host.replace };
}
