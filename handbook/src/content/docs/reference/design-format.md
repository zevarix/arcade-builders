---
title: "Editable design format for developers and agents"
description: "Generate, validate and import version-one through version-eleven Arcade Builders JSON designs."
sidebar:
  order: 5
---

Arcade Builders can exchange editable designs with other software and AI assistants using JSON. There is no account or upload API. Generate or edit a JSON file locally, then use **File → Open design** in the studio. A valid file is not automatically a safe machining plan.

- [Download an editable six-button example](../../../examples/fight-stick.json)
- [Version-one JSON Schema (draft 2020-12)](../../../design.schema.json)
- [Version-two JSON Schema (draft 2020-12)](../../../design-v2.schema.json)
- [Version-three JSON Schema (draft 2020-12)](../../../design-v3.schema.json)
- [Version-four JSON Schema (draft 2020-12)](../../../design-v4.schema.json)
- [Version-five JSON Schema (draft 2020-12)](../../../design-v5.schema.json)
- [Version-six JSON Schema (draft 2020-12)](../../../design-v6.schema.json)
- [Version-seven JSON Schema (draft 2020-12)](../../../design-v7.schema.json)
- [Version-eight JSON Schema (draft 2020-12)](../../../design-v8.schema.json)
- [Version-nine JSON Schema (draft 2020-12)](../../../design-v9.schema.json)
- [Version-ten JSON Schema (draft 2020-12)](../../../design-v10.schema.json)
- [Version-eleven JSON Schema (draft 2020-12)](../../../design-v11.schema.json)
- [Public documentation index for agents](../../../llms.txt)

## Choose the right file

Read the top-level `version` in your controller JSON and choose the matching schema above. The studio raises the version when a new feature requires it. A feature introduced in an earlier version still works in later files.

| Design version | First supported feature |
| --- | --- |
| 1 | Basic panel, joystick, buttons and groups |
| 2 | Trackball, spinner, measured underside footprint and centered recess |
| 3 | Mounting holes and slots |
| 4 | Panel pockets |
| 5 | Offset recesses |
| 6 | Measured mounting plates |
| 7 | Diagonal bands and other procedural panel patterns |
| 8 | Text and shape decals |
| 9 | Emoji decals |
| 10 | Local image references |
| 11 | Planning clearance allowances |

The starter fight stick and its gallery example use version 7. The gallery groups the six action buttons. The fresh starter leaves them independent. For an image-backed controller, keep **Export → Project archive** alongside the JSON. An [enclosure file](../../studio/saving-and-exporting/#enclosure-planner) has its own format and opens inside the planner.

## Self-contained share links

A share URL uses the fragment `#design=v1.<payload>` (gzip-compressed UTF-8 design JSON, base64url without padding). The transport version is independent of the design version. Payload tokens are limited to 8,000 characters and expansion to 1 MiB; generated URLs must be no more than 8,192 characters. Receivers validate the decoded JSON and explicitly confirm opening. This is not encryption or remote storage. Use a portable JSON file for large designs.

## Coordinate system and document

The top-level version is an integer from 1 through 11. Version 1 is the legacy layout; subsequent versions opt into the features documented below. Existing version-one files retain their meaning and are not automatically upgraded. All physical measurements are in inches, regardless of the interface's displayed units. X increases rightward from the left edge; Y increases toward the player from the rear edge. Component positions refer to centers.

An optional top-level `title` identifies a design in any supported version. It is a nonblank string of at most 100 characters without control characters. Omit it for an untitled layout. Older editors may omit this metadata on resave. The title does not change panel dimensions, coordinates or cutting geometry.

The panel contains width, depth, thickness, radius, color and trim. The parts array contains unique IDs, a kind (`stick`, `button` or `auxiliary`, plus `trackball` and `spinner` from version 2), label, X and Y, visible diameter, hole diameter, face color and rim color. Colors are six-digit hexadecimal RGB strings.

Action and auxiliary buttons may include an optional `hardwareProfileId`: a lowercase, hyphen-separated catalog identifier of at most 64 characters. Joysticks cannot carry this button reference. The exact stored hole and outer diameters remain authoritative; a catalog update never changes them automatically. Safe unknown IDs are retained and flagged, with no network lookup. Older files without the field remain valid.

Groups are optional in older documents. Each group has a unique ID, label and members array of part IDs. A part can belong to at most one group. Group membership does not change coordinates; dragging a member translates the entire group.

## Optional button-face artwork

All supported design versions accept an optional `legend` on action and auxiliary buttons. A symbol uses `{"kind":"icon","id":"play","ink":"auto"}`; custom text uses `{"kind":"text","text":"START","ink":"white"}`. Ink is auto, black or white. Icon IDs are lowercase hyphen-separated identifiers up to 40 characters; unrecognized safe IDs remain inert. Custom text is one to eight printable ASCII characters and cannot be entirely whitespace. The app never imports arbitrary SVG paths or HTML. Legends are appearance-only and are not drilling geometry.

Older editors that predate legends may discard this optional metadata when resaving, so preserve the original portable JSON. Existing files without legends remain unchanged.

## Extended controls (version 2)

Version two preserves the legacy component fields and adds the kinds `trackball` and `spinner`. For those two kinds only, `diameter` is the actual visible ball or knob diameter and `hole` is an independent circular panel opening in inches, or JSON `null` if unknown. The opening can be larger than the visible component. Neither is a housing envelope, complete bolt pattern or mounting-depth specification. The legacy `hardwareProfileId` is restricted to action/auxiliary buttons. Trackballs and spinners may instead carry `deckReference`, for example `{"profileId":"ultimarc-u-trak","optionId":"without-trim-mm"}`. Both IDs are lowercase hyphen-separated identifiers of at most 64 characters. Unknown safe combinations are retained but inactive. The saved geometry is authoritative, and catalog changes do not silently recalculate it. Earlier version-two editors may omit the new reference metadata when resaving; keep portable backups.

A trackball or spinner requires at least version 2. Adding one to the version 7 starter keeps the file at version 7. A version-two file is intentionally rejected by a version-one editor. Separate local save slots protect extended designs from older editors. Keep portable JSON backups; importing a version-one design or intentionally resetting/undoing back to version one replaces the active extended save.

## Mounting holes and slots (version 3)

Measured mounting holes require version 3 or later. [Version-three JSON Schema](../../../design-v3.schema.json) retains all v2 fields and adds optional component `mounts` arrays. Entries are `{"kind":"through","diameter":0.125,"offsetX":-1,"offsetY":1}` or `{"kind":"blind","diameter":0.2,"offsetX":1,"offsetY":1,"depth":0.25}`. Dimensions are inches, relative to the component center; blind depth is from the original underside and strictly less than full panel thickness. Through entries have no depth. An optional strict `slot` object, for example `{"length":0.75,"angle":45}`, replaces the circle with a round-ended slot. `diameter` then means width, `length` is overall length (greater than width, at most 12 in), and `angle` is clockwise degrees in [0, 180). Earlier v3 editors reject the additional key instead of misreading the slot as a hole. Diameters are 0.02–8 inches, offsets -60 to 60 inches, depth 0.001–2 inches (cross-field limits apply). At most 16 holes per control and 256 total. Empty lists are omitted. Older readers reject v3; it has a separate local save slot. Removing holes does not downgrade the design. Existing v1 and v2 data remain unchanged unless explicitly edited.

## Independent and group-linked panel pockets (version 4)

Version four adds optional top-level `pockets` records, each with a stable `id`, `label`, absolute panel-center `x`/`y`, `width`, `height`, corner `radius` and blind `depth`. All measurements are inches. Width and height are 0.125–60 in, radius 0–half the smaller side, center coordinates -200–200 in, and depth 0.001–2 in strictly less than panel thickness. A circle is represented by equal width and height and radius half the width. Optional `groupId` attaches a pocket to an existing group; at most one per group and 100 pockets total. Omit the group ID for manual independent placement. Empty pocket arrays are omitted. Groups translate/copy their attached pocket once; rearranging members does not automatically resize it. Remove or detach a pocket before ungrouping. Older readers reject v4, which uses its own save slot. Removing pockets does not downgrade the file.

## Procedural panel decoration (version 7)

Version seven retains the geometry of earlier designs, adding an optional top-level `panelPattern` object: `{"kind":"bands","background":"#2cba4f","angle":41,"offset":3.5,"bands":[{"color":"#12291b","width":3.1,"gap":0.9,"opacity":0.7}]}`. Angle is clockwise from vertical in [0, 180); offset is signed inches from -60 to 60 along the normal to the bands. A repeat consists of one to six bands, each with six-digit RGB color, width 0.125–24 inches, gap 0–24 inches, and opacity 0–1. An optional six-digit RGB background color fills the artwork surface; if omitted, gaps show the panel base color. Unknown keys or kinds are rejected. No image bytes, remote URLs or executable markup are accepted. The pattern is independent of the panel dimensions and all cuts. Version seven has a separate autosave slot; earlier readers reject it. Removing decoration does not downgrade the design.

## Measured text and shape decals (version 8)

Version eight adds optional ordered top-level `decals`. For example, a text record is `{"id":"name","kind":"text","text":"Player 1","align":"center","x":9,"y":10.5,"size":0.7,"angle":0,"color":"#f2f0e9","opacity":1}`. A shape is `{"id":"heart","kind":"shape","shape":"heart","x":3,"y":3,"size":1,"angle":30,"color":"#bd252b","opacity":0.5}`. There are at most 12 records with unique IDs within the decal list. X/Y are absolute inches (-100 to 100), size is the nominal lettering/shape height (0.125–12 in), rotation is clockwise (-180–180 degrees), and opacity is 0–1. Text alignment is left, center or right relative to X before rotation. Text is one to 32 supported characters: case-sensitive Latin ASCII letters, digits, space, and common punctuation (`. , - + ! ? & ' : _ / ( )`). All-whitespace strings and unsupported characters are rejected; arbitrary Unicode/emoji fonts are not silently substituted. Shape IDs are `circle`, `square`, `heart`, `star`, and `smile`. Unknown keys or shapes and duplicate IDs are rejected.

The original 5×7 vector lettering uses a fixed glyph grid, not installed fonts. Decals are painted in array order, above the optional pattern and below controls, clipped to the rounded panel. They stay at their absolute positions when the panel is resized. Appearance SVG/PNG, artwork-only SVG, PDF preview, ZIP and share links retain the decoration; machining/clearance geometry is independent. Version eight has its own autosave slot. Older readers reject the new version; clearing decals or changing bands does not downgrade it. Empty decal arrays are omitted.

## Native emoji decals (version 9)

Version nine adds an emoji variant to the ordered decal list, for example `{"id":"game","kind":"emoji","emoji":"🎮","x":9,"y":10.5,"size":1,"angle":0,"opacity":1}`. Placement and opacity have the same bounds as version-eight decals. The size is nominal font size in inches, not a guaranteed measured glyph bounding box. The emoji string is one bounded sequence of at most 16 Unicode code points; presentation selectors, skin tones, joined pictographs, keycaps and flags are retained. No color field, arbitrary markup, external URL or embedded font is accepted. Runtime validation checks the supported sequence syntax; the schema pattern uses Unicode regular-expression semantics.

The picker uses the [Unicode 17.0 keyboard/display data](https://www.unicode.org/Public/17.0.0/emoji/emoji-test.txt), including all 3,944 fully qualified sequences and their names. Native device input and pasted supported sequences are also accepted. The original Unicode sequence remains editable; no emoji image pack or font is bundled. Appearance, color, width, height and glyph availability depend on installed fonts, browser and operating system. SVG and shared designs may look different elsewhere; PNG and the PDF appearance preview capture the exporting device's rendering. Inspect the artwork before printing. Emoji are excluded from machining geometry.

Adding an emoji opts into v9 and its separate autosave slot. Version-eight readers reject v9 instead of discarding emoji. Removing them or editing other decals or patterns does not downgrade the file.

## Local raster artwork (version 10)

An optional top-level `panelImage` refers to a single local raster asset. Example: `{"id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","pixelWidth":2400,"pixelHeight":1200,"x":9,"y":6,"width":18,"angle":0,"opacity":1}`. The ID is the lowercase SHA-256 of the exact normalized still PNG, not a filename or URL. X/Y are absolute center inches (-100–100); width is .125–120 inches, height derives from the original pixel aspect ratio (.01–120 inches). Clockwise angle -180–180 degrees; opacity 0–1. Pixel dimensions are integers 1–4096 each, with at most 12 million pixels total. Unknown fields, URLs and embedded image bytes are rejected. Source still PNG/JPEG/WebP files are locally decoded and re-encoded to PNG; source limit 12 MiB, normalized PNG limit 8 MiB. Source metadata is not copied. There is no server upload.

Image data is stored by content identity in browser IndexedDB; it is not in localStorage, reference-only JSON or share links. Missing images retain exact metadata and measured placement. The studio explicitly shows the missing state and renders the existing background/bands. Relink the exact normalized asset or explicitly replace it. Complete appearance exports require available verified bytes. Geometry-only SVG/PNG drilling and clearance exports do not require images. The image is clipped to the rounded panel, above bands and below decals and controls. Adding an image creates version ten; removing it or editing older artwork does not downgrade the design. Older readers reject v10.

A complete image-backed project archive has archiveVersion 2, a designFile field, and artworkAsset metadata (name, id, pixelWidth, pixelHeight) in manifest.json. The image file is `image-<sha256>.png`. Open the ZIP directly in the studio; it verifies bounded stored ZIP entries and CRCs, manifest, design, image dimensions and hash before adding the image to local storage and opening the design. This is the application's own stored ZIP format (not a general-purpose compressed archive importer); 64 MiB maximum. Ordinary geometry-only archives retain v1. Browser storage can be cleared or evicted; keep portable ZIPs and original artwork. Unreferenced assets are retained for undo; asset library management is separate work.

## Planning clearances (version 11)

Optional top-level `clearances` stores four independent allowances, for example `{"surfaceGap":0.125,"surfaceEdge":0.25,"undersideGap":null,"undersideEdge":0}`. All four keys are required when the object is present; each value is null (disabled) or a finite measurement in inches from 0 through 12. All-null settings are omitted. Zero requests contact/overlap warnings; a positive allowance checks minimum separation. No default or universal fabrication tolerance is imposed.

Surface checks compare the larger of each visible circle and known primary opening, and signed distance to the actual rounded panel outline. These are not minimum material ligament checks. Underside checks compare measured rectangular footprints and oriented mounting plate polygons from different controls, and their distances to the panel outline; same-control overlap is intentional. Missing measurements remain unknown, not zero. No retainer, lever throw, connector, vertical stack, wall, material-strength or physical-fit qualification follows from passing these checks. Existing conflict checks remain independent. Geometry, cutting contours and appearance are unchanged; summaries and up to 40 detailed advisory warnings accompany machining SVG descriptions, PDF build checks and ZIP manifest. Older editors reject version eleven. Clearing the allowances does not downgrade a design.

## Measured mounting plates (version 6)

A component may have a separate rectangular `plate` record with measured width, depth, signed center offsets `offsetX` and `offsetY`, clockwise `angle` (degrees in [0, 180)) and nullable material `thickness`. Width/depth are 0.125–60 inches, offsets -60–60 inches, thickness 0.001–2 inches or null. A plate is hardware geometry, not a cut, not an automatic fastener pattern, and not a complete installed envelope. Version six has its own save slot and earlier readers reject it. Ordinary edits and clearing a plate do not downgrade it.

## Offset recesses (version 5)

A circular component recess may include an optional strict `offset` object such as `{"x":0.125,"y":-0.1}` in canonical inches relative to the control center (right and toward player are positive). The complete primary opening must remain inside the pocket with positive margin. Nonzero offsets use v5 and its separate autosave slot; earlier readers reject v5. Ordinary edits and removing the offset do not downgrade v5. Zero offsets are omitted. Other v1–v4 geometry remains supported. This is geometric planning, not a qualified machining pattern.

## Optional measured blind recess (version 2)

A control with a known circular opening can store `recess`, for example `{"diameter":1.5,"depth":0.5}`. Both numbers are canonical inches. The circular pocket is centered on the control, extends upward from the underside, and must have a diameter larger than the through-opening and a positive depth smaller than panel thickness (diameter 0.125–60 in; depth 0.001–2 in, subject to those constraints). Omit this field when no recess is planned. It never changes the through-opening. Conflict checks compare planned circular operations and the panel boundary; local material thickness is withheld when conflicts exist. Earlier v2 editors may omit this optional metadata when resaving, so preserve portable JSON backups.

## Optional measured underside envelope (version 2)

In version 2 or later, any control may contain `underside`, an axis-aligned rectangular projection measured independently of its visible diameter and panel opening. Example: `{"width":3,"depth":2,"offsetX":0.25,"offsetY":-0.5,"height":null}`. Width/depth are positive inches (0.125–60); signed center offsets are inches relative to the component center (-60 to 60). Height is inches below the panel underside (0.01–60), or null when unknown. Omit the entire object for an unknown footprint. These are user-entered measurements, not catalog-derived mounting geometry.

The clearance view tests projected rectangles for overlap/contact and the panel boundary, not vertical collision or installed fit. No rectangle is a cut. Adding a measured footprint requires at least version 2. Older editors may omit the optional envelope when resaving, so retain the original JSON.

## Example minimal document

```json
{
  "version": 1,
  "panel": {
    "width": 18,
    "depth": 12,
    "thickness": 0.75,
    "radius": 0.25,
    "color": "#b04b2c",
    "trim": "#17191c"
  },
  "parts": [],
  "groups": []
}
```

## Validation and boundaries

Use the schema for basic structure and numeric ranges. The editor's validator is authoritative: it also checks group references, unique identities, trimmed nonempty labels, legacy hole/outer-diameter limits and the extended-control nullable opening rules, and corner radius relative to panel dimensions. It permits out-of-panel positions for inspection and warns about visible overlaps. Use actual hardware specifications before producing workshop dimensions.

Keep the original JSON until you have verified the imported result. Do not overwrite a user's saved design without their permission. The editor supports one locally saved active design per origin; importing is an intentional state change. Exports and the machine-readable example are independent of any agent service.

See the [source model](https://github.com/zevarix/arcade-builders/blob/main/model.mts) for exact validation logic and the [saving guide](../../studio/saving-and-exporting/) for backup behavior.
