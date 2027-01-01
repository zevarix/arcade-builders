# Extending the studio

Use the Controller 2D editor as the visual and interaction reference. Switch views in the existing desktop shell so builders keep their workspace, keyboard habits and current project. A mode supplies its tools, drawing and inspector content. Keep its dependencies behind the existing lazy entry point.

## Where changes belong

| Surface                | Start here                                                                    | What belongs to the workspace                      |
| ---------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------- |
| Shell, rail and status | `editor/desktop-layout.mts`, `editor/desktop.mts`, `styles/desktop.css`       | Tool availability and status content               |
| Menus and choices      | `editor/desktop-menu.mts`, `editor/select-menu.mts`                           | Named commands, values and disabled states         |
| Inspector              | `editor/desktop-dom.mts`, `editor/desktop-inspector.mts`                      | Panel fields, validation and activation effects    |
| Canvas                 | `editor/viewport.mts`, `editor/studio-model.mts`, `editor/cabinet-studio.mts` | Projection, hit testing, geometry and domain edits |

## Workspace differences

| Surface                       | Controller 2D and 3D                                                                                                                             | Cabinet                                                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header and workspace selector | Shared title area, menus, theme and inspector controls. The selector opens the cabinet on demand.                                                | The cabinet title and File, Edit and Help commands apply to the current upright. Returning restores the panel and its selection.                      |
| Toolbar and rail              | The rail offers selection and component tools. From 3D, Measure returns to Appearance. The toolbar also exposes drawing zoom and snapping in 2D. | The rail stays hidden. Cabinet history and save operate on the upright. On narrow screens, the File and Edit menus keep these actions available.      |
| Viewport                      | A fitted drawing with rulers in 2D. In 3D, Navigate and Move separate camera gestures from control edits.                                        | Side, Front and Plan use the shell profile. The shared 3D camera sits above the drawing so the viewport must be measured after toggling it.           |
| Inspector and fields          | Five tabs share one row. Selection and tool changes can open a specific panel.                                                                   | Seven tabs normally use two rows. Short split layouts scroll the entire inspector. Measurements, missing values and validation belong to the cabinet. |
| Choices and dialogs           | Use the shared choice menu for commands, the select adapter for values and `showDialog` for the modal frame.                                     | Reuse the same helpers. Cabinet confirmations own their copy, cancellation and commit behavior.                                                       |
| Status and shortcuts          | The footer shows selection, units and dimensions. Dialogs and text fields keep their own editing commands.                                       | The same footer shows cabinet status and units. Save and history keys target the cabinet while this workspace is active.                              |

Keep theme tokens separate from physical material colors. Scope feature styles to their content so loading a feature cannot restyle another feature's navigation.

## Artwork workspace

Choose **Artwork** in the same selector. `editor/desktop.mts` loads `editor/art-studio.mts` on demand. That module supplies File, Edit and Help commands, the history toolbar, canvas, Faces, Layers, Print and Project tabs, and workspace-specific save status. Keep the controller and cabinet histories independent. An offline project import may stage its cabinet until the first visit to Cabinet.

- Derive physical contours and opening evidence in `editor/art-masks.mts`. Regenerate them from the latest design on entry. Changes to a crop or camera must leave build dimensions intact.
- Share `editor/art-render.mts` between the developed sheet, assembled preview and print output. Render preview blobs in the editor and full-resolution originals in the handoff. Keep camera state, guides and layer selection out of the printed ink.
- Validate projects before replacing the live workspace. Preserve existing Controller and Cabinet save formats. Keep originals in the source store, separate from artwork undo history. Use the Artwork project ZIP to transfer them with the build.
- Test both standalone and cabinet workflows, including unavailable faces and missing sources. Run the offline round trip in a fresh browser context. Check the separate on-demand budget in `scripts/asset-budget.mts`.

## Budget workspace

**Budget** reuses the project storage, menus, adjustable inspector and history controls. Keep the estimate separate from fabrication data. A change to the budget must never move, remove or rename a physical component.

- `editor/cost-items.mts` derives quantities from the current scope, including the actual dock positions and measured Artwork layout. Give new sources stable IDs. Keep unknown quantities explicit.
- `editor/cost-model.mts` validates optional budget data at the project boundary. It combines generated rows and manual entries with saved changes and marks stale overrides. The estimation code is shared by the studio, CSV and printable HTML.
- `editor/cost-studio.mts` loads the budget views and editing dialogs on demand. The active budget has its own undo history. Reopening a project clears that history.
- Keep local saves complete. Omit private budget fields by default from both workspace exports. Exercise both opt-in and shared project copies, including a fresh profile and offline recovery.

## Toolbar actions and drawing views

Use `iconAction` from `editor/desktop-dom.mts` to label an existing icon button. Keep the action, disabled state and any shortcut tooltip with its owner. Name the affected document when the same action can apply to different histories.

Mount `viewSwitcher` once per workspace with an empty container, accessible group name, ordered drawing keys and labels, and a callback. The first drawing is the initial **2D** destination. Reserve `2d` and `3d` for the dimension switches. Call the returned function with the accepted view during refresh, including after a fallback. A drawing and **2D** are pressed together. **3D** is pressed alone.

Keep busy checks, tool cleanup, redraw and camera state in the workspace. Scope lookups to the active group because both groups stay mounted after the first switch. Use the same shell for [wiring](https://github.com/zevarix/arcade-builders/issues/335) when that workspace is added.

### History and command menus

Pass the shell’s `historyToolbar` to a workspace when it mounts. Give it a group, the workspace’s existing Undo and Redo buttons and the workspace name. That keeps their icons, names and shortcut hints together. Set availability on the real buttons. Build Edit with `historyCommands` and use `command` for other menu entries that mirror a button, including Save. They consult the current disabled state each time the menu opens. Leave the menu focusable when every action is disabled so arrow keys and Escape still work.

## Status and recovery

Use `announce` with an existing status element, text or a document fragment, and the problem flag. Keep live regions mounted and name the affected workspace when the message could be ambiguous. Reserve the timed feedback area for brief action results. A storage failure needs a persistent message with a recovery action. The shell moves the same Controller save status below the toolbar on smaller screens and hides it in Cabinet. Clear the warning after a successful save. Space in short landscape layouts comes from scrolling the whole inspector, including the tabs.

## Inspector tabs

1. Mount a named `role="tablist"` with class `studio-tabs`. Give each button and panel a stable, unique ID. Use a visible label with a decorative glyph. Keep the label in a separate span if it changes.
2. Call `inspectorTabs` once with ordered keys, button and panel lookups, and an activation callback. Use the returned function to choose the initial section and for every programmatic transition. The helper links tabs and panels, updates visibility, and keeps a single tab in the focus order.
3. Keep effects such as opening the dock, scrolling to the top or comparing a mount in the callback. Programmatic activation leaves focus with the caller. Left and Right wrap in reading order. Home and End select the endpoints. Changing tabs must leave design history untouched.
4. Set the grid arrangement in the owning workspace when its tab count differs. Keep type, focus, hover, selection and spacing in the shared rules. Check the longest dynamic label and the narrowest dock.

## Inspector fields and dropdowns

Start with the helpers in `editor/desktop-dom.mts`. Keep dimensions in inches and handle validation, history, and redraw in the owning workspace.

- Use `fieldGrid` for a two-column group and `labeledField` for a native control. A narrow inspector may stack fields. Use the shared tab panel rules for typography, spacing, focus and colors. Limit local styles to special controls such as swatches and sliders.
- Call `decimalInput` once for each measurement input. It configures decimal entry and commits on Enter by blurring outside forms. Use the native change event and `readDecimal`. A partial entry returns `undefined`, an empty field returns `null`, and a numeric match to the displayed value retains the full stored number. Skip equivalent edits before invalidating dependent checks. Keep required, range and model validation local.
- Use `inspectorFields` for a set of optional measurements and notes backed by the same save and error handlers. Use raw values for degrees and kilograms. Pass the displayed text and scale to `readDecimal` for custom precision, including the six-place mount fields.
- Use `choiceField` with a stable field ID and typed value/label pairs. Keep the native select and its label. The studio supplies the popup and keyboard handling through `editor/select-menu.mts`. When an edit rebuilds a panel, restore focus to the equivalent field only if it held focus before the rebuild. Use the command menu for actions.

## Confirmation dialogs

Use `showConfirmation` from `editor/confirmation.mts` for a one-time decision with Cancel and one primary action. Mount a named dialog with its own explanation and any fields first. The helper uses the existing `showDialog` frame, focuses Cancel, and removes the dialog on close. Keep validation and the single edit inside the owning workspace. Validation may return false and leave the dialog open. Use the returned button to update the action label or disabled state.

Supply a visible fallback for keyboard focus when a change removes the original button. For asynchronous work, capture the initiating element before making its panel inert and pass it as `returnTo`. Leave focus alone when an action already moved it. Keep multi-action starters, editors with unsaved drafts and busy guards on their own workflow with the same dialog frame.

## Development showcase

After `npm ci`, run `npm start` and open [Studio controls](http://127.0.0.1:8080/dev/studio.html). With a custom port, use the same path on that server. Restart after changing TypeScript so the server uses the new build.

- Toggle Light and Dark. Compare the selected drawing, 2D and 3D buttons, then zoom and fit to check disabled icons.
- On Panel, try **Focus width**, correct the out-of-range value and enter a positive depth. Clear depth to see an unknown measurement. Try the long layout option at 320 px.
- Use the arrow keys between the inspector tabs. On Controls, edit the button label and check that the disabled diameter stays out of the tab order.
- Open **Reset sample**. Cancel should receive focus. Escape preserves the fields and returns focus to the opener. Confirming restores the sample errors and defaults.

The page reads the local editor markup for the checked DOM registry. It reuses the production controls and styles without starting the app or accessing browser storage. Add examples in `dev/studio.mts` with local state. Reserve `dev/studio.css` for arranging the examples. Keep the entire directory outside the publication list in `scripts/assemble-site.mts`. Both handbook builds check that boundary.

## Regression checks

Run `npm run build:editor` and then `node --test --test-name-pattern="shared inspector|shared view|shared fields|shared dropdown|shared confirmation|shared toolbar|shared status|studio showcase" tests/browser/browser.test.mts tests/browser/cabinet.browser.test.mts`. Repeat with `TEST_BROWSER=firefox` and `TEST_BROWSER=webkit`. Run the full repository checks before delivery.

The visual test compares actual screenshots of the 3D button in Controller and Cabinet within each browser. It checks that the button is unobscured, its text is painted and its fill changes with selection. It compares a centered crop so different toolbar padding and small font rendering differences are harmless. Extend the comparison when another workspace adopts these switches.

| Check                        | What to exercise                                                                                                                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wide and 320 px, both themes | Switch drawings, compare active and inactive controls and return to Controller after loading Cabinet. Check that selection and each workspace’s history survive.             |
| Short landscape at 568 × 320 | Scroll to a complete field, switch modes and verify Cancel is visible in Reset. Wait for the resize event before opening a keyboard menu.                                    |
| Keyboard and touch           | Traverse tabs and long choices. Check hidden panels, disabled actions, nested Escape, confirmation focus and undo.                                                           |
| Local data and loading       | Block storage in a fresh browser context. Check recovery and JSON export. Run the existing offline and project round-trip tests, then inspect both deployment asset reports. |

See [#338](https://github.com/zevarix/arcade-builders/issues/338) for the rollout and acceptance evidence.
