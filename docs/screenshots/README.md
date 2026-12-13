# README screenshots

These are actual, unretouched Playwright screenshots from the compiled editor and assembled Starlight handbook. The studio captures use source commit 52b582cf6cae2e4d6d43a9f58204d4ab57c5f1c4 (PR #54). The handbook captures use the Arcade Midnight and shared selector implementation from issue #60, pinned to Zevarix Themes revision 3a20e8cb5a6e398e87e61df7863646a1572fe2a6. They use the approved artwork and an isolated, browser-local default example design, not anyone's private project.

- Viewport: 1440 × 1000 CSS pixels, device scale factor 1.
- Studio: NES palette, 18 × 12 inch default panel, one joystick, six grouped action buttons named Action buttons, and two auxiliary buttons. Button 1 selected. Same physical design in dark and light.
- Handbook: home page in both light and dark reading modes, fixed midnight header, explicit two-button theme selection.
- Output: WebP quality 88 using the pinned Sharp development dependency, no overlays or retouching.

To refresh, build the editor and handbook for the custom-domain path, assemble to a fresh directory, and serve it on loopback using a local static server. Use a new browser context, follow the settings above, wait for fonts and assets, return to the top of the page and capture the viewport. Inspect all refreshed images before replacing them. Use only the approved local sample design and avoid showing personal data or browser chrome.

The screenshots are repository documentation assets; the production static site does not publish them. Update this provenance note when refreshing.
