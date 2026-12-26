---
title: "Build budget"
description: "Turn your controller and cabinet into a shopping list, price whole packs and filament, and share quantities without private quotes."
sidebar:
  order: 4.5
---

In the [studio](../../../), choose **Budget** above the drawing. The bill of materials starts with the parts in your design. **Totals** breaks down the build value and required purchases by category. **Costs** adds tax, shipping and contingency. Enter your own prices. The studio works offline once loaded and never requests a quote from a vendor.

## Start with the right build

Choose the scope in the toolbar.

- **Controller** uses the current panel and its controls.
- **Cabinet** covers the shell, display and installed equipment. Open a cabinet first.
- **Combined** includes the cabinet and its mounted deck, occupied dock positions or saved controller snapshot. If there is no attached controller, it uses the current panel. Two occupied positions count as two physical controllers, even if both use the same design.

Items you add manually stay in every scope. Check those rows when switching between builds.

Select a row to see its source in **Item**. Check which parts came with a kit. Count a complete kit once, or enter the prices of its pieces individually. Remove any included items you would otherwise buy twice. Add unlisted items such as switches, threaded inserts, fasteners or a board with **Add item**.

The pricing units stay fixed when switching display units. Stock and finish use square feet, trim uses feet, and artwork uses roll inches or a sheet count. **Sheet stock** gives an area estimate. Lay out the blanks with the correct thickness and cutting allowances before buying sheets. If several blanks share a sheet, you can remove their individual stock rows and add a single row for the verified sheet count. For [artwork](../artwork/#prepare-the-print-package), check the roll or sheet layout. It already includes the planned margins and layout waste.

## Price a row

1. Select a row and choose **Edit item**. To substitute a part, change the name, unit and quantity. These changes affect the budget only.
2. Enter **Already owned**, **Units per pack** and **Pack price**. Use a pack of 1 for a single item. A blank price means unknown. Enter zero only for a confirmed zero cost.
3. Add a waste percentage if needed. Record the vendor, URL, quote date and notes so you can check the price later.
4. Choose **Apply** to recalculate the estimate or **Cancel** to discard your changes.

For example, 12 buttons at $3 each have a **$36 build value**. If you already own four, the remaining eight cost **$24 to buy**. A spare display can also have a replacement value and cost nothing to buy today.

Waste increases the quantity needed before the studio subtracts usable stock. Purchases round up to whole packs. If eight buttons remain and they come in packs of six at $18, buy two packs for $36. You will have four buttons left over.

## Add tax and delivery

Open **Costs → Edit costs**. Use one currency for all quotes. Changing the currency clears prices, quote dates and shipping after confirmation. Enter the new amounts yourself.

The studio rounds each cost to the currency's minor unit. It adds tax to purchases, then adds shipping. Contingency applies to that sum. For the $24 button purchase, 10% tax adds $2.40. With $5 shipping the subtotal is $31.40. A 10% contingency adds $3.14, bringing the cash required to **$34.54**.

Check the category totals for missing amounts. An incomplete estimate shows what you know so far. Resolve missing quantities, weights and prices before relying on it.

## Estimate filament purchases

Choose **3D print** for each printed section. Enter the part count and material. Under **Print at home**, select **One part** or **Whole batch** to match the slicer report.

- Enter **Weight (g)** and record the file revision and print profile in **Slicer source**. Leave an unknown weight blank.
- If the slicer already included supports, keep **Weight includes supports** checked. Otherwise, enter the extra support weight on the same per-part or batch basis.
- Enter the weight and price of a full spool. **Usable stock (g)** is how much usable filament you already have.
- Give sections that draw on the same stock the same **Shared spool group**. Joining a group adopts its material and supply settings. Changes to those settings apply to the group. The purchase appears once, under the first active item in the group.

Four parts at 25 g each consume **100 g**. From a 1,000 g spool priced at $20, that is **$2 of filament**. With 60 g on hand you still need 40 g, so buy **one $20 spool**. You will have 960 g left. Making another four parts with that stock uses another $2 of material and requires no new spool. These figures assume no extra waste or fees.

For a shop quote, choose **Outsource**. Use the count covered by the quote as the pack size and enter the quoted price for that pack. Add hardware separately only when the shop excludes it.

For Open Stick Modular cases, printed button parts or breakout boards, use the [OpenStickCommunity hardware register](../../reference/openstick-community/) to match source revisions and credits. Weigh or slice your chosen files for your own settings. The example weights here illustrate the arithmetic.

## Review changes and share

Return to Budget after changing dimensions or controls. Rows follow the build and retain your overrides. Check flagged edits against the new design. Re-slice changed parts, then update the row or choose **Confirm estimate** if the numbers still apply. Choose **Reset** on an edited design row to use the original values again. You can restore a removed row or use **Undo** and **Redo** while editing.

Use **Project → Save on device** to keep the build, artwork and private budget together. **Open saved** restores the latest local save. **Previous revision** retrieves the preceding save. Browser storage is local to this device.

Under **Project**, leave **Include prices and notes** off for a shared copy. Turn it on for your own complete backup. File menu exports always omit private budget details.

- **Download project ZIP** includes the editable project and original images. Choose **Open ZIP or JSON…** to reopen a copy.
- **Project JSON** retains image references. Keep the ZIP for moving originals to another device.
- **Export CSV** gives a spreadsheet with the design revision and material quantities. The summary row keeps totals separate from individual costs.
- **Print sheet** downloads an HTML document. Open it locally and use the browser's print command or save it as a PDF.

Check names and descriptions before sharing. Item names, material and stock quantities stay visible. A project ZIP can also contain original image metadata.
