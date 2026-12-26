# Controller configurator study

[Issue #94](https://github.com/zevarix/arcade-builders/issues/94) asks how quickly someone can pick a part, change its finish, see the result and take the design away. **Start with the route to the color controls on narrow screens.** Blue already appears in the next sampled animation frame. At 320 and 390 pixels wide, its swatch starts below the inspector's visible area. A keyboard user crosses twelve tab stops to get there.

This study covers the existing Controller workspace. [Xbox Wire](https://news.xbox.com/en-us/2025/12/01/xbox-design-lab-how-to-build-controller-2025/) describes choosing finishes per part and comparing saved variations. [Xbox Design Lab](https://xboxdesignlab.xbox.com/en-us/configure/xbox-wireless-controller) has personal and community galleries. Those patterns suggested the tasks below. The measurements and screenshots are from Arcade Builders only.

## What a builder sees

Select Button 1 (LP) from **Controls** in the default 18 × 12 inch layout, in 2D Appearance. **Selected** opens at Name. At 1360 × 860, position, both diameters, face, rim and all ten swatches fit alongside the drawing.

![Desktop selection with the LP button outlined, Name focused, dimensions and all face swatches visible in the right inspector](configurator-study/select-1360.webp)

At 320 × 800 the drawing stays in view while the inspector scrolls independently. The first screen ends at the two diameters. Reaching Blue with Tab scrolls the inspector 215 CSS pixels on both narrow layouts. Activating it with Space keeps focus on Blue. The current swatch has an outline and an accessible name, but a touch user has to recognize the color by sight.

| At selection | After choosing Blue with the keyboard |
| --- | --- |
| ![Narrow layout with the selected LP button above its name, position and diameter fields](configurator-study/select-320.webp) | ![The same panel and selected LP button in blue with the inspector scrolled to the face and rim controls](configurator-study/color-320.webp) |

## Interaction measurements

Windows 11, Playwright Chromium 161.0.8219.4, local development build based on [91da6957](https://github.com/zevarix/arcade-builders/commit/91da6957062a336316ffa5cf9b0d483b809b0860) during the wiring campaign. Each context started fresh with touch enabled, reduced motion and device scale 1. Narrow viewports simulate layout and input on this PC. A physical phone, mobile browser chrome, an on-screen keyboard and human search time remain unmeasured.

| Viewport (CSS px) | Blue top at selection (px) | Scroll after tapping Blue (px) | Color handler (ms) | Click to next frame (ms) | Selection through Blue, keyboard (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1360 × 860 | 612.8 | 0 | 1.7–3.2 | 4.4–17.6 | 70.3–97.2 |
| 390 × 800 | 863.4 | 256 | 1.8–3.2 | 5.2–17.6 | 72.0–84.5 |
| 320 × 800 | 863.4 | 256 | 2.0–3.7 | 5.9–17.3 | 70.3–84.1 |

- **Color updates.** In each viewport, alternate Blue and Red nine times on Button 1, starting with Blue. Sample `performance.now()` around the swatch's `.click()` and again in the next `requestAnimationFrame` callback. The first interval includes synchronous event handling. The second includes the first. The callback runs before paint, so these ranges cannot establish display latency.
- **Touch.** Select Button 2 and tap the 24 × 24 Blue swatch. Playwright scrolls it into view before tapping. Record the Selected pane's scroll offset. The chosen button remains on screen at each width. Manual swipe counts vary with the gesture.
- **Keyboard.** Home in the component list selects the stick and sends focus to its Name input. Revisit Controls, focus the list and press Down to select Button 1. Tab through X, Y, outer and hole diameter, face, rim and six color choices. Space on Blue applied `#287cc6` to the selected SVG control in all 15 runs. The last column spans the Down key event to the first animation frame after Blue's click over five fresh runs per width. It includes automation overhead with no deliberate pauses. Count the twelve Tabs when judging effort.

## Naming, sharing and keeping alternatives

- **Title.** Tap the header title, type **Countertop test project** and Tab out. The input measured 340, 163 and 93 pixels wide in descending viewport order. At 320 the field had 83 pixels of inner width for 128 pixels of text. The abbreviated title was still fully editable. **Export → Save JSON** downloaded `arcade-countertop-test-project.json` with the full title and the blue button at all three widths.
- **Sharing.** Focus File, press Enter, then Down three times and Enter. Share design opened with the generated design fragment focused. Escape restored File. No link was sent. The existing [share dialog](../editor/share-dialog.mts) warns that anyone with the URL can read the design, and that a referenced local image needs to be relinked or included in a ZIP.
- **Export.** Tapping Export exposed seven choices, including an image, two PDF paths, a project archive and Save JSON. The flyout fit at 320 pixels wide. Save JSON also appears under File. Share design appears only under File. A builder looking for a portable copy must choose between a design link, editable JSON and an archive with assets.
- **Projects.** File → Projects opened a local library with room for 24 projects, named revisions and a separate autosaved working draft. This is a natural place to compare finishes. Browser storage still needs a portable backup.

## Proposed work in small steps

These are candidate follow-ups. Each can be checked independently without changing stored physical dimensions or creating another editor.

1. **Shorten the path to Appearance.** Add a compact Position / Appearance choice inside Selected. Keep position, outer diameter, hole, hardware and clearances together. Remember the chosen section while moving between components. At 320 and 390, one activation from the selected part should show the first color row with the selected circle visible. Verify that switching sections alone changes neither the drawing nor history. Recheck the behavior for compact auxiliaries in [#88](https://github.com/zevarix/arcade-builders/issues/88) and retain independent inspection from [#86](https://github.com/zevarix/arcade-builders/issues/86) and [#87](https://github.com/zevarix/arcade-builders/pull/87).
2. **Make swatches easier to identify.** Try touch targets at least 40 CSS pixels across, a visible color name with a selected mark and one keyboard entry into the palette. Use arrows to explore and Space to commit. Keep custom face and rim fields. Verify the selected part alone changes, Undo restores its finish, and all dimensions, openings and hardware references survive an export and reopen. Compare Tab counts and inspector scrolling at the same three sizes.
3. **Make the title and delivery choices clear.** Let a focused narrow title expand within the header or an editor dialog. Keep [#89](https://github.com/zevarix/arcade-builders/issues/89) title and filename behavior. Group the existing link, JSON and ZIP commands together under Export, with short scope and privacy descriptions. Keep drawing and print outputs together. Reuse the existing commands and test Escape, focus return, keyboard access and the referenced-image warning.
4. **Compare revisions locally.** Try two side-by-side previews in Projects, stacked at narrow widths, labeled with project and revision names. Derive thumbnails on demand from saved designs with a fallback for missing images. Keep a text list, preserve the draft until an explicit open or copy, and verify offline operation with network access blocked. Avoid another storage system, public uploads or account requirements.
