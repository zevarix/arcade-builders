---
title: 'Workshop Ready'
description: 'Resolve cabinet stock, rehearse two removable controllers, follow a cut sequence and keep a private, resumable record of every piece.'
sidebar:
  order: 10.1
---

Open a cabinet in the [studio](../../../). Save **File → Export cabinet JSON** first. Choose **Workshop Ready** from **Shell** or **Review**. Cabinet Review covers the design. Workshop Ready tracks separate stock decisions, physical checks and progress. The heading shows the cabinet revision and part count. Every Cabinet Legend has its own mockup check. Read it again if you change the original design.

## Decide what to make

1. Open **Pre-cut review**. Choose **Find missing measurements** and pick a part to see its open questions. Choose **All parts** to restore the full list. Check the actual supports, service access and hardware. Fix the design in the cabinet editor before committing to its dimensions. A clear list cannot establish strength or fit.
2. Under **Stock**, replace the example sheet size, edge margin and kerf with measurements. Each margin must be less than half the shorter sheet dimension. The fallback thickness applies only to cross-panels without a specified thickness. Keep rotation off when the grain must run along the sheet. Compare the two side blanks with the actual side profile.
3. For each occupied face, leave **Hold** until you decide. Choose **Include** if the panel stays behind the display, controls or marquee. Choose **Replaced** if the insert takes its place. Held and replaced blanks consume no sheet stock. Account separately for inserts and backing. Framing stock appears in the label list and progress record.
4. Under **Joints & screws**, [match each recess to its panel](../joint-fit/). The [cabinet plan](../plans/) gives nominal spans. Use the workshop's adjusted blank sizes for the chosen joints. Resolve unknown or conflicting dimensions before relying on the sequence.
5. Choose **1:1 patterns** and [print a proof](../templates/). Check both axes with a ruler. These patterns follow the cabinet geometry. They do not add joint allowances to your panel ends.

A **Partial layout** counts only the blanks placed on sheets. For example, Triple apex starts with two placed and ten excluded. Open **Review excluded panels** and choose a part to see its size and decision. A grain restriction means the blank could fit after a quarter turn. If neither orientation fits, choose larger stock or revisit the design. Gravity lane’s 52 × 64 inch sides exceed a 48 inch sheet width either way.

For a twin dock, mock up both cases together. Seat both, release one, disconnect its cable and lift it out. Reverse the roles. Verify the latch, knuckle space, plug bend and removal path at each position. Mark each physical check only after trying it. Record any correction against this revision.

## Follow one piece

Under **Cuts & labels**, [trace the numbered cuts](../cut-sequence/) from the reference edges and match each label to its sheet and workshop revision. Verify one representative joint on matching scrap. Keep the current labels, paper mockup and **Bench report** together. Open the downloaded HTML to print your report.

Under **Progress**, search for a part by code or name. Record **Done**, **Pending** or **Skipped** for each step from cutting through installation. Choose **Only unfinished parts** to find the next job. To correct a mistaken entry, change that step back to **Pending**.

If P01 splits, open **Damaged part or rework**, enter the date and cause, and choose **Record replacement**. The discarded part retains its recorded dimensions, earlier marks and workshop revision. Its replacement **P01-R1** starts with every step pending. Check how much extra material you need. The layout describes the current set of parts. It does not reconstruct used sheets. The bench report lists discarded pieces separately.

Until you record it, the date and cause stay with that part as a draft. You can switch sections and return to **Progress**. Downloading without the draft leaves history unchanged. Choose **Discard draft** to clear the entry. Closing the workshop, reloading the page or opening another record loses unrecorded drafts.

Changing the stock, panel decisions or joint settings clears physical confirmations and flags earlier progress for review. Compare each affected part with the new plan before acknowledging it. Replacing a piece also clears physical confirmations. Print fresh labels when the workshop revision changes.

## Pick up where you left off

Choose **Download workshop JSON** before leaving. Verify the download. Keep that private file alongside the exact cabinet JSON. The cabinet, [Project Studio archives](../../studio/project/) and printed reports do not contain this resumable record.

Open the original with **File → Open cabinet JSON**, return to **Workshop Ready**, then choose **Open JSON**. If the cabinet IDs differ, restore the exact saved revision or cabinet file shown in the message. Starting from the same preset again can create a different ID. After a design edit, keep the old files as history and start a fresh review. Record your measured display and equipment, stock, actual cost, photos and test results privately by revision. Share only material you have chosen and have permission to publish.
