---
title: "Workspace and canvas"
description: "Edit a control panel, rotate it in 3D and check lid travel on a matching enclosure."
sidebar:
  order: 1
---

The studio is the working surface where you design the controller's top panel. It is not a photo editor: each control has an identity, physical dimensions and measured coordinates.

## Desktop workspace

The [studio](../../../) opens in **3D**. Click or tap a control to inspect it. Drag to turn the panel. It loads your local draft when one is available. Otherwise, it starts with the six-button fight stick.

- Choose a control on the canvas to show its position, size, colors and hardware in **Selected**. Editing X or Y moves the whole station when the control belongs to a group. **Controls** also lets you find a part by name.
- Drag the divider or focus it and press <kbd>←</kbd> or <kbd>→</kbd> to resize the inspector. Double-click to restore its width. On narrow screens, the inspector moves below the canvas. Turn a phone sideways to put the inspector beside the drawing when there is room. On a short screen, swipe the 3D camera controls sideways to reach zoom and reset. Swipe the toolbar horizontally or choose **Show more tools** at the right edge. At the end, the arrow points back to the start.
- Toggle **Rulers & center guides** to see the scale along the top and left panel edges. Overall width and depth sit outside the ticks. The scale follows the selected units. When you zoom or pan, each ruler stays with its panel edge. If an edge moves off screen, pan back to it or choose **Fit panel** to see both rulers again.
- Press <kbd>M</kbd> or choose **Measure**, then choose two points. A control snaps the measurement to its center. A third point starts a new measurement. Press <kbd>V</kbd> or <kbd>Esc</kbd> to return to selection. Rulers and measurements stay out of saved designs and exports.
- **File** contains projects, import, save, share and the enclosure planner. Use **Export** to download drawings or build plans. Open the planning notes in the status bar to read geometry warnings and hardware limitations before drilling.

To add several controls, open **Controls** and choose each part in turn. The panel stays open between placements. New parts follow **Snap** and avoid the existing planning footprints. Check the underside of each part against real hardware before drilling.

## History and saving

**Edit → Undo** and **Edit → Redo** affect only the current workspace. Use this menu when the toolbar buttons are out of view. On a short screen, scroll the inspector to reach its tabs and fields.

Use **Browse cabinets** beside the workspace selector to start from a preset. Choose **Add to comparison** on up to three models. **Use cabinet** opens a copy and leaves your separate controller intact. On a small screen, **Tools** keeps Save, Undo and Redo within reach. It also provides Artwork tools such as Move, Budget scope choices and Wiring views.

After you save a cabinet and reload, look for **Resume** with the cabinet name and local revision in Controller’s **Selected** tab. You can also choose **Cabinet** in the workspace selector. Open **Review → Workshop Ready** for pre-cut checks. Closing the workshop returns to the same review. For another device, take both the cabinet JSON and its matching workshop JSON.

**File → Projects** manages controller revisions. **File → Project Studio** prepares a whole-build ZIP with your choice of private details. Check [what each file contains](../saving-and-exporting/) before sharing.

If Controller reports **Not saved**, choose **File → Save JSON** before leaving the page. For a project with local artwork, also save a ZIP archive to include its images. The warning stays until a later edit saves successfully. In Cabinet, if browser storage is unavailable, **Save cabinet** is disabled. Choose **File → Export cabinet JSON** to keep your changes.

## Closing dialogs

Use the **×** in the upper-right corner or press <kbd>Esc</kbd> to dismiss a dialog. The title and **×** stay in view while you scroll. You can still use the buttons at the bottom. Closing a dialog does not apply a pending edit. If the enclosure planner asks about unsaved changes, choose **Cancel** to keep editing.

When you reset a Controller design or confirm a Cabinet replacement, **Cancel** has focus first. Closing the prompt keeps your undo and redo history. If a dropdown is open, the first <kbd>Esc</kbd> closes the dropdown. After a confirmation removes the button you used, focus returns to the active inspector tab.

## The interface

- **2D** returns to your last flat view, starting with **Appearance**. On a phone, tap **2D** to reveal the drawing choices. Choose **Hole centers** or **Underside** to check the drawing. Set snapping and toggle the reference grid in 2D. Choose **3D** to rotate the panel again.
- Choose **Cabinet** in the toolbar to [shape an upright](../../cabinet/planning/). Choose **Surfaces** to add faces and finishes, or **Use current controller** in the cabinet inspector to seat a copy of the panel. Switch back to **Controller** to continue editing it. The workspace menu and the units menu in the status bar mark the current choice. Use the arrow keys and Enter to switch or Escape to cancel.
- Choose inches or millimeters in the status bar. Open **Panel** to set the panel size and finish, **Groups** to organize controls, or **Artwork** to edit the surface design.
- Choose **Help → Troubleshooting** for [recovery steps and touch controls](../troubleshooting/).

Controller and Cabinet each remember their last 2D drawing while the studio stays open. For example, choose **Hole centers** in Controller and **Plan** in Cabinet. Switch each to **3D**, then choose **2D** in either workspace to return to its own drawing.

## Inspect in 3D

Use **Select** or <kbd>V</kbd> to stay in 3D after adding a control. Click or tap a raised grip, knob, button, flat face or underside opening. The control lights up and **Selected** shows its dimensions. Shift-click to adjust a temporary selection, or choose **Multi** and tap the controls. You can also choose by name under **Controls**. Picking a part keeps the camera and lid position.

Choose **Move**, set **Snap** to the spacing you want or **Off**, then drag a control by its face or grip (or focus the model and press arrow keys; hold **Shift** for four steps). Its panel X and Y follow the pointer with the current snap and panel limits. Named groups and temporary selections move together. Release to save one undo step. Press <kbd>Escape</kbd> to cancel. If the panel is nearly edge-on, choose **Top** before dragging. A saved enclosure stays linked during the preview. After a move, review the changed controller in **Plan enclosure**.

To keep buttons in a row, open **Axis** and choose **X only**. Drag or press Left or Right to change the spacing while keeping Y fixed, even between snap lines. Choose **Y only** for a column or **Free** for both directions. The axes follow the panel as you rotate it. In Move, the readout shows the selected control’s center in your current units. During a drag it shows the grabbed control and how far it has moved (ΔX and ΔY) after snapping and panel limits.

Choose **Navigate** to rotate again without losing your selection. Drag anywhere on the model to rotate it. Try **Top** to check spacing, **Front** for panel thickness and **Bottom** to see known openings and measured underside bounds. Bottom looks up from below, so the player edge appears at the top. The [printed underside reference](../../build/assembly-plans/) keeps the top-view orientation.

| Action | Mouse or touch | Keyboard with the model focused |
| --- | --- | --- |
| Rotate (Navigate) | Drag with one finger or the mouse | Arrow keys |
| Zoom | Wheel, pinch or use the plus and minus buttons | + or − |
| Pan (Navigate) | Shift-drag or move two fingers together | Shift + arrow keys |
| Nudge (Move) | Drag a control | Arrow keys (Shift for four steps) |
| Refit | Choose a face or **Reset** | Home |

![Front view with illustrative and referenced raised button dimensions above the panel](../../../assets/diagrams/raised-controls.svg)

Try **Front**, then press **Down** once for a low view of the joystick shaft, grip, rims and button caps. **Raised controls** also shows a seated trackball and a spinner knob. Turn it off to see the flat layout at the same angle.

The preview uses your saved control positions, diameters, colors and legends. Choose an exact [button reference](../../reference/hardware-profiles/) to show documented cap diameter, rim height and height from the flange seat to the cap top where available. The Selected tab indicates whether the raised dimensions are documented, partial or illustrative. Missing measurements and custom or conflicting flange sizes use illustrative dimensions; a mounting hole or thickness conflict still appears in the fit advisory. Switch travel and total body depth do not establish the visible height.

These are cylindrical illustrations, not exact manufacturer shapes. The enclosure and angled cabinet deck use the same raised dimensions. Clearance checks ignore all preview heights, even when documented. Measure your installed hardware and check the full lid swing with the actual controls in place.

Change X and Y under **Selected** to position a control in 3D. You can also drag it in **2D**. **Measure** opens Appearance. If the 3D view fails to load, the editor returns to Appearance with your work intact. The display switch, camera changes and lid positions leave your saved design, selection and undo history alone. SVG and PNG use the appearance drawing while you are in 3D.

### Add the controller box

Choose **Plan enclosure** in 3D. For a new flush box, enter **Box height below panel** to see the case under your controls. The planner adds the panel thickness to show the full height. Choose **Save enclosure** and close the planner. When the controller matches, the box stays visible in 3D. Turn on **Show internals** to see through it.

For a sloped box, offsets or a custom interior, use the [enclosure measurements](../saving-and-exporting/#refine-the-measurements). A cabinet with a flat box supplies its own angle when you mount the deck.

### Open a measured lid

![A lid pivots from closed to 45 degrees and then upright while the case and rear hinge stay in place](../../../assets/diagrams/studio-lid-travel.svg)

1. Choose **Plan enclosure**. Check the frozen controller, record the [placement and lid measurements](../saving-and-exporting/#preview-lid-travel-in-3d), then choose **Save enclosure** and close the planner.
2. Look for **Matching enclosure**. Press **Open lid**, move **Lid travel** through the opening path and press **Close lid**. A measured removable top uses **Remove top** and **Seat top**. A missing pivot, unknown stop or missing panel placement leaves travel unavailable.
3. If a possible conflict appears, choose **Inspect** to highlight the pair and jump to the estimated interval when available. Use **Next** to review other concerns. Check cable, release and support details in the enclosure planner.

**Panel only** after an edit means you can still inspect the current layout. When the saved revision differs, open **Plan enclosure** and review the frozen panel before choosing **Rebind to current controller**. Back up the enclosure first. Changing the panel can invalidate measurements. Only save the new binding once you have checked it.

The slab and layers are uncut references. Missing measurements stay unknown. Translucent boxes mark measured bounds and dashed boxes mark space to keep empty. Check the full motion on a prototype before relying on clearance.

## Zoom and pan the workspace

In 2D, the toolbar’s **Zoom in** and **Zoom out** buttons double or halve the magnification within the 100% to 400% range. The scroll wheel also supports intermediate settings. These percentages describe screen magnification, not actual-size print scale. **Fit panel** restores the whole panel and exits Pan mode. Resizing the physical panel fits the new dimensions; reloading starts with the normal fitted view.

At higher zoom, choose **Pan** and swipe with one finger or drag with a mouse or pen. Starting on a control moves the view and leaves the control and its group in place. Use two fingers for browser pinch zoom. Leave Pan to select and move controls again. For precise steps, use the four pan commands in **View** with touch or a keyboard. Scroll over the drawing to zoom around the pointer. Browser zoom shortcuts remain available. Focusing a component with the keyboard reveals it if it is outside the current view. Temporary selections and named groups use the same measured movement rules at every zoom.

Enable **Rulers & center guides** for top and left coordinate scales in the current units and dashed lines at the physical panel center. Tick spacing adapts to available screen space. These are display-only guides, not automatic alignment or fabrication tolerances. Zoom, pan and guides do not change the saved design, the undo history, snapping, or exported geometry. Actual alignment and distribution commands are separate from view navigation: use **Transform** for a named group or temporary selection (see [groups and layouts](../groups-and-layouts/#rotate-mirror-align-and-distribute)).

## Move focus between canvas and inspector

In Controller and Cabinet, press <kbd>Tab</kbd> to reach the active inspector tab. Use <kbd>←</kbd> or <kbd>→</kbd> to switch sections, wrapping at either end. <kbd>Home</kbd> opens the first section and <kbd>End</kbd> opens the last. Press <kbd>Tab</kbd> again to move into the panel.

Choose a control in **Controls**, then press <kbd>Tab</kbd> in the **Selected** tab until you reach **Focus on canvas** and activate it with <kbd>Enter</kbd> or <kbd>Space</kbd>. In 3D this focuses the model for camera controls. In 2D it focuses the selected control on the measured drawing. Use arrow keys <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd> to nudge it; <kbd>Shift</kbd> increases the step.

In **2D**, focus a drawing component and press <kbd>F2</kbd> to select it, open **Selected**, and focus its Name field. **Edit → Edit selected** opens the same inspector. Edit X/Y or other fields normally. Tab to **Focus on canvas** and activate it to return to the selected drawing object. A dashed circle marks each selected control. Corner marks show keyboard focus. These navigation actions do not create design edits or history entries. <kbd>F2</kbd> is handled only on a focused canvas component, not in ordinary inputs.

### Move a button with Orca

This walkthrough uses the default controller example in Firefox ESR with Orca on Linux. Start with **Button 1** selected in **3D**, units in inches and **Snap** at ⅛ inch. Save a copy before trying it on your own design.

1. Tab to **Move** in the 3D drag action group and press <kbd>Space</kbd> if it is unpressed. Listen for the movement instructions. **Navigate** turns the camera instead.
2. Tab to **Axis · Free**, press <kbd>Enter</kbd>, then <kbd>↓</kbd> and <kbd>Enter</kbd> to choose **X only**. Tab past **Snap** to the **3D controller** image. Listen for the axis and button name.
3. If Orca announces **Browse mode**, press <kbd>Insert</kbd> + <kbd>A</kbd> with the desktop keyboard layout to switch to **Focus mode**. Press <kbd>↓</kbd>. The axis reminder explains how to restore free movement. Press <kbd>→</kbd> to move one step. On the example, X becomes **9.525** and Y stays **5.45**.
4. Press <kbd>Ctrl</kbd> + <kbd>Z</kbd>. Listen for X **9.4**, Y **5.45** and the undo confirmation. Each arrow move takes effect immediately. During a pointer drag, press <kbd>Esc</kbd> before releasing to cancel the preview. The original coordinates are announced again.

To check a [wiring terminal](../wiring/), open the **Controller** workspace menu and choose **Wiring**. From the **Connect** tab, use <kbd>Shift</kbd> + <kbd>Tab</kbd> to move back to the diagram. Listen for the control name, signal or ground and connection state. Press <kbd>Space</kbd> on an unselected terminal such as **Start · Signal**. Orca reports **pressed**. This selects the terminal without making a connection. Return to the **Wiring** workspace menu, choose **Controller** and listen for focus on the collapsed Controller button.

These checks cover the example and this reader and browser combination. Other keyboard layouts, readers and devices can differ.

## Edit dimensions and choose options

In the Controller and Cabinet inspectors, press <kbd>Enter</kbd> or leave a dimension field to apply your change. Clearing an optional measurement marks it **Unknown**. Enter **0** only when you mean zero. Retyping a displayed dimension keeps its full precision, even after switching units, and leaves your undo history intact.

Focus a dropdown and press <kbd>Enter</kbd> or <kbd>Space</kbd> to open it. Use the arrow keys or type the start of an option. Press <kbd>Enter</kbd> to choose or <kbd>Esc</kbd> to cancel. For example, in **Cabinet → Review → Access**, choose **Hinged door** under **Opening** and press <kbd>Tab</kbd> to reach **Hinge edge**.

## Name the layout

Enter a Layout title at the top of the studio. The name is saved with the design, can be undone, and is used in download filenames and the PDF plan. Leave it blank for an untitled design.

## Reset or start a blank workspace

**File → Reset design** opens a confirmation with two choices. Restore default example replaces the active design with the 18 × 12-inch fight stick, its nine controls and editable diagonal bands. Start with blank panel keeps your current panel dimensions, wood color and edge trim, but clears the title, controls, groups, pockets and artwork. Nothing changes until you choose and confirm a starting point. Cancel or <kbd>Esc</kbd> leaves the saved design unchanged. Before replacing the draft, choose **Export → Project archive** to back up the design and its local images. Undo restores the previous workspace during the current session, and stored image assets are not deleted. Reset does not change interface appearance or measurement units.

When no controls remain, the 2D drawing offers **Add first joystick**, **Add first button**, **Open saved design** and **Browse examples**. The panel remains editable. Removing the final control is not a reset: any existing artwork, empty groups and group-owned pockets are retained. An empty group with a pocket can still edit that pocket.

## Set the panel

Open **Panel** or choose **View → Panel settings**. Enter the outside width and depth of the top panel. Thickness and corner radius describe the top piece, not the entire controller box. Resizing the panel leaves controls at their existing coordinates; they may now extend outside it. Inspect the warnings instead of assuming a resize fixes the layout.

## Planning clearances

Choose **View → Planning clearances** to set your own minimum surface gap, surface edge allowance, measured underside gap and underside edge allowance. Blank disables that check; zero warns on contact or overlap. Enter measurements in the current units and review the resulting warnings before Apply. There is no default safe gap. Cancel keeps the previous settings, and Undo restores them. The settings are saved with the design, not the interface.

Surface checks compare the larger of the visible circle and known primary opening with neighboring controls and the rounded panel outline. Underside checks use the explicitly measured footprints and rotated mounting plates, and skip intentional same-control overlaps. They do not establish minimum cut ligaments, retainer space, lever throw, vertical stack or fit inside an enclosure. Unknown openings, footprints and heights are reported, not inferred. Applying the allowances never moves controls or changes cuts. Existing overlap and machining checks remain active.

## Console presets

Choose **Arrange → Console presets** or **Controls → Console presets** to preview Xbox Series X|S, PlayStation 5 or Nintendo Switch 2 style arcade controls. Choose one or two matched player stations (17.5 or 35 inches wide, 11 inches deep). Choose the original showcase arrangement or one of the existing eight-action-button arrangements, independently of console legends, recommended face colors and showcase artwork. Clear the options you do not want. Read **Replaces** to check the current design name, panel size, controls, groups and any artwork or hardware references you would replace. The drawing and counts below show the proposed controller. **Use starter design** explicitly replaces the active workspace; save your existing project first if needed. Cancel preserves it, and Undo restores it, including local image references.

With **Recommended face colors** enabled, expand **Review action-button color assignments**. Each square shows the proposed face color. Click a square or focus it and press <kbd>Enter</kbd> to copy the adjacent hex value, including the #. If the browser blocks clipboard access, copy the selected value manually. Copying leaves the design unchanged.

To customize an existing design instead, select **Existing eight-button group** and choose a group with exactly eight action buttons. The initial physical arrangement is **Keep current positions**; choose a different arrangement only if desired. Console legends and face colors are independent. The change counts show how many buttons would move, get new legends or change face color. A button can count in more than one category. Review the ordered button assignments (saved component order, matching the Layout workflow) before applying. Existing labels, IDs, auxiliaries, hardware dimensions, other groups and panel artwork remain unchanged. No new geometry conflicts are accepted by the preview. Auxiliary legends remain individually editable.

The linked controller/manual references identify logical digital arcade control conventions, not authenticated console compatibility, analog sticks, touch surfaces, wiring, or qualified drilling templates. Verify your actual parts and electronics.

### Leverless starters

In the same **Console presets** dialog, choose **New leverless controller**. Choose one or two stations, six or eight action buttons per player, and Compact curved or a supported measured action arrangement (including Noir-style). A single panel starts at 16 × 9 inches, two stations at 32 × 9 inches. The original station has Left/Down/Right buttons and a lower, larger Up/Jump button, with numbered actions and two auxiliaries. Direction buttons have their own group; actions have a separate group. This means changing the action layout or applying console legends to an eight-action group does not change the directional controls. The preview shows all roles, and the same explicit Apply, Cancel and Undo behavior is retained.

These editable starting points are inspired by documented all-button control conventions, not replicas of a commercial enclosure or qualified fit/electrical templates. See [reference layout geometry](../../reference/layouts/) for sources and dimensions.

## Decorate the panel

For a whole build, use the **Artwork** workspace in the selector above the drawing. [Artwork Studio](../artwork/) lets you span several panels, edit lettering and prepare print files. The **Artwork** tab inside Controller edits the current panel.

Choose [Wiring](../wiring/) to trace signals and ground returns from the underside of each panel. Use the worksheet for a list of connections.

Choose [Budget](../budget/) in the same selector to see quantities, enter prices and check what you still need to buy.

Choose **File → Browse examples** to browse complete measured sample designs. Choose a preview to open its share link, then confirm or keep your current workspace. Each example also has editable JSON and an appearance SVG.

Open **Artwork** to adjust the current angle and band colors directly. Choose **Panel artwork** in that tab to preview a preset or edit band widths, gaps and opacity. A plain panel opens without decoration; select **Choose Diagonal Bands** to preview the preset. Existing patterns open with their saved settings. Every band has a color, width, gap after the band, and opacity; add or remove up to six bands. The preset uses an independent green artwork background; edit that color or turn it off to reveal the panel color. The physical panel and trim colors are unchanged. Angle rotates the original vertical bands clockwise, and the signed offset shifts them perpendicular to their length. Width, gap and offset follow the displayed measurement units. Changes stay in the dialog preview until **Apply pattern**; Cancel leaves the design untouched. Remove band pattern clears only the bands, preserving text and shape decals, the physical panel and controls. Resize the panel to reveal more or less of the same physically measured repeat rather than stretching the pattern.

Theme pop-color swatches in **Panel artwork** offer the four accents from the interface palette and mode when the editor opens. Choose a swatch or set a custom color. The selected RGB value is saved in the design, so changing the interface palette later does not recolor the artwork or change exported drawings.

Appearance and the top of the 3D model show your artwork. Drilling and underside views omit decoration. The actual-size artwork SVG download is for printing the decorative surface without the controls, not for cutting. Verify physical print scale. Patterns are saved as compact parameters in version-seven designs and remain editable in JSON, share links and archives. Local images use the separate Image artwork editor.

### Image artwork

Choose **Insert → Image artwork**, then a local still PNG, JPEG or WebP. The browser normalizes the image to a safe still PNG, strips source metadata and stores it locally only when you apply. Original files are never changed. Choose **Fit panel** to fit the full image or **Cover panel** to fill the panel (clipped at its outline). Both center the image and reset its rotation; use physical X/Y, width, angle and opacity for manual positioning and cropping. Aspect ratio is locked. The dialog reports effective print resolution; review low-resolution art before printing. Remove image clears only the image reference; other artwork is unchanged, and undo remains available.

Your design stores a reference, not the image bytes. JSON and share links are reference-only; use a ZIP archive to send or back up the complete project, and keep original images. Open a ZIP using **File → Open design** to restore its image locally. If you open a reference-only design without the asset, the studio retains placement and shows the missing-artwork notice over the existing background. **Relink exact image** accepts the same normalized asset; choose / replace explicitly for a different image. Missing assets block complete appearance downloads; drilling and clearance drawings remain available. Local browser storage can be cleared, and quotas vary. No automatic asset deletion is performed.

### Text and shapes

Choose **Insert → Text, shapes & emoji**. Add text or a shape, then edit its physical X/Y position, height, rotation, color and opacity. Text uses original, case-sensitive retro pixel lettering, with left/center/right alignment. Letters, numbers and common punctuation are supported; unsupported characters are explained rather than replaced. Add a circle, square, heart, star or smile as a deterministic vector shape. Use the same theme pop-color swatches or a custom RGB color. Select a layer, use **Send backward** or **Bring forward** to change its order, or remove it. All changes stay in the preview until **Apply decals**. Cancel preserves your current workspace.

Use **Add emoji** for a real Unicode emoji rather than a vector shape. Browse the categorized Unicode 17.0 emoji list, search by name, or paste one sequence from your device's emoji keyboard. Position, nominal size, rotation, opacity and layer order are editable. Emoji use the device's own glyph colors; custom color swatches apply to vector text and shapes only.

> Emoji appearance varies across devices, operating systems and installed fonts. An emoji can look different or be unavailable when a shared design or SVG is opened elsewhere. PNG and PDF capture the exporting device's appearance; inspect them before printing.

Decals sit above bands and beneath controls, clipped to the rounded panel. Text and shape decals require at least version 8. Emoji require at least version 9. Clearing decals does not downgrade the design. Geometry and drilling/clearance exports stay independent. Download actual-size artwork from the dialog, or use the ordinary appearance SVG/PNG, JSON, share link, PDF plan and ZIP archive. Verify print scale.

## Coordinates

X is measured from the left edge, and Y from the rear edge toward the player. Both refer to the center of the component. Units are for display and entry; the model stores inches internally. Converting the display to millimeters does not resize your parts.

## Appearance

In **Panel**, scroll to **Workspace** and open the palette picker. The four squares beside each Zevarix Themes palette show its signature colors. Choose a row to change the interface. You can also type the start of a name, move with the arrow keys and press <kbd>Enter</kbd> to choose or <kbd>Esc</kbd> to cancel.

On the live site, include the **Build** number from the right of the status bar in a screenshot or bug report. It identifies the deployed commit.

Use the same sliding Light/Dark control as the handbook. On the first visit the studio follows the device color preference. Choosing a mode saves it for later visits. Changing the palette does not change your chosen mode or the design. Studio and handbook appearance preferences are saved separately; wood, trim and control colors belong to your design.

The visual warnings identify configured circular overlap or edge problems. The separate underside projection checks only entered rectangular footprints for overlapping or touching projections and panel-outline conflicts. Missing footprints or heights remain unknown; this does not establish three-dimensional fit or enclosure clearance. Read [panel and mounting](../../build/panel-and-mounting/) before building.
