// User-supplied values are assigned with textContent or native input properties after mounting.
export function desktopLayout() {
  const template = document.createElement('template');
  template.innerHTML = /* HTML */ `
    <div id="desk">
      <header class="topline">
        <div class="wordmark">
          <img src="./brand/web/logo-studio.webp" width="540" height="216" alt="Arcade Builders" />
        </div>
        <nav id="menus" aria-label="Application menus"></nav>
        <div id="namewrap"></div>
        <div id="saved"></div>
        <a
          id="github-link"
          href="https://github.com/zevarix/arcade-builders"
          target="_blank"
          rel="noopener noreferrer"
          title="Arcade Builders on GitHub (opens in a new tab)"
          aria-label="Arcade Builders on GitHub (opens in a new tab)"
          ><svg
            aria-hidden="true"
            fill="currentColor"
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 16 16"
          >
            <path
              d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656"
            /></svg
        ></a>
        <button
          type="button"
          id="d-mode"
          aria-label="Switch light or dark mode"
          title="Switch light or dark mode"
        >
          <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
            <path
              d="M12 7a5 5 0 1 0 .01 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"
            />
          </svg></button
        ><button
          type="button"
          id="d-inspector"
          aria-label="Toggle inspector"
          title="Toggle inspector"
        >
          <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
            <path d="M3 4h18v16H3zM15 4v16" />
          </svg>
        </button>
      </header>
      <div id="quick">
        <div class="cluster" id="historyBtns"></div>
        <i class="divider"></i>
        <div class="cluster">
          <button type="button" id="d-add" aria-label="Add a control" title="Add a control">
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M12 3a9 9 0 1 0 .01 0M7.5 12h9M12 7.5v9" />
            </svg></button
          ><button type="button" id="d-art" aria-label="Panel artwork" title="Panel artwork">
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path
                d="M12 3a9 9 0 1 0 0 18c2 0 3-1 2-3-1-2 0-3 2-3 8 0 6-12-4-12z M7 11h.2M10 7.5h.2M15 8h.2M7.5 15h.2"
              />
            </svg></button
          ><button
            type="button"
            id="d-decals"
            aria-label="Text, shapes and emoji"
            title="Text, shapes and emoji"
          >
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M5 7V4h14v3M12 4v16M8 20h8" />
            </svg></button
          ><button
            type="button"
            id="d-transform"
            aria-label="Transform selection"
            title="Transform selection"
          >
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M4 4h4v4H4zM16 16h4v4h-4zM8 6h10v6m-2 6H6v-6" />
            </svg>
          </button>
        </div>
        <i class="divider"></i>
        <div class="cluster" id="zooms"></div>
        <i class="divider"></i>
        <div class="cluster">
          <button type="button" id="d-grid" aria-label="Toggle grid" title="Toggle grid">
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M3 3h18v18H3z M9 3v18m6-18v18M3 9h18M3 15h18" />
            </svg></button
          ><button
            type="button"
            id="d-guides"
            aria-label="Toggle rulers and center guides"
            title="Toggle rulers and center guides"
          >
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M3 3h6v12h12v6H3z M6 7h3m-3 4h3m4 4v3m4-3v3" />
            </svg></button
          ><button
            type="button"
            id="d-clearance"
            aria-label="Planning clearances"
            title="Planning clearances"
          >
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M3 12h4m10 0h4M12 3v4m0 10v4M12 5a7 7 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0" />
            </svg>
          </button>
        </div>
        <div class="push"></div>
        <div id="snapbox"></div>
        <div id="views" role="group" aria-label="Panel view">
          <button data-view="layout">Appearance</button
          ><button data-view="drill">Hole centers</button
          ><button data-view="clearance">Underside</button><button data-view="2d">2D</button
          ><button data-view="3d">3D</button>
        </div>
      </div>
      <div id="deskbody">
        <nav id="rail" aria-label="Studio tools">
          <button
            type="button"
            id="d-select"
            aria-label="Select and move (V)"
            aria-keyshortcuts="V"
          >
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M5 3l14 10-7 1-3 7z" /></svg
            ><span>Select</span></button
          ><button type="button" id="d-multi" aria-label="Multi-select controls (Shift-click)">
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M3 8V3h5m5 0h5v4M3 13v5h4m3-8 11 5-5 1-2 5z" /></svg
            ><span>Multi</span></button
          ><button
            type="button"
            id="d-measure"
            aria-label="Measure between points (M)"
            aria-keyshortcuts="M"
          >
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M3 18 18 3l4 4L7 22zM15 6l2 2M11 10l2 2m-6 2 2 2" /></svg
            ><span>Measure</span></button
          ><button type="button" id="d-pan" aria-label="Pan when zoomed" title="Pan when zoomed">
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path
                d="M6 12V6a1.6 1.6 0 0 1 3.2 0V4a1.6 1.6 0 0 1 3.2 0v1a1.6 1.6 0 0 1 3.2 0v2a1.7 1.7 0 0 1 3.4 0v8c0 8-10 9-14 3l-3-5q-1-3 2-2l2 2M9.2 6v5m3.2-6v6m3.2-4v4"
              /></svg
            ><span>Pan</span></button
          ><i class="divider"></i>
          <button
            type="button"
            id="d-controls"
            aria-label="Controls – add or find"
            title="Add and find controls"
          >
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path
                d="M7 3a4 4 0 1 0 .01 0M17 3a4 4 0 1 0 .01 0M7 13a4 4 0 1 0 .01 0M17 13a4 4 0 1 0 .01 0"
              /></svg
            ><span>Controls</span></button
          ><button type="button" id="d-artwork" aria-label="Artwork settings" title="Edit artwork">
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path
                d="M12 3a9 9 0 1 0 0 18c2 0 3-1 2-3-1-2 0-3 2-3 8 0 6-12-4-12z M7 11h.2M10 7.5h.2M15 8h.2M7.5 15h.2"
              /></svg
            ><span>Artwork</span>
          </button>
          <div class="push"></div>
          <button
            type="button"
            id="d-guide"
            aria-label="Guide – open handbook"
            title="Open handbook"
          >
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" /></svg
            ><span>Guide</span></button
          ><button
            type="button"
            id="d-help"
            aria-label="Help with keyboard shortcuts"
            title="Keyboard shortcuts"
          >
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M12 2a10 10 0 1 0 .01 0M9 9a3 3 0 1 1 5 2q-2 1-2 3m0 3h.1" /></svg
            ><span>Help</span>
          </button>
        </nav>
        <section id="stage" aria-label="Panel workspace">
          <div id="context"><span id="surface"></span><span id="toolnote"></span></div>
          <div id="readout" role="status" hidden></div>
          <div id="hint"></div>
          <div id="feedback"></div>
        </section>
        <section id="dock" aria-label="Design inspector">
          <div
            id="grip"
            aria-valuenow="348"
            aria-valuemin="310"
            aria-valuemax="560"
            role="separator"
            aria-label="Inspector width"
            aria-orientation="vertical"
            tabindex="0"
          ></div>
          <div id="tabs" role="tablist" aria-label="Inspector">
            <button id="tab-panel" role="tab" aria-controls="pane-panel">
              <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
                <path d="m3 7 9-4 9 4-9 5zM3 7v10l9 5 9-5V7M12 12v10" /></svg
              ><span>Panel</span></button
            ><button id="tab-controls" role="tab" aria-controls="pane-controls">
              <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
                <path
                  d="M7 3a4 4 0 1 0 .01 0M17 3a4 4 0 1 0 .01 0M7 13a4 4 0 1 0 .01 0M17 13a4 4 0 1 0 .01 0"
                /></svg
              ><span>Controls</span></button
            ><button id="tab-groups" role="tab" aria-controls="pane-groups">
              <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
                <path d="M3 3h12v12H3z M15 9h6v12H9v-6" /></svg
              ><span>Groups</span></button
            ><button id="tab-selected" role="tab" aria-controls="pane-selected">
              <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
                <path
                  d="M3 6h6m4 0h8M3 12h11m4 0h3M3 18h4m4 0h10M9 4h4v4H9zM14 10h4v4h-4zM7 16h4v4H7z"
                /></svg
              ><span>Selected</span></button
            ><button id="tab-artwork" role="tab" aria-controls="pane-artwork">
              <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
                <path
                  d="M12 3a9 9 0 1 0 0 18c2 0 3-1 2-3-1-2 0-3 2-3 8 0 6-12-4-12z M7 11h.2M10 7.5h.2M15 8h.2M7.5 15h.2"
                /></svg
              ><span>Artwork</span>
            </button>
          </div>
          <div id="panes">
            <div
              id="pane-panel"
              class="pane"
              role="tabpanel"
              aria-labelledby="tab-panel"
              tabindex="0"
            >
              <div class="inspector-body">
                <h2>Top panel</h2>
                <p class="lead">Dimensions and material</p>
                <h3 class="sub">Size</h3>
                <div id="panel-slot"></div>
                <div id="panelOptions" class="toolgrid">
                  <h3 class="sub">Enclosure &amp; machining</h3>
                </div>
                <div id="panelExtra" class="toolgrid"><h3 class="sub">Workspace</h3></div>
              </div>
            </div>
            <div
              id="pane-controls"
              class="pane"
              role="tabpanel"
              aria-labelledby="tab-controls"
              tabindex="0"
            >
              <div class="inspector-body">
                <h2>Controls</h2>
                <p class="lead">Add a part or select one from the list.</p>
                <div id="controls-slot"></div>
              </div>
            </div>
            <div
              id="pane-groups"
              class="pane"
              role="tabpanel"
              aria-labelledby="tab-groups"
              tabindex="0"
            >
              <div class="inspector-body">
                <h2>Groups</h2>
                <p class="lead">Move a station while keeping its spacing.</p>
                <div id="groups-slot"></div>
              </div>
            </div>
            <div
              id="pane-selected"
              class="pane"
              role="tabpanel"
              aria-labelledby="tab-selected"
              tabindex="0"
            >
              <div class="inspector-body">
                <div id="selhead">
                  <h2 id="selectionName"></h2>
                  <p class="lead" id="selectionType"></p>
                  <h3 class="sub" id="size-title">Position &amp; size</h3>
                </div>
                <div id="selected-slot"></div>
                <div id="pickinfo">
                  <h2 id="picked-count"></h2>
                  <p class="lead" id="pick-help"></p>
                  <div id="pickednames"></div>
                  <div class="toolgrid" id="pickactions">
                    <button id="d-group">Group selection…</button
                    ><button id="d-motion">Transform…</button
                    ><button id="d-clear">Clear selection</button>
                  </div>
                </div>
              </div>
            </div>
            <div
              id="pane-artwork"
              class="pane"
              role="tabpanel"
              aria-labelledby="tab-artwork"
              tabindex="0"
            >
              <div class="inspector-body">
                <h2>Panel artwork</h2>
                <p class="lead">Preview changes on the panel.</p>
                <div id="liveart"></div>
                <div class="toolgrid" id="artoptions"></div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <div id="statusbar">
        <span class="previewmark"
          ><svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
            <path d="M3 4h18v13H3z M12 17v4M8 21h8" />
          </svg>
          Desktop workspace</span
        ><span id="dimensions"></span><span id="totals"></span><span class="push" id="picked"></span
        ><button id="d-notices" aria-expanded="false"></button><span id="unitbox"></span
        ><span aria-hidden="true" id="magnify"></span>
      </div>
      <div id="flyout" hidden></div>
      <aside id="notices" hidden aria-label="Planning notices">
        <div class="notehead">
          Planning notices
          <button type="button" id="d-closeNotes" aria-label="Close notices" title="Close notices">
            <svg aria-hidden="true" class="glyph" viewBox="0 0 24 24">
              <path d="M6 6l12 12M6 18 18 6" />
            </svg>
          </button>
        </div>
        <div id="details"></div>
      </aside>
    </div>
    <dialog id="aboutdesk" aria-labelledby="about-title">
      <div class="dialog-titlebar about-header">
        <img
          class="about-logo"
          src="./brand/web/logo-studio.webp"
          alt=""
          width="540"
          height="216"
        />
      </div>
      <div class="dialog-body about-content">
        <h2 id="about-title">Arcade Builders · Desktop workspace</h2>
        <p>
          Designs stay in this browser. Use Save JSON for a portable design or Project archive to
          include local images.
        </p>
        <p>
          Press <kbd>V</kbd> to select, <kbd>M</kbd> to measure, and <kbd>F2</kbd> to edit a focused
          control. Drag the inspector divider or focus it and press <kbd>←</kbd> or <kbd>→</kbd> to
          resize it.
        </p>
        <p>Verify hardware, mounting geometry, tolerances and print scale before fabrication.</p>
        <p>
          <a href="./docs/studio/workspace/">Workspace guide</a> ·
          <a href="./docs/reference/privacy/">Privacy</a>
        </p>
        <div id="studio-credits"></div>
        <details>
          <summary>GitHub icon license</summary>
          <pre>
MIT License

Copyright (c) 2026 GitHub Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
</pre>
        </details>
        <form method="dialog" class="actions layout-dialog-actions">
          <button type="submit">Close</button>
        </form>
      </div>
    </dialog>
  `;
  return template.content;
}
