---
title: 'Inspect an enclosure or dock plan'
description: 'Print a measured inspection plan, reopen the matching JSON and record checks on a real controller, fixed deck or dock.'
sidebar:
  order: 5.5
---

Take a copy of the measurements to the workbench. Each plan records one revision and ends with a blank **Physical inspection** sheet. Use this sheet to compare the build with the plan. The drawings fit the page and have no fixed print scale.

## Make a matched pair

1. Open **File → Plan enclosure** or **File → Plan dock**. Check the frozen controller or the case in each position. A later edit to the controller does not change those copies.
2. Choose **Preview measurements** to apply pending entries, then **Preview plan** in the file controls. Read the warnings, missing dimensions and reported gaps. Choose **Back** to correct the measurements.
3. Select **Download plan** for the HTML and **Matching JSON** for the editable measurements. Both filenames include the same short revision code. Open the HTML in a browser, even offline, and use the browser’s Print command.
4. To reopen, import the JSON in the same planner. Check the preview before saving. Keep the [controller archive](../../studio/saving-and-exporting/#restore-a-controller-with-its-artwork) for local artwork.

The full SHA-256 under **Revision** identifies the normalized assembly JSON, in inches, without its final newline. Display units do not change it. The panel hash identifies the frozen controller. On a dock, match each enclosure hash to the **Revision** of its own enclosure plan to inspect the internals. Several positions can use the same case revision.

If storage is full or a newer tab has saved changes, **keep the current tab open**. Download the matching JSON first. Then reload the newer draft or preview an earlier save from recovery. Check the measurements before restoring it. Downloading a plan leaves browser saves unchanged.

## Read the projections

![A sloped slab in side view with the underside center of one opening closer to the rear than its top center](../../../assets/diagrams/assembly-plan-datums.svg)

Start at the named datum. X runs to the right, Y toward the player and Z upward. On the [sloped enclosure](../enclosure/), thickness runs perpendicular to the panel. Follow the centerline through the slab. In this example its lower end is closer to the rear. Top and underside use the same orientation, so compare the two Y values directly. A dot locates a center and says nothing about the opening diameter.

Check the full layer stack separately from the material gripped by each control. Compare the hard support faces before considering pad compression. **Unknown** means a comparison lacks evidence. A negative gap flags overlapping bounds. Inspect the actual shapes wherever a conservative box could overstate interference.

On a [dock](../../cabinet/modular-controls/), trace each straight removal path with its neighbors seated. Review latch access, lid travel and cable slack separately. An empty path on the page cannot establish clearance through unmeasured space. Use the assembly drawings for inspection only. Keep drilling templates and cutting geometry separate.

## Record a physical trial

Choose **Record trial** in the enclosure or dock plan. For a fixed deck or the complete installation, use **Cabinet → Shell → Record trial** with the [matching cabinet plan](../../cabinet/plans/). Record the operator, observation date, build, instrument resolution and test conditions. Give each sample a revision or date. Describe the measurement planes, local stock, retainer or plate, plug, bend and moving clearances. Record target limits, observations and evidence for each check. When testing a dock, include insertion, alignment, retention, release and withdrawal with the neighboring position occupied. Each position is listed by label and slot ID.

Choose **Save trial JSON** to keep an unfinished record privately. **Open trial JSON** requires the same plan digest, assembly kind and units. **Print record** downloads offline HTML. Keep the files with your matching plan. These notes have no autosave. Keep private operator details and photos out of public issues.

Leave approval blank while checks are untested. Explain exclusions, link evidence and record corrections or a retest for failures. Enter approval last. Editing the record clears that entry. Approval acknowledges the report, including failures. It cannot certify fit or strength.

### Keep trial photos together

**Find a check** filters by part number, position or topic. **Needs review** narrows the list to open checks and changes. A photo belongs to one check. Choose a PNG, JPEG or WebP, then **View photo** to check the image. Attaching a photo fills an empty evidence field with its filename. Keep a separate note if you need to explain the measurement plane or scale.

**Private ZIP** keeps the editable trial, a printable page and the original photos. The limit is one photo per check, 24 photos per record, 12 MiB per photo and 48 MiB in total. Originals can contain location and other metadata. Keep the ZIP private. It is a separate file from a Project Studio backup. **Save trial JSON** and **Print record** keep references only.

Extract the ZIP together to open `index.html` offline. To resume, select the intact ZIP under **Open trial JSON or ZIP** on the matching plan. The editor checks each photo against its recorded file digest and check number before replacing the current draft. Keep an untouched copy of an older trial. When new checks are added to a version 1 record they start untested and need a fresh review before approval.

### Compare a retest

Open the same plan and choose **Record trial**. Enter a fresh retest or load the newer record with **Open trial JSON**. Then use **Compare with earlier trial JSON** to select the previous file. Both records must match the plan, assembly, units and dock positions. Keep distinct filenames with the observation dates so you can tell which is earlier.

**Review checks** shows failed, untested, excluded, incomplete and changed checks. Select a check to jump to its result. A failure can also be incomplete if it lacks a correction. Changes include edits to limits, observations, evidence references and follow-up notes even when the result stays the same. For example, changing **Fail** to **Excluded** still leaves an exclusion to review. Compare the actual limits and conditions before drawing conclusions.

The comparison shows result changes and the names of edited fields. It flags changes in the operator, date, build, instrument and setup. If either date is missing or the current observation predates the comparison, check which file you loaded before interpreting the results. It leaves the current operator, approval and observations alone. **Remove comparison** drops the earlier checklist. Downloads contain only the current record and its chosen attachments.

### What to inspect

Use one sheet per actual arrangement. Record the prototype ID, full revision, date, inspector, units, instrument, intended limits and test conditions. For each check, write down the actual measurements, evidence reference, result and any correction or retest needed. Mark untested items explicitly. Keep private build details and photos with your own records.

| Arrangement      | What to observe                                                                                                                                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every controller | Measure finished stock, layers, controls, feet, trim and protrusions. Compare the outside envelope and local mounting thickness with the plan.                                                                                     |
| Standalone stick | Check rigid support, pad contact, rocking and stability during representative play. Check positive lid closure, retention and release.                                                                                             |
| Fixed deck       | Repeat the support and lid checks on the actual cabinet rails. Inspect fastener access and stability with the deck installed.                                                                                                      |
| Service access   | Observe opening, intermediate positions, stop, hold-open support and closing. Check pinch points, control movement, tool and plug access, cable slack, bends and strain relief without dismantling the case.                       |
| Dock             | Measure shelf, locators and each gap. Insert, retain, release and withdraw each stick with its neighbor seated. Check cable access, repeatable seating and stability under use. Test dock retention separately from lid retention. |

A digital comparison only covers the measured geometry and limits you entered. Real fit, strength and stability need their own evidence for each build.
