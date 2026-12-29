---
title: 'Follow a cut sequence and print part labels'
description: 'Follow one sheet through its margin trims, splits and offcuts. Match each blank to its workshop part and revision.'
sidebar:
  order: 14
---

In **Cabinet → Shell**, open **Workshop Ready**. Enter the measured sheet size, margin, stock thickness and saw kerf. Confirm the grain setting and the parts to include. Review any unresolved [joinery](../joint-fit/) before arranging stock. Open **Cuts & labels** and compare its sheet numbers with the current workshop measurements. Changing a panel or a setting can move several pieces to other sheets. Review separate inserts and held items before using the numbered cuts. A layout can cover every sheet blank while the physical checks or assembly details remain open.

When using two sheet sizes, check the dimensions beside each sheet number before following its margin cuts. For example, S1 and S2 may have different widths even when the material and thickness match.

Each sheet shows a short key beside the cutting diagram. Match the number to the part name before following a cut. Expand **Blank key** to check the full part ID, rotation and size. A partial layout counts only sheets with placed blanks. Review the expanded exclusions in **Stock** before buying material.

## Follow a section through the cuts

The planner uses the split order selected by the [sheet layout](../plans/#arrange-blanks-on-sheets). A vertical first split retains the full length for the section on the right. A horizontal first split leaves the full width below. Follow the order for the chosen layout even if a different blank looks convenient to cut first.

1. Expand **S1**. Mark the intended inside face and the original upper-left corner. Keep those reference edges identifiable on each section. Confirm support, grain, clearance and the cutting method for the actual tools and workpiece.
2. Choose a numbered cut, **Previous cut** or **Next cut**. The red line marks the boundary to keep. Use the written dimensions. The diagram fits the page and has no fixed scale. For a value marked **≈**, select **Show full precision** at the top of the section to see the original planning value.
3. Find the **Source** by ID. Check its width and length. Read the **Retain** dimension from the named edge of this piece. Leave the blade width on the other side of the mark. The source for a later cut may be a strip from an earlier cut.
4. Label both results before proceeding. **K** identifies the retained section and **B** a section that still needs cutting. A finished blank gets its number and part ID immediately. Expand **Possible offcuts** below each sheet for pieces too small to label on the diagram. **S1-R1** means possible offcut 1 from sheet 1. Confirm its remaining size, grain and condition before reusing it.

### Work a two-blank example

![Two ten-inch squares share a single saw gap after the four margins are removed.](../../../assets/diagrams/cut-sequence.svg)

Two **10 × 10 inch** blanks fit a **20⅝ × 10½ inch** sheet with **¼ inch** reserved on every edge and a **⅛ inch** kerf. Each margin already includes its trim kerf.

| Cut | Keep this dimension        | Result                           |
| --- | -------------------------- | -------------------------------- |
| 1   | 20⅜ inches from the right  | Remove the left margin           |
| 2   | 20⅛ inches from the left   | Remove the right margin          |
| 3   | 10¼ inches from the bottom | Remove the top margin            |
| 4   | 10 inches from the top     | Remove the bottom margin         |
| 5   | 10 inches from the left    | Release both 10 × 10 inch blanks |

After cut 4 the width is **20⅛ inches**. Removing 10 inches and the ⅛ inch kerf leaves exactly 10 inches. Both labels point to cut 5. A second saw pass between these blanks would make one too small.

Zero kerf is useful for a layout study. Replace it with a measured value for the real stock. A warning about less than one kerf means the modeled line leaves a narrower strip than the blade width. Recheck the margin and trimming method before using the sequence.

## Keep printed work together

**Save cut sequence** downloads the numbered diagrams, cut order, blank keys and possible offcuts. **Save part labels** downloads separate cards for placed blanks, measured framing stock and offcuts. Open either HTML file offline and print from the browser. Check the full workshop revision against the current record before using a printed copy.

Read label dimensions in the original design orientation. A **90°** mark means the blank turned on the sheet. Match the part ID, inside face, reference edge and assembly step before transferring any outline or opening. A side begins as a bounding rectangle and still needs its profile. **Separate stock** identifies a framing member with its own length, face width and projection. It has no sheet cut number.

Excluded and unresolved pieces need their own review. A label records the planning and progress details at the time of export. Print new labels after replacing a part and retire the old label. Verify the fit on the actual assembly before final fastening.
