---
title: 'Build budget'
description: 'Turn your controller and cabinet into a shopping list, price whole packs and filament, and share quantities without private quotes.'
sidebar:
  order: 4.5
---

In the [studio](../../../), choose **Budget** above the drawing. The bill of materials starts with the parts in your design. **Totals** breaks down the build value and required purchases by category. **Costs** adds tax, shipping and contingency. Enter your own prices. The studio works offline once loaded and never requests a quote from a vendor.

## Start with the right build

Choose the scope in the toolbar.

- **Controller** uses the current panel and its controls.
- **Cabinet** covers the shell, player stations, display mechanism and installed equipment. A removable deck adds a separate blank. An integrated deck replaces the ledge allowance. Exclude motors or controls already in a kit. Open a cabinet first.
- **Combined** includes the cabinet and its mounted deck, occupied dock positions or saved controller snapshot. If there is no attached controller, it counts the player layout. With neither, it uses the current panel. Two occupied positions count as two physical controllers, even if both use the same design.

Items you add manually stay in every scope. Check those rows when switching between builds.

Select a row to see its source in **Item**. Use the **pencil** to edit a row directly or the **trash can** to remove it from totals. Confirm removal, then use **Undo** or choose **Excluded → Restore item** to bring it back. Both shortcuts work with a keyboard or touch.

Quantities in the table are rounded for reading. Select the item and expand **Exact quantities and source** for the stored values, position IDs and design revision. The pricing units stay fixed when switching display units. Stock and finish use square feet, trim uses feet, and artwork uses roll inches or a sheet count. Without a saved workshop, **Sheet stock** gives an area estimate. Lay out the blanks with the correct thickness and cutting allowances before buying sheets. If several blanks share a sheet, you can remove their individual stock rows and add a single row for the verified sheet count. With a matching [Workshop Ready](../../cabinet/workshop/) record saved on this device, Cabinet and Combined use the workshop purchase list in place of the generic shell stock estimate. Check excluded parts and unknown prices before ordering. A partial layout can understate the required sheet count. After changing material or grain, save the workshop again and review changed quantities before reusing a quote.

A workshop with two sheet sizes groups purchases by material, thickness and dimensions. Price each size separately. If the wider sheets carry the cabinet sides, check that both sides appear in the layout before accepting its quantities.

For [artwork](../artwork/#prepare-the-print-package), check the roll or sheet layout. It already includes the planned margins and layout waste.

## Reconcile the shopping list

Choose **Budget → Shopping list**. From **Workshop Ready → First build**, save on device before choosing **Shopping list** so Budget can use that workshop revision. Check the scope at the top. Choose **Combined** in Budget to see both detachable sticks and the shared receiver.

Use a status button to filter items. Search by item or position, such as **Player 2**. A shared control row shows the whole demand across matching positions, even when only one position matches the search.

- **Still to select** flags missing quantities, unknown kit supply or a receiver allowance that needs a decision. Choose **Budget item** to review a row. Resolve workshop stock in Workshop Ready and save again.
- **To buy** shows the packs still needed after stock, kit credit and current orders. A missing price stays unknown. A partial sheet layout needs review before you place an order.
- **On order** means enough packs are on the way. **On hand or received** means existing stock or a recorded delivery covers the remainder. **Via kit plan** points to demand handled elsewhere in the kit. Check the bundle and any extras separately.
- **Review changes** flags changed estimates, orders or supply problems. Confirm changed items in Budget first. Recheck earlier orders in **Purchases** before counting them again.

For example, the two Dock Compact 32 sticks need **12 action buttons** together. With **3 on hand** and **4 per pack**, Budget calls for three packs. Choose **Purchases** on that row and record two ordered packs. The list now shows **one pack left**. Update the same order when it arrives. Keep those delivered packs out of **On hand** to avoid counting them twice. The budget estimate stays unchanged.

Expand **Hardware** to check model decisions by installation position. A substitute still needs review in [Workshop Ready](../../cabinet/workshop/). Recording a model leaves the stock count and fit checks unchanged.

When a cabinet models a [rear TV stand](../../cabinet/display-and-ventilation/#plan-a-rear-tv-stand-for-an-open-pedestal) on an external display, Budget counts the display (`display:main`), the floor stand (`display:stand-floor`) or attached upright (`display:stand-upright`), VESA mounting hardware (`display:vesa-hardware`), rear shell attachment hardware (`display:stand-attachment`, attached only) and optional non-structural cable cover (`display:cable-cover`) once each. Example references and unverified VESA or attachment fasteners keep an unknown quantity (`Still to select`) until measured, while purchased assemblies and builder-measured stock distinguish confirmed rows. When a matching Workshop Ready record is saved on this device, confirmed `shop:part:V2*` rows replace the matching `display:*` stand rows so nothing is counted twice. Switching between floor stand, attached upright, plain room target and cabinet-mounted display updates the budget revision and drops obsolete rows from active totals and shopping lists (moving any saved quotes on removed IDs to **Excluded · Outside build**).

**Print private list** downloads an offline HTML copy with the list ID, design revision and all active items, including those hidden by the filter. It includes stock descriptions, order counts and hardware models. Check those details before sharing. Reopen the list after changes and compare list IDs before using an older copy.

## Compare shopping plans and reconcile baskets

![After stock and orders, one four-pack covers the last button. Compare delivered costs and keep order details private.](../../../assets/diagrams/procurement-basket-reconciliation.svg)

First count the packs you still need. Then compare what each basket costs **after shipping**. Shopping & Procurement Studio keeps dated catalog prices (`catalog-reference`) and your own quotes (`private-quote`) offline. You can export an order list by supplier without sending your design to a retailer. Shared designs omit prices and orders by default.

### Worked pack-rounding, partial-receipt and cancellation arithmetic

Subtract stock, matched kit contents and confirmed orders once. Count received items as part of their original order. Planned orders, cancelled quantities and unknown kit contents give no credit. Round the remaining demand up to whole packs.

1. **Gross demand minus existing supply:** On a two-stick dock build calling for **12 action buttons** (`gross = 12`) with **3 on hand**, `12 − 3 = 9` units remain. At **4 buttons per pack**, `9 ÷ 4` rounds up to **3 packs** (`12` units bought, **3 surplus**).
2. **Manual order recorded:** Placing an order for **2 packs** commits `8` units (`2 × 4`) at their frozen pack size and pack price. `12 − 3 − 8 = 1` unit remains, which rounds up to **1 pack left** (`+3` surplus).
3. **Partial receipt (never double-counted):** When 1 of those 2 ordered packs arrives, recording the partial receipt moves `4` units from committed to received (`4` committed + `4` received = `8` accounted units). Remaining demand stays **1 pack left**. Keep delivered packs out of **On hand** so they are never subtracted twice; **installed** hardware status stays tracked separately from received deliveries.
4. **Cancellation preserves delivered packs:** Cancelling the remaining open pack keeps the `4` already-received units and releases the unreceived `4` units: `12 − 3 − 4 = 5` units remain → **2 packs left** (`+3` surplus).
5. **Final receipt reaches zero demand:** Re-ordering those 2 packs and marking them received brings total supply to `3` on hand + `12` received = `15` units (**0 packs left**, **3 oversupply**). Exports then report an explicit **Zero remaining packs to buy** state while preserving the build revision and recorded order history.

### Consolidated versus split delivered-cost comparison

Comparing baskets offline evaluates exact pack rounding, per-item minimum pack counts, quantity price breaks, stock caps, discounts, per-supplier shipping, free-shipping thresholds, minimum-order shortfalls, tax and contingency without converting across currencies:

- **Shipping-flip (consolidated wins):** Suppose Supplier A totals `$106.00` in merchandise with free shipping over `$100.00` (`$0.00` shipping → **`$106.00` delivered**). Splitting the same parts across Supplier A (`$56.00` + `$11.95` shipping) and Supplier B (`$42.00` + `$8.50` shipping) drops merchandise by `$8.00` to `$98.00`, but two shipping fees add `$20.45` for **`$118.45` delivered**. Consolidating at Supplier A saves **`$12.45` delivered** despite the higher item subtotal.
- **Split wins:** If Supplier B instead beats Supplier A by `$26.00` on merchandise while charging `$8.50` shipping (and Supplier A already pays `$11.95` shipping below its threshold), splitting saves **`$17.50` delivered** after both shipping fees.
- **Honest unknowns and separate currencies:** Quotes with blank prices, missing supplier shipping terms or mixed currencies (such as `USD` and `EUR`) are never assumed to be zero or auto-converted. Each currency stays in its own total, and suppliers below their minimum-order subtotal show the exact shortfall.

### Preview substitutions without changing hardware fit

Before applying a shopping plan, preview the exact per-line and per-supplier cost, pack and surplus deltas. Applying a basket updates selections reversibly in one step so **Undo** or restoring the previous quote reverts cleanly. Unverified substitutes, expired, retired or out-of-stock offers, incompatible units and mismatched hardware variants (such as `.110"` versus `.187"` quick disconnects or a different button bore) are held out of automatic comparison so a lower price never silently overrides electrical or mechanical compatibility.

### Export complete supplier lists safely

Both the **Procurement CSV** and the **Offline printable shopping sheet (HTML)** always export **every active requirement** in scope even when a status or search filter is active in the studio, and produce a clear **Zero remaining packs to buy** reconciliation when every line is covered or received.

- **Shared design export (default):** Omits private quotes, supplier names and terms, order details, prices, currencies, notes and private URLs. Only neutral design requirements, canonical variants, positions and pack quantities appear.
- **Private order list (explicit opt-in):** Adds selected supplier, SKU and options, quote source (`catalog-reference` or `private-quote`), gross need, on hand, kit credits, committed and received units, packs to buy, surplus, unit and pack prices, line subtotals, separate per-supplier shared charges (without double-counting item sums), quote date, unresolved reasons, recorded orders, build revision and validated `http://`/`https://` seller links. CSV cells neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@` and fullwidth equivalents), and HTML sheets escape all markup with zero external scripts or network calls.


## Price the cabinet electronics

In **Cabinet** or **Combined**, compare the rows with [Electronics Studio](../../cabinet/electronics/). Attach a device to an existing part to keep its original row, price and stock. One supply with two output rails still counts as one supply. Check separately listed encoders, audio hardware and lighting against the assemblies you own.

A separate LED strip with two 12-inch segments calls for 2 feet. Matching connector names count once per named harness, otherwise once per lead. Use distinct harness names for the two detachable sticks. Check whether the quoted connector includes both halves.

For a linked Wiring lead, a measured cabinet cut takes priority over the Wiring length plus slack. The route estimate fills a missing length only when the endpoints, turns and service loop are complete. Check unknown quantities and actual cuts before buying cable.

For the remaining leads, [Auto-wire](../wiring/#estimate-lengths-on-a-panel) can provide panel estimates. **Hookup wire · estimate** includes planning lengths when each lead has a measurement or estimate. A missing length can leave the quantity unknown. **Wire terminations · allowance** counts two ends per lead. **Harness connectors · allowance** groups plug labels by encoder and leaves out connections already counted in Electronics. Compare these allowances with the actual terminals and connector sets before pricing them.

## Arcade kits

Choose **Arcade kits** in the Budget toolbar. Pick the **Happ 60-in-1** bundle or the **Four-player parts plan**. [Check the inventories and source links](../../reference/arcade-kits/) before ordering. The second plan uses individual quotes.

1. Set **Players** and check the optional parts. Changing four players to two reduces the action buttons from 24 to 12 and the joysticks from four to two. The encoder stays at one.
2. Review **Count matching controls toward the design**. When a generic control matches, the preview names the design row. Clear the option if you need extra stock. Specific profiles and different hole sizes require your own match. Changing a matched name, category or unit clears the match for review.
3. Review the active rows and the change to purchases. **Apply kit** commits the whole change. **Cancel** leaves your budget untouched.
4. Use the pencil on the bundle row to enter a single pack price and quote date. Included quantities appear on the component rows. Only units beyond the allowance need separate prices. Removing the bundle means you must check each component's supply again.

On a component, set **Supply** to **Included**, **Buy separately**, **Owned** or **Unknown**. For **Included**, enter the number in one bundle. **Owned** covers the entire requirement. For partial stock, choose **Buy separately** and set **On hand**. An unknown supply stays unresolved even if you record a tentative price.

Use **Counts toward** to match a component to an existing design row. For example, a kit with 12 buttons covers 12 of 14 matching buttons. The design still calls for 14, and its price applies to the remaining two. Put prices and stock for the first 12 on the kit. A match changes the shopping list only. Confirm fit, mounting and wiring independently.

- Change the name and supply to substitute a component. An edited quantity stays fixed as player counts change. Use **Reset** to resume automatic quantities. Supply and matching settings are separate. You can mark a component **Optional** to make it available as a checkbox when you reopen **Arcade kits**.
- To add a component, choose **Add item** and check **Add to** with your kit name. Without that option, the item stays in the project when you replace the kit.
- Select the coin door or mechanism and choose **Use decorative door** or **Use working door**. Review the change before replacing its quote. A decorative front cannot accept coins.
- Reopen **Arcade kits** to change player count or **Detach as a custom copy** to name your version. Your edits stay in the project. The original preset remains available. Picking a fresh preset or removing a kit clears its row edits after confirmation. **Undo** restores the previous kit.

## Price a row

1. Select a row and choose **Edit item**. To substitute a part, change the name, unit and quantity. These changes affect the budget only.
2. Enter **On hand**, **Units per pack** and **Pack price**. Use a pack of 1 for a single item. A blank price means unknown. Enter zero only for a confirmed zero cost.
3. Add a waste percentage if needed. Record the vendor, URL, quote date and notes so you can check the price later.
4. Choose **Apply** to recalculate the estimate or **Cancel** to discard your changes.

For example, 12 buttons at $3 each have a **$36 build value**. If you already own four, the remaining eight cost **$24 to buy**. A spare display can also have a replacement value and cost nothing to buy today.

Waste increases the quantity needed before the studio subtracts usable stock. Purchases round up to whole packs. If eight buttons remain and they come in packs of six at $18, buy two packs for $36. You will have four buttons left over.

## Add tax and delivery

**Partial** totals include only known amounts. **Unknown** means there is no applicable quote or quantity for that amount. A zero purchase can mean every required pack is already on hand, even when the build value is unknown. Enter a price of zero for a confirmed free part.

If you have all six buttons but still need eight unpriced items, **Purchases** remains **Unknown**. Entering $15 for shipping shows the delivery charge. Tax, contingency and **With extras** stay unknown until you can estimate purchases.

Open **Costs → Edit costs**. Use one currency for all quotes. Changing the currency clears prices, quote dates and shipping after confirmation. Enter the new amounts yourself.

The studio rounds each cost to the currency's minor unit. It adds tax to purchases, then adds shipping. Contingency applies to that sum. For the $24 button purchase, 10% tax adds $2.40. With $5 shipping the subtotal is $31.40. A 10% contingency adds $3.14, bringing the cash required to **$34.54**.

Check the category totals for missing amounts. An incomplete estimate shows what you know so far. Resolve missing quantities, weights and prices before relying on it.

## Estimate filament purchases

Choose **3D print** for each printed section. Enter the part count and material. Under **Print at home**, select **One part** or **Whole batch** to match the slicer report.

- Enter **Weight (g)** and record the file revision and print profile in **Slicer source**. Leave an unknown weight blank.
- If the slicer already included supports, keep **Weight includes supports** checked. Otherwise, enter the extra support weight on the same per-part or batch basis.
- Enter the weight and price of a full spool. **On hand (g)** is how much usable filament you already have.
- Give sections that draw on the same stock the same **Shared spool group**. Joining a group adopts its material and supply settings. Changes to those settings apply to the group. The purchase appears once, under the first active item in the group.

Four parts at 25 g each consume **100 g**. From a 1,000 g spool priced at $20, that is **$2 of filament**. With 60 g on hand you still need 40 g, so buy **one $20 spool**. You will have 960 g left. Making another four parts with that stock uses another $2 of material and requires no new spool. These figures assume no extra waste or fees.

For a shop quote, choose **Outsource**. Use the count covered by the quote as the pack size and enter the quoted price for that pack. Add hardware separately only when the shop excludes it.

For Open Stick Modular cases, printed button parts or breakout boards, use the [OpenStickCommunity hardware register](../../reference/openstick-community/) to match source revisions and credits. Weigh or slice your chosen files for your own settings. The example weights here illustrate the arithmetic.

## Review changes and share

Return to Budget after changing dimensions or controls. Rows follow the build and retain your overrides. Check flagged edits against the new design. Re-slice changed parts, then update the row or choose **Confirm estimate** if the numbers still apply. Choose **Reset** on an edited design row to use the original values again. You can restore a removed row or use **Undo** and **Redo** while editing.

### Price custom hardware

If Hardware shows **Custom dimensions**, Budget separates that control from matching catalog parts. For example, price two identical buttons at $4 each. Change one outer diameter beyond the listed size. The unchanged button keeps the $4 price, and the resized button gets a separate row for its reference, diameter and bore. Enter a quote for that size. Matching custom sizes share a row.

Restore the reference dimensions to use the original quote again. When a quoted size disappears, its saved price moves to **Excluded** with the label **Outside build**. It stays out of totals until that size returns. Check **Review changes** for any quantity overrides when a group changes.

### Catalog references, curated offers and private quotes

Canonical part and variant IDs selected in [Hardware](../components/#hardware-catalog-browser-and-comparable-parts) or Mounting carry into Budget rows without overwriting manually added rows or user-entered quotes:

- **Offline curated offer snapshots:** Public seller links (Focus Attack, Retro Arcade Crafts, Brook Official Store) link strictly by canonical `variantId`, label what ships by default versus `paid-addon` or `sold-separately`, and show dated `catalog-public` reference prices only where directly verified. The studio runs offline with no live price refresh, tracking parameters or automatic cart creation.
- **Manual entries and private quotes stay local:** Custom supplier rows, personal pricing (`private-quote`) and order notes remain in your local browser storage and stay omitted from shared project exports unless **Include budget prices and notes** is enabled.

### Save and share

Use **Project → Save on device** to keep the build, artwork and private budget together. **Open saved** restores the latest local save. **Previous revision** retrieves the preceding save. Browser storage is local to this device.

Open [Project Studio → Purchases](../project/#order-only-the-missing-packs) to record orders and download the missing packs as a CSV. For a private project backup that includes orders, use **Backup** there and enable all three privacy options.

Under **Project**, leave **Include budget prices and notes** off for a shared copy. Turn it on to include private budget details in the following exports.

- **Download shareable ZIP** includes the editable project and original images. With private budget details selected, it changes to **Download ZIP with budget details**. Neither quick export includes the workshop record. Choose **Open ZIP or JSON…** to reopen a copy.
- **Project JSON** retains image references. Keep the ZIP for moving originals to another device.
- **Export CSV** gives a spreadsheet with the design revision and material quantities. The summary row keeps totals separate from individual costs.
- **Print sheet** downloads an HTML document. Open it locally and use the browser's print command or save it as a PDF.

Check names and descriptions before sharing. Item names, material and stock quantities stay visible. Shared projects also retain the kit name, public inventory sources and component matches. Keep personal supplier information in the private quote fields. A project ZIP can also contain original image metadata.
