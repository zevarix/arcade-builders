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

## Live tester

Open **Wiring → Controller Studio → Live tester**. Choose the project panel for each player. The diagram shows the selected signal and its planned wire and terminal where available. An unassigned control can still be tested. Resolve any wiring warnings separately.

1. Choose **Start live test**. With the page in focus, press and release a button to wake each pad. If the browser blocks access or the pad stays invisible, use **Manual check**.
2. Choose **Pair P1**. Wait for the prompt, press one button on that controller and release it. Repeat for P2 using the other device. Identical models work as long as the browser exposes two independent gamepads. If reversed, use **Swap players** and learn both panels again.
3. Choose **Learn panel** or select a switch or direction and choose **Learn selected**. Press only the requested input and release it fully. **Skip unassigned** filters the panel sequence. **Skip** leaves the current prompt unchecked.
4. Compare the learned button numbers and signed axes with the host utility and firmware map. **Check learned** asks for those inputs again. A successful release confirms the repeated browser response. A reversed connection learned that way can still repeat consistently. Verify physical terminals against the project and check the actual direction or action in a game.
5. For an eight-way lever, learn all four directions before checking the diagonals. To test a combination on one pad, select a learned control, choose its partner and press **Check combination**. For two controllers, select one learned input per player and choose **Check both players**. Hold the requested inputs together, then release both. Watch for unexpected inputs on the other panel.
6. Disconnect and reconnect each controller. Pair it again, repeat the checks and confirm player order on the intended host.

The tester reads gamepads only after you start it. Pairings and readings stay in memory. Choose **Stop and clear** to end live testing. Leaving the tester or hiding the browser page also clears live readings. No project wires or firmware settings change. **Unknown** means no observation has been made. For a keyboard encoder, shared device, mirrored inputs or an axis that never centres, use **Manual check** to record each response from a host utility during this session. Check trackballs, spinners and other external interfaces directly on the host.

The [MDN Gamepad guide](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API) explains why a browser can wait for interaction and reuse an index after disconnection. [MDN’s getGamepads reference](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/getGamepads) covers access restrictions. The [W3C Gamepad draft](https://www.w3.org/TR/gamepad/) describes how browsers report buttons, axes and mappings. These readings cannot identify a GPIO terminal or certify continuity.

## Batocera commissioning

In **Wiring → Controller Studio → Live tester**, choose your panels and open **Batocera commissioning**. You can use this checklist on a phone beside the cabinet. It never polls the controllers or changes Batocera settings. **Swap players** in the live tester changes browser pairings only.

1. For a first portable test, select the stick in P1 and **One player** in P2. Record the Batocera host, version and game. Identify the physical stick and port, for example “red tape · left hub port”. Save the check. Repeat with the second stick as the sole player.
2. Select the two dock panels in their intended player order and start a paired record. Give identical USB devices distinct labels. Open **Planned inputs** to compare controls, assigned actions and terminals with what the host sees. Unassigned inputs still need testing.
3. With controls at rest, connect each stick. Check player assignment in EmulationStation and in a game. Test every direction, button, supported diagonal, combination and release. Check the configured P1 hotkey and exit behavior. See Batocera’s [controller mapping guide](https://wiki.batocera.org/configure_a_controller) and [hotkey reference](https://wiki.batocera.org/basic_commands) for your configuration.
4. Play simultaneously. Disconnect each stick in turn, watch the other player and check for stuck inputs. Reconnect, verify both mappings, then swap ports and record any reassignment needed. Restore the intended port arrangement and restart Batocera. Repeat the player and game checks.
5. Record **Passed** or **Failed** only for observed results. Leave other checks **Untested** or **Skipped**. Include the date, symptoms and corrections. Keep a copy of a failed check before recording a retest. Changing the host or device labels resets results.

Choose **Save on device** before leaving Live tester. **Restore check** loads the matching browser record after reopening the same project with the same panels, order, layout, wiring and USB route. Changing a shared hub’s upstream cable or host port requires a new check for both sticks. **Forget check** deletes that saved record and leaves the form open. These records stay separate from project files and shared links. Keep a private **Download JSON** backup for **Open JSON**, especially on a shared or temporary browser. **Printable HTML** gives you an offline sheet with the planned inputs and reported outcomes. Review identifying details before sharing either file.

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
