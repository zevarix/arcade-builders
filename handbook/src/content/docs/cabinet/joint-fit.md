---
title: 'Fit a panel and check its fasteners'
description: 'Match side recesses to cabinet blanks, calculate engagement at each end and compare pilot and screw depths with measured stock.'
sidebar:
  order: 12
---

A panel that fits between two cabinet sides can be too short once its ends have to enter the wood. [ArcadeCab’s second build](https://www.arcadecab.com/CabinetPlans2/CabinetPlans2_Ledgers.html) illustrates a base seated in slots with supporting ledgers. In the [studio](../../../), plan the recesses in **Shell → Joinery & cuts**. Pair them with a blank in **Shell → Workshop Ready**.

## Match the ends

![Each end of a 30 inch span enters its side by a quarter inch. The blank measures 30½ inches.](../../../assets/diagrams/ready-engagement.svg)

1. Measure the actual sides. In **Joinery & cuts**, set the mating panel's measured **Stock**. The sheet layout's fallback thickness cannot establish the fit of a joint.
2. Place a [dado, groove or rabbet](../construction/#work-a-stopped-dado) on each side that receives the panel. The width across the recess accommodates the panel thickness. The depth into the side sets the limit on engagement. Use the same rear and bottom datums for left and right.
3. Open **Workshop Ready** and choose **Joints & screws**. For each numbered operation choose the **Mating panel**. Use **Separate part, no width change** only if this cut belongs to something outside the panel schedule. A blank selection leaves the question open.
4. Enter the **End clearance** for that end. This is the gap between the end of the blank and the floor of the recess, measured into the side. Enter zero only when full depth is intended. Changing the mating panel clears this measurement.
5. Review the calculated blank width, the held parts and the cut sequence together. Mark the inside faces. Check the actual inset, shoulder positions and assembly access on a dry fit.

### Work out the blank width

Subtract end clearance from recess depth separately for each side. Add the resulting engagements to the inside span. For an outside width of 31½ inches and two ¾ inch sides, the inside span is **30 inches**.

| Left engagement | Right engagement                | Blank width   |
| --------------- | ------------------------------- | ------------- |
| ¼ inch          | ¼ inch                          | 30½ inches    |
| ¼ inch          | ⅜ inch less ¹⁄₁₆ inch clearance | 30⁹⁄₁₆ inches |
| ¼ inch          | No recess                       | 30¼ inches    |

For the second row, 30 + 0.25 + (0.375 − 0.0625) gives **30.5625 inches**. These examples demonstrate the calculation. Determine allowances from the selected material, tool and test joint. Saw kerf belongs in the sheet layout.

A duplicate end, a direction mismatch, a cut through the side or a missing mating thickness can hold a blank out of the sequence. Check the displayed reason. A short stopped recess may require shaping the end of the blank to leave a shoulder. The width calculation does not create that shoulder. Confirm all offsets relative to the actual panel. The original cabinet plan retains its nominal spans and source operations.

When a recess meets the edge of a supporting ledger or rail, the planner can show the adjusted blank width while keeping the contact warning. Dry-fit the actual support and check tool access. A member extending into the recess still holds the blank. If a front return lacks a thickness in the cabinet schedule, specify its material and measured stock in **Stock → Panel decisions**.

## Settle the corners

Side recesses change the width across the cabinet. **Joints & screws → Corner cuts** deals separately with the length of each panel around the side profile. Choose the two panels at the corner. Check their actual thicknesses before deciding which edge runs through.

![A square butt shortens the base by three quarters of an inch. A quarter-inch rebate reduces that deduction to half an inch.](../../../assets/diagrams/workshop-corners.svg)

For example, at a square **Back → Base** corner, choose **Previous panel through**. The back runs down to the outside of the base. With a **¾ inch** back and a plain butt joint, subtract **¾ inch** at this end of the base. With a **¼ inch** recess in the back and **zero** end gap, the base enters **¼ inch**. The deduction becomes **¾ − ¼ = ½ inch**. Check the other end separately.

- **Next panel through** reverses the arrangement. For a rebate at a square outer corner, measure **Recess depth** into the through panel and **End gap** at the mating end. The difference must leave positive engagement. Use a separate measured detail for an angled or inside rebate.
- **Miter both edges** shows each bevel from square. Measure from the outside face. A positive bevel shortens the inside face. Confirm the setup on matching scrap.
- Use **Separate or open edge** for an independent edge. **Review both ends** keeps the decision open. Lengths with unresolved ends are provisional.
- **Total trim deduction** shortens the second panel for installed trim. **Extra blank length** adds roughing stock. Empty fields make no adjustment. Enter a measured zero when the deck trim takes up no length. Check custom profiles, inserts and supports against the actual assembly.
- On a cabinet with rounded or chamfered side corners, unchanged sharp corners stay cuttable as long as the side outline traces uniquely to the shell spans. Side dado and groove checks align against the surviving tangent-shortened spans, and each resolved [corner closure](../geometry/#specify-rounded-and-stepped-corners) applies its tangent setback, extra setback and end-joint engagement exactly once. Any corner left **Reference only**, **Held**, **Stale** or **Ambiguous** keeps its adjoining blanks out of cutting output even when inclusion is requested. Stepped front returns unlock for side-recess pairing once their independent stock thickness is entered under **Joinery & cuts → Corners & stepped returns**.

## Check a fastener group

![Penetration starts at the receiving face. The pilot and the screw tip each leave a separate amount of stock.](../../../assets/diagrams/ready-penetration.svg)

In **Joints & screws**, use **Check fasteners** for each screw row, bracket or counted member attachment. Follow the selected hardware manufacturer's measurement convention when converting nominal dimensions into the following installed distances.

- **Head seat to tip** runs from the seated bearing surface to the tip. **Head seat to target** covers the distance from the same surface to the receiving material. Include the actual effects of any washer, bracket or countersink.
- **Receiving thickness** is the stock available on that path. **Pilot into target** starts at the receiving face. Check the full drilling depth, including any drill point.
- **Major diameter** measures across the outside of the threads. Compare the pilot, head and tool access separately. A clearance hole and a pilot for thread engagement serve different purposes.

For example, a tip ¾ inch from its seat, with ½ inch before the target, penetrates **¼ inch**. In ¾ inch receiving stock that leaves **½ inch** beyond the tip. A ⅜ inch pilot in that same target leaves **⅜ inch** beyond the hole. If the tip or pilot reaches the far face, review the actual projection and anything on the other side.

Read the result above the dimensions. **Projecting tip** means the tip passes the far face. A 1½ inch screw with ½ inch before the target projects ¼ inch through ¾ inch stock. **Short pilot** means the pilot ends before the screw tip. **Unknown measurements** means a dimension still needs measuring. Even when the tip and pilot are within stock, check the remaining warnings and verify the fit on scrap.

For a positioned row, compare the first and last centers, pitch and nearest outline gap against the drawing. The comparison uses the larger of the entered major diameter and the planned pilot diameter to look for overlaps. A counted member attachment alone provides no hole coordinates. Verify every pilot on the actual part. Under **Manual pilot review**, record locations, spacing, edge distance and interference. Changing any dimension in the fastener check clears that manual review. Edits to this worksheet leave the original drilling operations unchanged.

Check fastener and pilot specifications, spacing, intentional through-bolts, tool access, holding strength and loads independently. Test on matching scrap, then [record the physical trial](../plans/#check-the-framing-on-the-actual-build) for the corresponding build.
