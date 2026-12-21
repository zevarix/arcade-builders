# Extending the studio

Use the Controller 2D editor as the visual and interaction reference. Switch views in the existing desktop shell so builders keep their workspace, keyboard habits and current project. A mode supplies its tools, drawing and inspector content. Keep its dependencies behind the existing lazy entry point.

## Where changes belong

| Surface | Start here | What belongs to the workspace |
| --- | --- | --- |
| Shell, rail and status | `editor/desktop-layout.mts`, `editor/desktop.mts`, `desktop.css` | Tool availability and status content |
| Menus and choices | `editor/desktop-menu.mts`, `editor/select-menu.mts` | Named commands, values and disabled states |
| Inspector | `editor/desktop-dom.mts`, `editor/desktop-inspector.mts` | Panel fields, validation and activation effects |
| Canvas | `editor/viewport.mts`, `editor/studio-model.mts`, `editor/cabinet-studio.mts` | Projection, hit testing, geometry and domain edits |

Controller 2D and 3D share the dock. Cabinet mounts inside that dock and has its own toolbar, camera and field styles. Inspect those differences against Controller when extending a surface. Keep theme tokens separate from physical material colors. Scope feature styles to their content so loading a feature cannot restyle another feature's navigation.

## Inspector tabs

1. Mount a named `role="tablist"` with class `studio-tabs`. Give each button and panel a stable, unique ID. Use a visible label with a decorative glyph. Keep the label in a separate span if it changes.
2. Call `inspectorTabs` once with ordered keys, button and panel lookups, and an activation callback. Use the returned function to choose the initial section and for every programmatic transition. The helper links tabs and panels, updates visibility, and keeps a single tab in the focus order.
3. Keep effects such as opening the dock, scrolling to the top or comparing a mount in the callback. Programmatic activation leaves focus with the caller. Left and Right wrap in reading order. Home and End select the endpoints. Changing tabs must leave design history untouched.
4. Set the grid arrangement in the owning workspace when its tab count differs. Keep type, focus, hover, selection and spacing in the shared rules. Check the longest dynamic label and the narrowest dock.

## Regression check

Run `npm run build:editor` and then `node --test --test-name-pattern="shared inspector" cabinet.browser.test.mts`. Repeat with `TEST_BROWSER=firefox` and `TEST_BROWSER=webkit`. Extend that test when adding another inspector. Compare desktop and 320 px views in both themes, including return to Controller after loading Cabinet. Run the full repository checks before delivery.

Track further extraction and visual coverage in [#338](https://github.com/zevarix/arcade-builders/issues/338).
