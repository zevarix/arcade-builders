---
title: "Testing, maintenance and repairs"
description: "Test mechanics, input behavior and repeated connections."
sidebar:
  order: 10
---

Before closing an enclosure, test the joystick's complete travel and return to neutral. Press every button from different hand positions. Verify that retaining nuts and switch terminals do not collide. Use a disconnected continuity check if the control does not behave correctly.

## Input acceptance

Connect to your intended host and open its game-controller or input test utility. Verify each input individually, each diagonal for an eight-way stick, release behavior and combinations used in your games. Unplug and reconnect the controller. Test a real game after configuring the correct emulator or console mode.

For a two-controller setup, connect both at once. Record whether the operating system and emulator keep each player assignment. Check after reboot, hub disconnect and swapping connectors. Do not assume USB enumeration order is permanent.

## Symptom checklist

| Symptom | Check |
| --- | --- |
| Always pressed | NO versus NC, pin assignment, short circuit |
| No input | Correct signal and return, terminal seating, board mode |
| Wrong direction | Physical switch orientation and mapping |
| Intermittent reset | Connector retention, USB cable, hub and power |
| Stuck mechanical control | Hole fit, panel thickness, nut/clip and movement clearance |

Disconnect USB before repairs. Change one thing at a time and retest. Photograph or diagram the wiring for your own maintenance records. Keep a copy of the supported firmware and pin configuration.

If using GP2040-CE, consult the [official troubleshooting guide](https://gp2040-ce.info/faq/faq-troubleshooting/) and board-specific instructions. The [I-PAC2 support information](https://www.ultimarc.com/control-interfaces/i-pacs/i-pac2/) addresses its own input and configuration issues. These references do not establish that your particular board or console is supported.
