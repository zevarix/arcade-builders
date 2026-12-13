---
title: "Electronics and low-voltage wiring"
description: "Connect switches to a compatible encoder and test every input."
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

## Assemble and test

Disconnect USB while wiring. Mount the encoder on suitable insulated supports. Match quick-disconnect terminals to the switch tabs; crimp with a suitable tool. Label both ends of each input wire. Provide strain relief and route wires clear of moving parts. Inspect the wiring and check for unintended continuity before applying power.

Connect to a known compatible host and test each direction and button in its input tester. Check release, simultaneous presses, mapping, reboot and reconnect. If a control sticks, disconnect power and isolate that switch and its signal.

This guide is for low-voltage controller wiring only. Use certified external power supplies; do not open mains equipment or CRT displays.

More: [DigiKey switch terminology](https://forum.digikey.com/t/what-are-normally-open-and-normally-closed-switches/35388) and [Slagcoin historical wiring](https://www.slagcoin.com/joystick/pcb_wiring.html).
