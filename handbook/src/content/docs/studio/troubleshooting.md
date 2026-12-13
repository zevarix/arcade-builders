---
title: "Studio troubleshooting"
description: "Recover designs, fix warnings and diagnose exports."
sidebar:
  order: 5
---

## My design did not return

Look at the save status. If browser storage is blocked or the site address changed, open your last JSON backup. Local saves are tied to the browser and site origin. A new browser session is not an account-backed workspace.

If a JSON file does not open, keep the original file unchanged. Check that it is a valid project export, rather than an image or a PDF. The app rejects malformed coordinates, colors and group membership rather than guessing.

## A component will not fit

Select it and inspect its diameter and coordinates. Resize the panel or move the offending controls. A grouped arrangement cannot be compressed automatically when the panel becomes smaller. Detach a control only if you intentionally want to edit its position separately.

If a layout preset is disabled, count the action buttons in the active group. Auxiliary buttons and joysticks do not count. A Mortal Kombat group needs five or six action buttons; Vewlix accepts six, seven or eight.

## I cannot see the right dimensions

Change the Units selector, not the numbers manually. One inch equals 25.4 mm exactly. Use Hole centers for the opening view. A visually valid plan may still have physical clearance problems under the panel.

## An export failed

Try saving JSON first so your work is safe. Then try the export again and check the displayed message. A PNG uses browser image rendering and the PDF uses a locally hosted library. No external export service is required.

For a reproducible bug, report the browser, the steps, the expected and observed result, and an optional nonprivate JSON example in [GitHub Issues](https://github.com/zevarix/arcade-builders/issues). Do not upload personal artwork or private project data without deciding you are comfortable sharing it publicly.
