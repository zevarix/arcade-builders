---
title: 'Electronics and low-voltage wiring'
description: 'Connect switches to a compatible encoder and test every input.'
sidebar:
  order: 6
---

A simple digital controller uses momentary switches and an encoder that reports inputs to a host. Choose the board and firmware based on the platform, input count, connection method and actual support.

## Common-ground example

![Original normally-open switch wiring example](../../../assets/diagrams/switch-wiring.svg)

A normally-open contact is open at rest and closes when pressed. In a board designed for ground-referenced inputs, each signal has its own switch; the common return can be shared. Verify the labels on each switch (COM and NO) using its documentation or a continuity meter while disconnected. Do not use the NC terminal for a conventional active-low press unless the board explicitly requires it.

Not every salvaged controller PCB uses common ground. Do not join grounds or apply external voltage based on wire colors or a generic diagram. Never connect a signal input to USB supply voltage.

## Pick a documented board

[Ultimarc's I-PAC2 guide](https://www.ultimarc.com/control-interfaces/i-pacs/i-pac2/) covers its own interfaces and modes. [GP2040-CE wiring documentation](https://gp2040-ce.info/controller-build/wiring/) explains ground-referenced buttons and warns that pin assignments vary between boards. Use the exact board's pinout, firmware and connector guide. Read its [console compatibility FAQ](https://gp2040-ce.info/faq/faq-console-compatibility/) before purchase; support may depend on authentication hardware and mode.

## Set up a wiring worksheet

Open **Wiring** in the studio. Match the exact board name and revision printed on the PCB to the vendor's pinout. Check the installed firmware version, connector orientation, active profile and any custom GPIO assignments. Record those details and the source you used on each encoder. Use a manual board when the example differs from your hardware. Enter each terminal's physical label and its GPIO separately. Leave the GPIO blank on encoders that only identify screw terminals.

### Read the Pico example

The editable example pairs a **Raspberry Pi Pico R3 (RP2040)** with the **Pico** firmware configuration from [OpenStickCommunity's GP2040-CE source at 9b20e3059fbb](https://github.com/OpenStickCommunity/GP2040-CE/blob/9b20e3059fbb6e792ffac7ae1678c29fde9b32b7/configs/Pico/BoardConfig.h). The commit identifies an exact source revision. Compare it with your own build and [configured GPIO map](https://gp2040-ce.info/web-configurator/menu-pages/gpio-pin-mapping/). Breakout boards and Pico W boards need their own documentation.

Use the [Raspberry Pi Pico R3 pinout (PDF)](https://datasheets.raspberrypi.com/pico/Pico-R3-A4-Pinout.pdf) with the component side facing you and USB at the top. Count positions 1–20 down the left edge and 21–40 up the right. Flipping the controller over keeps each terminal's number.

| Physical position | GPIO or net | Example use               |
| ----------------- | ----------- | ------------------------- |
| 3                 | GND         | Switch return             |
| 4                 | GP2         | Up                        |
| 9                 | GP6         | B1                        |
| 21                | GP16        | S1 (Coin in arcade mode)  |
| 22                | GP17        | S2 (Start in arcade mode) |
| 34                | GP28        | LED data                  |

Positions 1 and 2 are reserved for I²C in this configuration. Position 20 is dedicated to the turbo indicator. The worksheet keeps supply pins unavailable and tracks LED data and power separately. Verify the actual lighting hardware and its supply requirements before planning a power lead. The [OpenStickCommunity reference](../../reference/openstick-community/) records the upstream sources and their scope.

### Check a connection

Choose a physical control, then record the action you expect, the encoder and its terminal. A button printed **Jump** can use B1, B2 or another input. Match the host's mapping. Editing the worksheet leaves the firmware unchanged. Swapping encoders leaves previous leads marked for repair until you map or disconnect them.

[Trace and print control wiring](../../studio/wiring/) covers separate player returns, detachable harnesses, measured lengths, diagrams and the CSV worksheet.

Use [Print cuts and labels](../../studio/wiring/#print-cuts-and-labels) to group measured leads by harness. Keep the two tags for each wire together. Check the plug, encoder number and physical terminal before you separate them. Resolve any **HOLD** entries before using those labels. The subtotal excludes held wires, even if their lengths are known.

## Follow one wire at a time

Open **Wiring → Controller Studio → Guided wiring**. Choose the controller and contact. A loose controller and the two cases on a dock are separate choices. Only project assignments appear here. Use **Auto-wire** to review a proposal or close the dialog to assign a lead manually.

For a Pico, expand **Pico pin detail** in **Guided wiring** or the live tester. Read the five pairs of pins from the component side with USB at the top. Select a mapped contact to follow a neighboring wire. Check the player name above the pins each time you switch cases.

1. With USB disconnected, match the control, wire tag, plug and physical terminal to the parts in front of you. Select a direction or a terminal in the drawing to follow that lead. A dashed return can run through several contacts. Read every tag in order.
2. Use **Mark installed** for the contact you checked, then **Next**. Use **Previous** or the contact picker to revisit a step. **On hold** means the assignment needs attention. A missing cut length still needs measurement. The drawing shows connections and cannot measure a route.
3. Switch players and check the second case independently. After editing an assignment or its return path, look for **Recheck**. Clear the old record and inspect the connection again. Use Wiring undo and redo to correct accidental entries.
4. Save the project to keep progress. **Save checklist** downloads a private HTML copy of all groups and firmware rows for offline use and printing. Keep the project backup too. The checklist cannot restore your project.

## Compare firmware settings

Open **Firmware** for the same player. Read the physical position, GPIO, planned action and reference action together. On the pinned Pico example, joystick Up goes to **physical pin 4**, which is **GP2**. The GP2040-CE setting to review is GPIO **2**. A return to GND has no input assignment.

Back up the active profile before editing it. In the controller's [Web Configurator](https://gp2040-ce.info/web-configurator/), open **Configuration → [GPIO Pin Mapping](https://gp2040-ce.info/web-configurator/gpio-pin-mapping/)**. Resolve reserved pins, repeated assignments and unfamiliar actions against the documentation for that firmware. A difference from the reference can be intentional. A manual board needs its own vendor map.

Check direction mode, opposite-direction handling and the host input mode. Repeat for the other stick. The worksheet cannot read the installed profile or flash the board. After inspection, use the [live tester](../testing/#live-tester) and the intended host to check actual behavior.

## Assemble and test

Disconnect USB while wiring. Mount the encoder on suitable insulated supports. Match quick-disconnect terminals to the switch tabs; crimp with a suitable tool. Label both ends of each input wire. Provide strain relief and route wires clear of moving parts. Inspect the wiring and check for unintended continuity before applying power.

Connect to a known compatible host and test each direction and button in its input tester. Check release, simultaneous presses, mapping, reboot and reconnect. If a control sticks, disconnect power and isolate that switch and its signal.

This guide is for low-voltage controller wiring only. Use certified external power supplies; do not open mains equipment or CRT displays.

More: [DigiKey switch terminology](https://forum.digikey.com/t/what-are-normally-open-and-normally-closed-switches/35388) and [Slagcoin historical wiring](https://www.slagcoin.com/joystick/pcb_wiring.html).
