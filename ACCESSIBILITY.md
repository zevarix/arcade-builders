# Accessibility

Arcade Builders aims to make controller planning and its handbook usable with keyboard, touch and assistive technology. Accessibility issues are welcome.

## Current approach

The editor uses native HTML controls, a measured SVG canvas, keyboard-accessible component selection and movement, 3D camera keyboard controls (listed under **Help → Keyboard shortcuts**), an inspector for exact dimensions, visible focus, reduced-motion support, non-color dashed selection cues in 2D and flat/underside 3D views, and light/dark appearance options. Existing Playwright checks run axe-core WCAG 2.2 AA rules across desktop and narrow layouts and exercise keyboard and mobile interactions. These checks are useful evidence, not a claim of full accessibility compliance.

When changing the interface, verify:

- Clear accessible names, focus order, visible focus and keyboard equivalents.
- Pointer and touch operation without requiring precise dragging as the only input.
- Text and control contrast in light and dark themes; information is not conveyed by color alone.
- Usable narrow layouts and zoomed text, and understandable errors and status updates.
- Respect for reduced-motion preferences and browser/platform assistive features.

[Issue #33](https://github.com/zevarix/arcade-builders/issues/33) records the expansion of automated browser checks. See [automated coverage and manual review](docs/QUALITY.md) for the checks that run today. Screen reader behavior, physical devices and contrast results marked incomplete still need manual review. We aim for WCAG 2.2 AA and have not completed a conformance audit.

## Screen reader check

The [Orca walkthrough](https://arcade.builders/docs/studio/workspace/#move-a-button-with-orca) covers 3D movement, an axis constraint, undo, drag cancellation, wiring terminal selection and return to Controller. Scripted keyboard and pointer input in an isolated Linux desktop exercised Orca 43.1 with Firefox ESR 153.9. The check used the reader’s speech output log and the focused accessible object. It does not cover speech intelligibility, physical touch hardware, other readers or a full manual audit.

## Reporting barriers

Describe one interaction from start to finish. For example, if closing a dialog loses keyboard focus, name the button that opened it, how you closed it, where focus landed and where you expected it to return. For touch, say whether you used a device or browser emulation and whether the next tap worked. Include the editor **Build** number if available.

Use the [accessibility issue form](https://github.com/zevarix/arcade-builders/issues/new?template=accessibility.yml) with the affected page or control, expected interaction, what actually happened, and browser/assistive technology where comfortable. Do not include disability or medical information; it is not necessary to reproduce a barrier.
