---
title: "OpenStickCommunity hardware register"
description: "Provenance, lineage, licensing, revision discrepancies, and CAD-verified evidence for OpenStickCommunity/Hardware."
sidebar:
  order: 8
---

This register records the source qualification audit for [`OpenStickCommunity/Hardware`](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d) pinned to commit `99a8e6fda2ae79db1cd91e499074943843f38a6d` (reviewed December 21, 2026). It covers 26 hardware designs across 5 families (632 tracked files) and tracks GP2040-CE firmware separately.

> **Not legal advice.** License findings record what the upstream sources state and where upstream and downstream statements conflict. Physical fit, printability, and electrical assembly have not been physically tested in this pass; open contradictions are tracked in [#250](https://github.com/zevarix/arcade-builders/issues/250) and physical verification trials in [#224](https://github.com/zevarix/arcade-builders/issues/224).

## Pin, scope, and evidence boundaries

| Field | Value |
| --- | --- |
| Hardware repository | [`OpenStickCommunity/Hardware`](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d) (GitHub reports no repository-level `LICENSE` file) |
| Pinned commit | [`99a8e6fda2ae79db1cd91e499074943843f38a6d`](https://github.com/OpenStickCommunity/Hardware/commit/99a8e6fda2ae79db1cd91e499074943843f38a6d) (2026-09-20) |
| Firmware repository (tracked separately) | [`OpenStickCommunity/GP2040-CE`](https://github.com/OpenStickCommunity/GP2040-CE/tree/9b20e3059fbb6e792ffac7ae1678c29fde9b32b7) at commit `9b20e3059fbb6e792ffac7ae1678c29fde9b32b7` (MIT license, © 2024 OpenStickCommunity, © 2021 Jason Skuby; separate from hardware licenses) |
| Scope | 26 designs (632 files) across 5 families + root [`README.md`](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/README.md) |
| Units & file formats | STEP files declare millimetres (`.MILLI.,.METRE.`); 3MF files declare `unit="millimeter"`; DXF files declare `$INSUNITS=4` (mm); binary STL files are unitless with bounding boxes consistent with mm; EasyEDA Standard JSON (`docType=3`) uses 10 mil (0.254 mm) canvas units converted to mm. |

Every dimensional value carried from this register into [reference layouts](../layouts/) or [hardware profiles](../hardware-profiles/) is tagged by provenance:

- **`documented`**: explicitly stated in a design's README, BOM, or CPL at the pinned commit.
- **`cad-derived`**: extracted deterministically from EasyEDA PCB JSON, Gerber/Excellon drill files, DXF, STL, or STEP geometry at the pinned commit.
- **`estimate`**: arithmetic bound computed from CAD geometry (for example, geometric thread-engagement ceiling on OSB nuts), not a manufacturer or author specification.
- **`unknown`**: not established by upstream documentation or CAD; left unresolved rather than invented (such as OSB panel cutout tolerance, panel thickness limits, FDM print shrinkage, and SiTong cap height/diameter).

## Disposition summary (26 designs)

Dispositions used across this register:

- **Qualified for implementation (19)** — clear provenance and engineering files suitable for studio presets or CAD-derived profiles, subject to the noted attribution and verification conditions.
- **Reference only (3)**: Retained as upstream context or downstream reference (`#312` / `#315` / `#316`), not qualified as a primary implementation source.
- **Further evidence / licensing clarification required (4)** — linked for provenance only pending resolution of upstream licensing conflicts, missing upstream licenses, or unresolved revision identity.

### Family 1 — Open Stick Modular enclosures and predecessor

All Family 1 designs are authored by TheTrain with README-only CC BY 4.0 notices (no `LICENSE` file). None declares a version number; embedded STEP/3MF timestamps are the only revision markers.

| ID | Design & pinned folder | Lineage & revision evidence | Formats | License & attribution notes | Disposition |
| --- | --- | --- | --- | --- | --- |
| 1a | [Open Stick Modular (OSM)](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/Open%20Stick%20Modular%20%28OSM%29) | TheTrain; continuation of Open Stick Case. No version; STEP timestamps `2024-06-15`–`2025-04-04`. | 41 STL, 41 STEP, 1 3MF, 2 DXF, 2 MD | CC BY 4.0 © 2024 TheTrain (no commercial-listing clause). Dash n'Mash credit appears only in Community README. Sanwa JLF only (JLX untested). | **Qualified for implementation** |
| 1b | [Open Stick Modular - Mini (OSM-Mini)](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/Open%20Stick%20Modular%20-%20Mini%20%28OSM-Mini%29) | TheTrain; reuses OSM JLF brackets byte-for-byte. No version; STEP `2024-06-09`. | 25 STL, 26 STEP, 1 3MF, 1 DXF, 2 MD | CC BY 4.0 © 2024 TheTrain. **Community Submissions subfolder is linked-only** (no license block; unnamed file authors). | **Qualified for implementation** (main only) |
| 1c | [Open Stick Modular - Slim (OSM-Slim)](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/Open%20Stick%20Modular%20-%20Slim%20%28OSM-Slim%29) | TheTrain; stickless, hand-soldered, RP2040 SuperMini. No version; STEP `2025-03-07`. | 9 STL, 10 STEP, 1 3MF, 1 MD | CC BY 4.0 © 2025 TheTrain + commercial-listing condition (`x.com/thetrain24`). Self-referential "Based on" line; promised caps absent. | **Qualified for implementation** |
| 1d | [Open Stick Astro (OSASTRO)](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/Open%20Stick%20Astro%20%28OSASTRO%29) | TheTrain; based on OSM-Slim. No version; STEP `2025-05-18`. README notes photos are a prior revision. | 6 STL, 1 STEP, 1 3MF, 1 MD | CC BY 4.0 © 2025 TheTrain + commercial-listing condition. Depends on OSBMX v2 + Sanwa JLF. | **Qualified for implementation** |
| 1e | [Open Stick Mini](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/Open%20Stick%20Mini) | TheTrain; newer distinct design from 1b (README image alt mistakenly calls it `OSM-Mini`). STEP `2025-07-07`, 3MF `2025-07-08`. | 5 STL, 1 STEP, 1 3MF, 1 MD | CC BY 4.0 © 2025 TheTrain + commercial-listing condition. | **Qualified for implementation** |
| 1f | [Fightstick Case](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/Fightstick%20Case) | Predecessor by TheTrain; "Based on Dash n'Mash" (Twitter lead only). 3MF title `Neo Geo Case v18`; README marked WIP. | 17 STL, 2 STEP, 7 3MF, 4 MD | CC BY 4.0 © 2023 TheTrain; upstream Dash n'Mash license not evidenced. Sub-items: Snug Neutrik remix (**Reference only**); Fightstick XL (**Further evidence** — Lucipher vs TheTrain copyright conflict). | **Reference only** |

### Family 2 — Flatbox Rev 5 variants and upstream lineage

Both Flatbox Rev 5 folders carry the most serious licensing conflict in the repository and are held as **Further evidence / licensing clarification required** for redistribution, while their CAD-verified geometry is documented for reference.

| ID | Design & pinned folder | Lineage & revision evidence | Formats | License & attribution notes | Disposition |
| --- | --- | --- | --- | --- | --- |
| 2a | [Flatbox Rev 5 RGB v2.0](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Controllers/Flatbox%20Rev%205%20RGB) | Remix of Jfedor Flatbox Rev 5; Basic bottom case & button STLs byte-identical to SGFDevices Bridget (`v1` vintage). Gerber `2023-07-07` (EasyEDA 6.5.29). | 1 JSON, 2 CSV, 2 ZIP, 3 DXF, 2 PSD, 5 3MF, 13 STL, 4 MD | README declares CC BY 4.0 © 2023 TheTrain, conflicting with Jfedor upstream PCB **CC BY-SA 4.0** (ShareAlike) and missing SGFDevices/b1nc **MIT** notices. | **Further evidence / licensing clarification required** |
| 2b | [Flatbox Rev 5 Passthrough](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Controllers/Flatbox%20Rev%205%20Passthrough) | Remix of Jfedor Rev 5; case is a modified `pett-j/Flatbox-Remix` (`Flatbox-rev5-case-remix v4.step`); buttons from SGFDevices. Unversioned; Gerber `2024-06-15` (EasyEDA 6.5.42). | 1 JSON, 2 CSV, 1 ZIP, 1 STEP, 5 STL, 1 MD | Same CC BY-SA 4.0 / MIT conflicts as 2a, **plus** `pett-j/Flatbox-Remix` carries **no license at all**. | **Further evidence / licensing clarification required** |

### Family 3 — Open_Core0 variants

All three variants share a `250.00 × 131.00 mm` FR-4 PCB outline (`1.6 mm` 2-layer) and byte-identical bottom-plate Gerber/JSON and bottom-foam DXF files.

| ID | Design & pinned folder | Lineage & revision evidence | Formats | License & attribution notes | Disposition |
| --- | --- | --- | --- | --- | --- |
| 3a | [Open_Core0 v2.0](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Controllers/Open_Core0) | Original by TheTrain (credits FeralAI/PFB/GP2040-CE). Revision `v2.0`; Gerber `2023-11-06` (EasyEDA 6.5.38). No STEP. | 2 JSON, 2 CSV, 2 ZIP, 3 DXF, 2 PDF, 4 STL, 2 MD | CC BY 4.0 © 2023 TheTrain. Vendor resources README cites RP2040 Advanced & co-copyright `TheTrain and n-i-x` (#250). | **Qualified for implementation** |
| 3b | [Open_Core0 WASD v2.0](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Controllers/Open_Core0%20WASD) | Derivative of 3a by TheTrain; 13 Choc switches (angled 1U WASD + 2U stabilized thumb). Revision `v2.0`; Gerber `2024-01-25` (EasyEDA 6.5.39). No STEP. | 2 JSON, 2 CSV, 2 ZIP, 3 DXF, 2 PDF, 5 STL, 1 3MF, 2 MD | CC BY 4.0 © 2023 TheTrain; same Vendor resources note as 3a. | **Qualified for implementation** |
| 3c | [Open_Core0 MIXUP](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Controllers/Open_Core0%20MIXUP) | Derivative of 3b (`-20°` 1U WASD + 9 round 24/30 mm Sega P2 action/thumb). Unversioned (history `v1.0`); Gerber `2025-05-04` (EasyEDA 6.5.50). Only variant with STEP. | 2 JSON, 2 CSV, 2 ZIP, 2 DXF, 2 STL, 1 STEP, 1 MD | CC BY 4.0 © 2025 TheTrain **+ commercial-listing condition** (`x.com/thetrain24`). | **Qualified for implementation** |

### Family 4 — Printable OSB button families

All v2 OSB READMEs carry CC BY 4.0 © 2025 TheTrain plus the commercial-listing condition (`x.com/thetrain24`). No 3MF or STEP file contains embedded license metadata.

| ID | Design & pinned folder | Lineage & revision evidence | Formats | License & attribution notes | Disposition |
| --- | --- | --- | --- | --- | --- |
| 4a | [OSBMX v2](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/OSBMX%20v2) | Original v2 MX-switch screw-in button by TheTrain. Product `v2` / PCB `v2.0` / history `v1.0`. | 12 STL, 12 STEP, 1 3MF, 1 ZIP, 1 JSON, 1 MD | CC BY 4.0 © 2025 TheTrain + commercial-listing condition. Undocumented Thin Nut STLs present. | **Qualified for implementation** |
| 4b | [OSBMX v2 - SiTong Edition](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/OSBMX%20v2/Community%20submissions/OSBMX%20v2%20-%20SiTong%20Edition) | Remix of OSBMX v2 (root README mistakenly says OSBLP v2). Revision `v2.0 SiTong`. | 6 STL, 2 STEP, 1 3MF, 1 MD | CC BY 4.0 © 2025 TheTrain + commercial-listing condition. README mixes LP/MX switch specs and Plunger vs Ring (#250). | **Further evidence / licensing clarification required** |
| 4c | [OSBLP v2](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/OSBLP%20v2) | Derivative of OSBMX v2 for Kailh Choc v2 LP switches. Revision `v2.0`. | 12 STL, 2 STEP, 1 3MF, 1 ZIP, 1 JSON, 1 MD | CC BY 4.0 © 2025 TheTrain + commercial-listing condition. Same `12.2 mm` body depth below seat as OSBMX v2. | **Qualified for implementation** |
| 4d | [OSBLP v2 - SiTong Edition](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/OSBLP%20v2/Community%20submissions/OSBLP%20v2%20-%20SiTong%20Edition) | Remix of OSBLP v2 with lowered `2.3 mm` rim for purchased SiTong caps. Revision `v2.0 SiTong`. | 6 STL, 2 STEP, 1 3MF, 1 MD | CC BY 4.0 © 2025 TheTrain + commercial-listing condition. SiTong cap dimensions unknown; README lists Plunger instead of Ring. | **Reference only** |
| 4e | [OSBHE v2](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/OSBHE%20v2) | Remix of OSBMX v2 for Hall-effect switches (`16.2 mm` body depth below seat + 3-pin JST header). Revision `v1.0`. | 12 STL, 2 STEP, 1 3MF, 2 CSV, 1 ZIP, 1 JSON, 1 MD | CC BY 4.0 © 2025 TheTrain + commercial-listing condition. Separate HE mux board outside scope; firmware note lags main branch. | **Reference only** |
| 4f | [OSB Plug](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/OSB%20Plug) | Original 24/30 mm hole plug by TheTrain. Revision `v1.0`. | 4 STL, 2 STEP, 1 3MF, 1 MD | CC BY 4.0 © 2025 TheTrain + commercial-listing condition. | **Qualified for implementation** |
| 4g | [OSB Analog Stick](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/OSB%20Analog%20Stick) | Original analog module housing by TheTrain (STEP internal name `OSBMX v2 v33.step`). Revision `v1.0`. | 6 STL, 1 STEP, 1 3MF, 1 ZIP, 1 JSON, 1 MD | CC BY 4.0 © 2025 TheTrain + commercial-listing condition. Analog module datasheet missing (#224). | **Qualified for implementation** |
| 4h | [Legacy OSBMX v1](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/OSBMX%20v2/Legacy%20-%20OSBMX%20v1) | TheTrain + Rana Labs; based on `rana-sylvatica/OFOF1` (**GPL-3.0**). Revision `v6.0 (current)`. | 16 STL, 5 ZIP, 3 JSON, 2 CSV, 1 MD | **Dual CC BY 4.0 + MIT** text in README alongside **GPL-3.0** upstream; Experimental Designs subfolder unlicensed. Linked only. | **Further evidence / licensing clarification required** |

### Family 5 — RP2040 breakout boards

All 14 READMEs declare CC BY 4.0 (no `LICENSE` file) and expressly permit commercial manufacture and sale. Upstream `FeralAI/PicoFightingBoard` has no license file.

| ID | Design & pinned folder | Lineage & revision evidence | Formats | License & attribution notes | Disposition |
| --- | --- | --- | --- | --- | --- |
| 5a | [RP2040 Advanced - Passthrough](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board%20-%20Passthrough) | Derived from 5b (based on PFB). Revision `v5.6E PT` (files named `Version 5.6 - PT`). `96.30 × 45.31 mm`. | 8 CSV, 4 ZIP, 4 JSON, 4 PDF, 1 STEP, 1 AFDESIGN, 4 MD | CC BY 4.0 © 2024 TheTrain (n-i-x omitted); PFB upstream unlicensed. | **Qualified for implementation** |
| 5b | [RP2040 Advanced (non-PT)](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Advanced%20Breakout%20Board/RP2040%20Advanced%20Breakout%20Board) | Original in family (TheTrain + n-i-x, based on PFB). Current files **`v5.3E`** (root README stale at `v5.2E`). `96.30 × 45.31 mm`. | 9 JSON, 6 CSV, 3 ZIP, 2 PDF, 1 SVG, 2 MD | CC BY 4.0 © 2023 TheTrain and n-i-x; cleanest Family 5 end-to-end target. | **Qualified for implementation** |
| 5c | [RP2040 Basic - Passthrough](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Basic%20Breakout%20Board/RP2040%20Basic%20Breakout%20Board%20-%20Passthrough) | Derived from Advanced. Revision `v5.4E PT`. `96.30 × 45.31 mm`. | 2 CSV, 1 ZIP, 1 JSON, 1 PDF, 2 MD | CC BY 4.0 © 2023 TheTrain (n-i-x omitted); README BOM/CPL names say `v5.3E`. | **Qualified for implementation** |
| 5d | [RP2040 Basic (non-PT)](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Basic%20Breakout%20Board/RP2040%20Basic%20Breakout%20Board) | Derived from Advanced. Revision `v5.4E` (PCB JSON filename says `v5.3E`, typo `Baisc`). `96.30 × 45.31 mm`. | 2 CSV, 1 ZIP, 1 JSON, 1 PDF, 2 MD | CC BY 4.0 © 2023 TheTrain (n-i-x omitted); README names none of its three files accurately. | **Qualified for implementation** |
| 5e | [RP2040 Mini - Passthrough](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board%20-%20Passthrough) | Derived from Advanced PT. Revision `v7.5E PT` (PCB JSON internal text says `Version 7.0E - PT`). `55.00 × 24.00 mm`. | 2 CSV, 1 STEP, 1 ZIP, 1 JSON, 1 MD | CC BY 4.0 © 2023 TheTrain; README markdown links broken. | **Qualified for implementation** |
| 5f | [RP2040 Mini (non-PT)](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Mini%20Breakout%20Board/RP2040%20Mini%20Breakout%20Board) | Derived from Advanced. The [7.0E file check](../../build/board-mounting/#check-the-70e-file-without-passthrough) on December 26, 2026 matched the board history, PCB, plated drill file and assembly data. The root index label 7.3E remains unverified. `55.00 × 24.00 mm`. | 2 STL, 2 CSV, 1 ZIP, 1 JSON, 2 MD | CC BY 4.0 © 2023 TheTrain (credits n-i-x). README body also mentions Basic. | **Qualified for implementation** (7.0E bare board only) |
| 5g | [RP2040 Quick Solder](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Boards/RP2040%20Quick%20Solder%20Breakout%20Board) | TheTrain; two `v1.0` variants (SuperMini and Waveshare RP2040-Zero). `96.30 × 45.31 mm`. | 2 ZIP, 2 JSON, 2 STEP-like variant files, 1 MD | CC BY 4.0 © 2024 TheTrain; no BOM/CPL by design. | **Qualified for implementation** |

## Upstream and third-party license evidence

| Upstream repository | Immutable commit / ref | License evidence | Referenced by |
| --- | --- | --- | --- |
| [`jfedor2/flatbox`](https://github.com/jfedor2/flatbox/tree/c940638f17e41e4c450fd5f375bf3487612c18f3/hardware-rev5) | `c940638f17e41e4c450fd5f375bf3487612c18f3` | `hardware-rev5/README.md`: **"PCB design licensed under CC BY-SA 4.0"**; no license statement on 3D-printed/CNC cases or button caps; no repo-level `LICENSE`. | 2a, 2b |
| [`daprice/keyswitches.pretty`](https://github.com/daprice/keyswitches.pretty/tree/49083b8f0d1c8a68a1b5c4ac9bc81b3870e9aa68) | `49083b8f0d1c8a68a1b5c4ac9bc81b3870e9aa68` | `LICENSE.md`: **CC BY-SA 4.0** | via Jfedor PCB |
| [`sgfdevices/Bridget`](https://github.com/sgfdevices/Bridget/tree/2fdb98085e68951508880b7ed2d129c1720063ec) | `2fdb98085e68951508880b7ed2d129c1720063ec` | `LICENSE`: **MIT**, Copyright (c) 2023 sgfdevices (notice must be retained in copies). Buttons derived from b1nc *Egg On Rice* (MIT). | 2a, 2b (buttons, Basic bottom case) |
| [`pett-j/Flatbox-Remix`](https://github.com/pett-j/Flatbox-Remix/tree/8e3606e7076cfb32d8032aed0cea07cd66a7a063) | `8e3606e7076cfb32d8032aed0cea07cd66a7a063` | **No license file and no license text in README.** | 2b case |
| [`TheTrainGoes/flatbox-rev5-rgb`](https://github.com/TheTrainGoes/flatbox-rev5-rgb/tree/1107b93cfc74916015653193f9838121b3b9b83b) | `1107b93cfc74916015653193f9838121b3b9b83b` | No license; holds v1 predecessor files (16+ blobs byte-identical to OSC 2a). | 2a lineage |
| [`OpenStickCommunity/GP2040-CE`](https://github.com/OpenStickCommunity/GP2040-CE/tree/9b20e3059fbb6e792ffac7ae1678c29fde9b32b7) | `9b20e3059fbb6e792ffac7ae1678c29fde9b32b7` | **MIT** (firmware only; tracked separately from hardware). Contains board configs for Flatbox Rev 5 RGB/PT, Open_Core0/WASD/MIXUP, RP2040 Advanced/Mini. | Firmware only |
| [`FeralAI/PicoFightingBoard`](https://github.com/FeralAI/PicoFightingBoard/tree/80e36c2fc75f404e7fadcefbf48f03990ef2d2c8) | `80e36c2fc75f404e7fadcefbf48f03990ef2d2c8` | **No `LICENSE` file and no license text in README.** | 5a–5g, credited in 3a–3c |
| [`rana-sylvatica/OFOF1`](https://github.com/rana-sylvatica/OFOF1/tree/7796506a3af8c8e1bbd908fec6751be61fb80eab) | `7796506a3af8c8e1bbd908fec6751be61fb80eab` | `LICENSE`: **GPL-3.0** | 4h |

## End-to-end verification walkthroughs

"Verified" below means file existence, hash integrity, units, and cross-file numeric geometry consistency at commit `99a8e6f` — **not** physical fit or manufacturing qualification.

### Original design: Open_Core0 v2.0 and OSBMX v2

- **Open_Core0 v2.0** ([folder](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Controllers/Open_Core0)):
  - EasyEDA PCB JSON (`147` components, 0 duplicate designators) matches BOM (`146` designators) and CPL (`147` rows) with only `NONE1` (0.96" OLED module) excluded from BOM — exactly as documented.
  - PCB outline (`250.00 × 131.00 mm`) matches Gerber `GKO` (`250.00 × 131.00 mm`) and README (`250 mm × 131 mm`). All 12 Choc switch centers agree within `0.0006 mm` (Gerber), `0.0033 mm` (CPL), and `0.0037 mm` (Top Plexi & Art DXF).
  - *Discrepancies logged:* README cites non-existent filenames (`Gerber_Open_Core0 v2.0.zip`, `BOM - Open_Core0 v2.0E.csv`), `K1–K4` have concentric `Ø4.9 + Ø5.0 mm` stacked center vias, and `P2` merges into an adjacent pocket in `Top insert.stl` / `Main frame - Top.stl`.
- **OSBMX v2** ([folder](https://github.com/OpenStickCommunity/Hardware/tree/99a8e6fda2ae79db1cd91e499074943843f38a6d/3D%20Prints/OSBMX%20v2)):
  - STEP/STL geometry establishes `Z = 8.600 mm` as the flange seat plane across all OSB v2 families, yielding `28.00 / 34.00 mm` Ring OD, `3.00 mm` rim height, `6.50 mm` cap height above seat, `12.20 mm` body depth below seat, and `Ø22.00 mm` (`1.6 mm` thick) PCB matching EasyEDA JSON and Gerber `GKO`.
  - *Discrepancies logged:* undocumented `Thin Nut` STLs (`Ø28.00 / Ø33.50 mm` vs Standard Nut `Ø29.56 / Ø34.76 mm`), no documented panel cutout tolerance or panel thickness limits (`unknown`).

### Derivative design: Flatbox Rev 5 RGB v2.0 and Passthrough vs Jfedor KiCad

- Compared [`PCB - Flatbox Rev 5 RGB v2.0.json`](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Controllers/Flatbox%20Rev%205%20RGB/Source%20Files/PCB%20-%20Flatbox%20Rev%205%20RGB%20v2.0.json) and [`PCB - Flatbox Rev 5 Passthrough.json`](https://github.com/OpenStickCommunity/Hardware/blob/99a8e6fda2ae79db1cd91e499074943843f38a6d/Boards/GP2040-CE%20Official%20Controllers/Flatbox%20Rev%205%20Passthrough/Source%20Files/PCB%20-%20Flatbox%20Rev%205%20Passthrough.json) directly against upstream Jfedor `Flatbox-rev5.kicad_pcb` (`c940638`):
  - **Board outline:** `210.00 × 120.00 mm` in Jfedor KiCad, both OSC PCB JSONs, and both OSC Gerbers (`max Δ = 0.0006 mm`).
  - **12 Choc switch positions:** X matches Jfedor KiCad within `0.00 mm` at `0.01 mm` resolution; Y differs by a constant `5.95 mm` footprint pin-origin offset across all 12 switches (0.0000 mm difference between RGB and Passthrough).
  - **6 auxiliary tact switches:** identical `10 / 10 / 13 / 10 / 10 mm` horizontal pitch.
  - **BOM ↔ CPL ↔ PCB:** 65/65/65 (RGB) and 7/7/7 (Passthrough), 0 designator mismatches.
  - **Shared binary assets:** `Small Button.stl` (`Ø22.80 mm`) and `Large Button.stl` (`Ø28.50 mm`) are byte-identical to `sgfdevices/Bridget` v1-stem STLs (MIT); Basic bottom case is byte-identical to Bridget `btm.stl`.
  - **Conclusion:** Although traces were redrawn in EasyEDA, the board outline and component placement reproduce Jfedor's CC BY-SA 4.0 layout identically, leaving the CC BY 4.0 relicensing conflict unresolved for [#250](https://github.com/zevarix/arcade-builders/issues/250).

## Revision discrepancies and open tracking

### Revision / filename mismatches

- **Root README vs files:** RP2040 Advanced non-PT root says `v5.2E` vs current files `v5.3E`; RP2040 Mini non-PT root says `v7.3E` vs all files `v7.0E` (zero `7.3E` files exist).
- **Internal vs filename mismatches:** RP2040 Mini PT files say `v7.5E - PT` while PCB JSON reads `Version 7.0E - PT`; RP2040 Basic non-PT JSON file says `v5.3E` (`Baisc` typo) while internal text reads `5.4E`; Open_Core0 MIXUP PCB silkscreen still reads `Open_Core0 WASD v2.0E-PT`.
- **README ordering instructions:** Open_Core0, Open_Core0 WASD, Open_Core0 MIXUP, and 5 of 7 RP2040 breakout READMEs cite BOM, CPL, or Gerber filenames that do not match the actual tracked files.
- **Mixed vintages:** Flatbox Rev 5 RGB PCB is `v2.0` while case/button 3MFs carry `v1` titles; Family 1 enclosures carry no version strings at all (cite commit + blob SHA-256).

### Contradictions routed to #250

- **Licensing & attribution:** Flatbox Rev 5 CC BY 4.0 vs Jfedor CC BY-SA 4.0 + missing SGFDevices/b1nc MIT notices + unlicensed `pett-j/Flatbox-Remix`; Legacy OSBMX v1 dual CC BY/MIT vs OFOF1 GPL-3.0; `FeralAI/PicoFightingBoard` missing license; `Open_Core0` / `WASD` Vendor resources co-copyright (`TheTrain and n-i-x`) vs main README; `RP2040` n-i-x omissions; `Fightstick XL` Lucipher vs TheTrain copyright; `OSM-Mini` Community Submissions missing license.
- **Documentation & CAD mismatches:** Flatbox BOM tact switch (`KH-6X6X9H-TJ`) vs README `6x6x8` / `6x6x7`; `Open_Core0 MIXUP` README bottom plate `256 × 134.41 mm` vs Gerber `250.00 × 131.00 mm`; `Open_Core0 MIXUP` Top Plexi DXF X-mirrored (`flipX`) and mixed aux holes (`Ø4.50` vs `Ø5.00 mm`); `OSBMX v2 - SiTong` README copy-pasting LP switch/socket text; `OSBLP v2 - SiTong` listing Plunger instead of Ring; `OSBHE v2` `PS2.00mm` typo vs JST `B3B-PH-K-S`.

### Physical verification gaps routed to #224

- Author "tested / known good" claims lack test logs in the repository.
- **Enclosures (Family 1):** undocumented panel-hole diameters on OSM, OSM-Mini, and Open Stick Mini; Sanwa JLX fit untested; STL printability and filament mass unmeasured.
- **Controllers (Families 2–3):** Flatbox tact-switch height, hot-swap case thickness, and cap fit (`Ø24.0` vs `Ø25.5 mm` Larger holes plate); Open_Core0 OLED header clearance under plexi, 2U stabilizer fit, and JLCPCB USB-passthrough cutout tolerance.
- **OSB buttons (Family 4):** FDM print shrinkage, actual panel cutout clearance (`Ø23.98 / Ø30.00 mm` thread crest in `24 / 30 mm` holes), usable min/max panel thickness, nut-to-body thread pitch fit (`1.00 mm` external vs `~2.0 mm` internal scan), underside terminal/cable bend depth, and SiTong cap dimensions.

See also [research sources and attribution](../sources/), [reference layout geometry](../layouts/#openstickcommunity-pcb-controller-layouts), [hardware profiles](../hardware-profiles/), [groups and layout presets](../../studio/groups-and-layouts/), and [components and positioning](../../studio/components/).
