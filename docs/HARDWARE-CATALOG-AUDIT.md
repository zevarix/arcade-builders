# Hardware catalog & preset audit (`#771` / `#783`)

This document records the Campaign `#771` hardware catalog delta, reviewed control and encoder matrices, the repeatable offline store review runbook, and the complete 51-preset Gallery + 5 fight-stick reference audit.

All hardware catalog entries remain **planning references only** — never qualified drilling templates, physical fit certifications, or live pricing feeds.

## 1. Campaign `#771` catalog delta summary

| Dataset / module | Record counts | Notes |
| --- | --- | --- |
| `hardware/catalog.mts` (`hardwareCatalog`) | **96** manufacturer hardware profiles | Preserved unchanged; linked from supplier records via `catalogProfileId` without duplicating measured geometry. |
| `hardware/supplier-catalog.mts` (`supplierCatalogDataset` v1) | **43** evidence records · **33** parts · **41** canonical variants · **16** public offers | Aggregates base seeds (`#779`), American/Japanese/Korean/Baolian/Cherry controls (`#780`), Brook Gen-5 series & cable (`#781`), and curated seller offers & bundles (`#782`). |
| `editor/fightstick-references.mts` | **5** editable fight-stick reference archetypes (**58** controls, **54** profiled buttons/auxiliaries) | Every button/aux `hardwareProfileId` resolves in both `hardwareCatalog` and `supplierCatalog.findByCatalogProfile(...)`; all five pass `inspectDesign(design) === []`. |
| `editor/legend-catalog.mts` (`legends`) | **51** Gallery cabinet presets (**604** controls) | Zero regressions; existing presets remain explicitly manual/unlinked while `dock`, `dock-32`, and `dock-43` support independent per-player catalog assignments. |

### 1.1 Reviewed control family matrix (`controlCoverageMatrix` in `hardware/american-parts.mts`)

| Family | Manufacturer | Branded | Status | Reused `hardwareCatalog` profiles | Added variant IDs | Switch / terminal distinction | Preserved `#16`/`#250` discrepancies & `#90`/`#730` holds |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Suzo-Happ | Suzo-Happ | Yes | `added-new` | None (had handbook identification in `suzo-happ.md` only) | `suzohapp-ultimate-concave-h-187`, `suzohapp-ultimate-concave-v-187`, `suzohapp-competition-convex-58-9610-l`, `suzohapp-competition-convex-58-9616-l`, `suzohapp-super-50-6084-00`, `suzohapp-competition-50-6070-160`, `suzohapp-competition-50-6070-101` | Separates `50-6070-160` (switches included) from `50-6070-101` (excluded), horizontal `58-91XX-LSH` vs vertical `53-9200-XX`, and levered Super switches. | Current `58-9610-L`/`58-9616-L` pages state a longer design without added length or cutover date; shared `3.60 × 3.15 in` plate / `3.00 × 2.60 in` bolt spacing across Super/Competition is not a drilling template; modern factory switches moved away from Cherry. |
| Industrias Lorenzo | Industrias Lorenzo | Yes | `reused-and-extended` | `il-a0211`, `il-a0213`, `il-a03442` (reuses base part `il-psl-l`) | `il-psl-l-bare`, `il-psl-l-d44x-187`, `il-psl-lcv-d44x-187`, `il-eurojoystick-2-d44x-187` | Separates bare `il-psl-l-bare` (`excluded`, no terminals) and drawing seed `il-psl-l-a0211-body` (`optional`) from Cherry D44X `.187"` fitted variants. | M28 `28.5 mm` nominal opening stays distinct from Suzo-Happ `1-1/8 in` (`28.575 mm`); IL A03442 PDF p. 2 right half-span conflicts with overall hole spacing; never merge with Suzo-Happ Competition. |
| Cherry / ZF | ZF Electronics (Cherry) | Yes | `added-new` | None | `cherry-d44x-187`, `cherry-d44x-250`, `cherry-d44y-187-lever` | Standalone switches (`not-applicable`): `D449-R1AA-CF` (`.187"` straight pushbutton), `D449-V3AA`/`V1AA` (`.250"` pushbutton), `D449-R1LD` (`.187"` `26.6 mm` joystick lever). | ZF coding assigns `R1` to `4.8 × 0.5 mm` (`.187"`) and `V1`/`V3` to `6.3 × 0.8 mm` (`.250"`); always verify stamped housing code and terminal boot clearance. |
| Qanba | Qanba | Yes | `reused-and-extended` | `qanba-gravity-ks-30`, `qanba-gravity-kt-30` | `qanba-gravity-ks-30-110`, `qanba-gravity-kt-30-110` | Integral Omron mechanical switches (`.110"` / `2.8 mm`, `included`). | KS publishes `30.0–30.5 mm` compatibility range rather than one nominal bore; KT official page omits hole/thickness limits while third-party insert copy lists `30.2–30.5 mm` and `2.5–5 mm` (unconfirmed). |
| Crown / Samducksa | Crown (Samducksa) | Yes | `reused-and-extended` | `crown-sdb-203-30`, `crown-309mj` | `crown-sdb-203-30-110`, `crown-309mj-187` | SDB-203-30 includes Cherry MX Speed Silver (`.110"`); CWL-309MJ includes four individual `.187"` microswitches (needs `.187"`-to-5-pin lever adapter for 5-pin cables). | SDB-203 drawing prints `10 mm` max in English vs `16 mm` in Korean (`panelThicknessMm: null`); CWL-309MJ prints `4.90 mm` collar height without a panel opening diameter; sibling sheets (`385`, `398`, `389`, `373`) carry heading/elevation mismatches. |
| IST Solution | IST Solution | Yes | `reused-and-extended` | `ist-alpha-49s` | `ist-alpha-49s-187` | Kailh MI2715 individual switches exposing 8 `.187"` pins (not a native 5-pin JST PH header). | Product table notes `2–3 mm` measurement variation on `37 mm` body height (excluding grip/neck); sibling Alpha models (`45R`/`47C`/`N`) use different switches and height exclusions. |
| Sanwa Denshi | Sanwa Denshi | Yes | `reused-and-extended` | `sanwa-obsf-30`, `sanwa-obsf-24`, `sanwa-jlf-tp-8yt` (reuses base part `sanwa-obsf-30`) | `sanwa-obsf-30-110`, `sanwa-obsf-24-110`, `sanwa-jlf-tp-8yt-5pin` | OBSF-30/24 include SW-68 (`.110"`); JLF-TP-8YT includes 5-pin JST PH TP-MA PCB (ball top excluded). | Official OBSF pages omit minimum thickness, flange/cap dimensions, and explicit tab width; OBSC-24 shop page (`30 ± 0.1 mm`) conflicts with 2020–21 catalog (`24 mm`); JLF lists `85 × 40 mm` span only. |
| Seimitsu | Seimitsu | Yes | `reused-and-extended` | `seimitsu-ps-14-g`, `seimitsu-ls-32-01-ss` | `seimitsu-ps-14-g-110`, `seimitsu-ls-32-01-5pin` | PS-14-G includes `.110"` switch; LS-32-01 includes 5-pin JST PH PCB (verify pin-1 orientation on Sanwa cables). | Inspected PDFs carry no printed revision ID; verify 2023 LS-32 retaining-ring change; 2009 post reported `91.6 × 65 mm` SS plate vs `91.6 × 59 mm` drawing, with connector tips `45.5 mm` from shaft. |
| Baolian | Baolian | Yes | `reused-and-extended` | `baolian-round-locking-iii-click` | `baolian-locking-iii-30-110` | Integral click switch (`.110"` / `2.8 mm`); verify 8-digit order code (`10113900–10113906` click vs `10113907–10113913` no-click). | Rev 1.1 body drawing omits panel opening and thickness limits (`38.3 mm` free clip span and `29.66 mm` body are not cutouts); sibling short-travel ordering table stops at `10123035` while web lists `10123036`. |
| Unbranded "Happ-style" / "American-style" | Unbranded / Generic | No | `distinction-only` | None | `generic-happ-style-unbranded` | `switchIncluded: "unknown"`, `terminals: ["unknown"]`. | Zero manufacturer evidence; never inherit Suzo-Happ (`28.575 mm`) or IL (`28.5 mm`, M28) cutouts, nut dimensions, or Cherry D44X switch specs. |

### 1.2 Brook Gen-5 fighting boards & standalone cable (`hardware/brook-encoders.mts`)

Every Brook model keeps isolated platform claims, connectors, breakout requirements, firmware notes, and layout drawing provenance (`verifyBrookModelIsolation()` passes with `[]`). No board bundles a wiring harness or USB cable, and all physical host trials remain `not-tested`. Firmware updates via Brook Fighting Board Center require Windows or macOS with Google Chrome (Linux and mobile browsers unsupported).

| Canonical variant ID | Model & dimensions | Mode & connectors | Vendor-claimed platforms (physical trial `not-tested`) | Model-isolated caveats & conflicts |
| --- | --- | --- | --- | --- |
| `brook-gen5-full` | Gen-5 Fighting Board (`96.01 × 45.01 mm`, `33 g`, MPN `ZPM0054`) | Wired; pre-soldered 20-pin header, screw terminals, 4-pin JST PH, USB-B | PS5, PS4, Switch 2, Switch, PC (XInput) | **ONLY** model linked to `gen-5-layout.png`; mounting centers still require physical verification; PS5 requires USB Communication Method setting. |
| `brook-gen5-mini` | Gen-5 Mini (`40.64 × 40.64 mm`, `4 g`) | Wired; solder pads only (no 20-pin header or screw blocks) | PS5, PS4, Switch 2, Switch, PC (XInput) | Requires soldering/breakout; **PS5 Bluetooth must be off** unless optional Bluetooth module is installed; no layout drawing. |
| `brook-gen5x-full` | Gen-5X Fighting Board (`96.01 × 45.01 mm`, `33 g`) | Wired; pre-soldered 20-pin header, screw terminals, 4-pin JST PH, USB-B | PS5, Xbox Series X\|S, Switch 2, Switch, PC (XInput) | Excludes PS4 and Steam Deck; does **not** inherit `gen-5-layout.png`; no separate Gen-5X layout drawing published. |
| `brook-gen5x-mini` | Gen-5X Mini (`40.64 × 40.64 mm`, `4 g`) | Wired; solder pads only (no 20-pin header or screw blocks) | PS5, Xbox Series X\|S, Switch 2, Switch, PC (XInput) | Requires soldering/breakout; **PS5 Bluetooth must be off** unless optional Bluetooth module is installed; excludes PS4. |
| `brook-gen5w-full` | Gen-5W Wireless (`96.01 × 45.01 mm`, `33 g`) | Wireless + wired (`1.4 ms` wired claim, `5–8 m` rec / `10 m` max); 20-pin header, 4-pin JST PH, USB-B, JST `2.0 mm` battery, antenna | PS5, PC, Steam Deck (excludes PS4, Xbox Series X\|S, Switch, Switch 2) | **Preserved battery inclusion conflict:** hero copy states rechargeable lithium battery included, while Specifications "Include" list omits battery and FAQ requires separate `3.7 V` (`≥ 1800 mAh`) JST `2.0 mm` lithium battery (verify polarity) or `18650` holder. |
| `brook-fighting-board-cable` | Standalone Fighting Board Cable (harness part `part-brook-fb-cable`) | `20-pin-header`, `5-pin-jst-ph`, `4-pin-jst-ph`, `.110-quick-disconnect` | Accessory (sold separately from all boards) | `.110"` quick-disconnects only (not `.187"`/`.250"`); does not plug directly into Mini solder-pad boards without a soldered header/breakout. |

### 1.3 Curated public seller offers & bundles (`hardware/supplier-catalog.mts` & `hardware/supplier-offers.mts`)

| Offer ID | Seller | Canonical `variantId` | Match status | Availability | Observed `catalog-public` snapshot (`2027-01-01` unless noted) | Key inclusions / caveats |
| --- | --- | --- | --- | --- | --- | --- |
| `sanwa-shop-obsf-30` | Sanwa Denshi Official Shop | `sanwa-obsf-30-sw68` | `exact-match` | `unverified` | Omitted (`2026-12-12`) | Official store listing with SW-68 microswitch; confirm color/stock manually. |
| `fa-brook-gen5-full` | Focus Attack | `brook-gen5-full` | `exact-match` | `in-stock` | `USD 74.95` | Bare board only; harness and USB cable tagged `sold-separately`. |
| `rac-brook-gen5-full` | Retro Arcade Crafts | `brook-gen5-full` | `exact-match` | `sold-out` | `USD 80.00` | Multi-seller comparison for exact same variant; preserves copy Switch 2 omission note. |
| `brook-store-fighting-board-cable` | Brook Official Store | `brook-fighting-board-cable` | `exact-match` | `sold-out` | `USD 17.99` | Includes 20-pin `.110"` + 4-pin L3/R3/Touchpad harnesses; encoder `sold-separately`. |
| `fa-usa-wire-bundle-offer` | Focus Attack | `fa-usa-wire-bundle` | `kit-bundle` | `sold-out` | `USD 18.95` | Mixed `.187"`/`.110"` 22 AWG discrete leads + 4-pin harness; strip 2–3 mm ends for screw blocks; wire lengths unstated. |
| `fa-ufb20pin-harness-offer` | Focus Attack | `fa-ufb20pin-harness` | `exact-match` | `in-stock` | `USD 12.95` | 20-pin `.110"` + 5-pin JST PH lever plug; 4-pin L3/R3/Touchpad harness `sold-separately`. |
| `fa-187-to-5pin-lever-adapter-offer` | Focus Attack | `fa-187-to-5pin-lever-adapter` | `exact-match` | `unverified` | Omitted | Lever-only adapter (5-pin JST PH → 4× `.187"` lever switches); not a pushbutton adapter. |
| `fa-neutrik-nausb-w-ab` | Focus Attack | `neutrik-nausb-w-ab` | `option-dependent` | `unverified` | Omitted | Category reference for reversible NAUSB-W USB A/B D-series feed-through; finish/boot option-dependent. |
| `fa-sanwa-obsf-30-black` | Focus Attack | `sanwa-obsf-30-110` | `exact-match` | `unverified` | Omitted | Black OBSF-30 snap-in with `.110"` SW-68 microswitch. |
| `fa-il-psl-l-blue-bare` | Focus Attack | `il-psl-l-bare` | `exact-match` | `unverified` | Omitted | Same URL as fitted offer, split by `selectedOptions` (`No Microswitch` / bare body). |
| `fa-il-psl-l-blue-d44x-187` | Focus Attack | `il-psl-l-d44x-187` | `exact-match` | `unverified` | Omitted | Same URL as bare offer, split by `selectedOptions` (`Cherry D44X .187"` `paid-addon`). |
| `fa-suzohapp-concave-p1-white` | Focus Attack | `suzohapp-ultimate-concave-h-187` | `option-dependent` | `unverified` | Omitted | Imprinted P1 concave long-stem; switch brand/width option-dependent. |
| `rac-sanwa-diy-kit-offer` | Retro Arcade Crafts | `rac-sanwa-diy-kit` | `kit-bundle` | `unverified` | Omitted | JLF-TP-8YT + OBSF-30/24 + unspecified USB encoder board; confirm counts/PCB live. |
| `rac-baolian-buttons-collection` | Retro Arcade Crafts | `baolian-locking-iii-30-110` | `option-dependent` | `unverified` | Omitted | Collection URL spanning multiple Baolian series; verify exact SKU before matching. |
| `rac-fightbox-m8-offer` | Retro Arcade Crafts | `rac-fightbox-m8-controller` | `kit-bundle` | `unverified` | Omitted | Finished Baolian-equipped FightBox M8; internal PCB depends on platform edition. |
| `rac-fightbox-r8-mk-offer` | Retro Arcade Crafts | `rac-fightbox-r8-mk-unverified` | `unavailable` | `unverified` | Omitted | Explicitly preserved as unavailable/unverified during review; zero invented options or prices. |

---

## 2. Repeatable offline store review & update runbook

Aligned with `supplierCatalogReviewGuide` (`version: 1`, `lastReviewedOn: '2027-01-01'`) in `hardware/supplier-offers.mts`.

- **Cadence:** Quarterly manual review, or immediately when a cited manufacturer part, board revision, or seller listing changes.
- **Hard policy invariants:** `offlineOnly: true` · `automaticPriceRefresh: false` · `automaticCartCreation: false` · `trackingParametersAllowed: false` · `thirdPartyAssetsCopied: false`.

### Step-by-step review checklist

1. **Reconcile canonical part and variant IDs first (`reconcile-identities`):**
   - Link curated offers strictly to canonical `variantId` values in `hardware/supplier-catalog.mts` (or its child modules `american-parts.mts`, `brook-encoders.mts`, `supplier-offers.mts`).
   - Never merge variants by name, finish, or color. Keep bare bodies separate from fitted switches, keep `.110"` / `.187"` / `.250"` terminal widths distinct, and keep kits/bundles/finished controllers separate from bare-component variants.
2. **Validate clean public HTTPS links and host approvals (`verify-clean-links`):**
   - Confirm every URL uses `https://`, has no embedded credentials or custom ports, and contains zero tracking parameters (`utm_*`, `ref`, `aff`, `fbclid`, `gclid`, etc.).
   - Register any newly introduced approved host or exact reviewed page in `scripts/site-health.mts` and attribute it in `handbook/src/content/docs/reference/sources.md`.
   - Never copy third-party product prose, photographs, or diagrams; write concise original factual summaries.
3. **Separate inclusions, add-ons, sold-separately items, and copy conflicts (`audit-inclusions-and-conflicts`):**
   - Tag every `OfferInclusion` explicitly as `default-included`, `paid-addon`, `sold-separately`, or `unknown`.
   - When one storefront URL produces multiple mechanical/electrical variants (such as bare body vs Cherry D44X `.187"`), split them into separate offers using `selectedOptions`, or mark unsplit/collection pages `option-dependent`.
   - Preserve seller copy typos, missing platform notes, and unstated lengths in `conflicts` / `unresolved` instead of smoothing them over.
4. **Record dated, optional public reference prices (`record-dated-reference-prices`):**
   - Set `referencePrice.basis = 'catalog-public'` and `observedOn = 'YYYY-MM-DD'` only when a public price was directly verified during the review pass.
   - Omit `referencePrice` (or keep `packPrice: null`) whenever pricing was not verified or a storefront was unreachable. Never invent prices or options.
   - Keep `user-custom` offers and `private-quote` entries local to individual builder projects.
5. **Transition availability and retirement without breaking saved IDs (`handle-availability-and-retirement`):**
   - Mark temporarily out-of-stock listings `availability: 'sold-out'`.
   - Mark unreachable/unverified listings `matchStatus: 'unavailable'` and `availability: 'unverified'`.
   - Mark retired listings `matchStatus: 'discontinued'` and `availability: 'discontinued'` rather than deleting historical offer IDs referenced by saved projects.
6. **Run offline validation (`run-offline-validation`):**
   - Run `npm run format:check`, `npm run typecheck`, `npm run lint`, and the offline unit suites (`tests/unit/supplier-schema.test.mts`, `tests/unit/american-parts.test.mts`, `tests/unit/brook-encoders.test.mts`, `tests/unit/supplier-offers.test.mts`, `tests/unit/fightstick-references.test.mts`, `tests/unit/site-health.test.mts`).
   - Confirm all index lookups and variant comparisons complete with network access / `fetch` disabled.

---

## 3. Complete 51-preset Gallery + 5 fight-stick reference audit

Verified programmatically by `tests/unit/fightstick-references.test.mts`.

### 3.1 Existing 51 Cabinet Legends presets (`editor/legend-catalog.mts`)

All 51 presets (**604** total controls across 48 integrated/removable player-station cabinets and 3 detachable two-player dock cabinets) build without errors, have **0** broken or dangling `hardwareProfileId` links, and preserve existing explicitly manual/unlinked control geometry with zero regressions.

| # | Preset ID | Title | Collection | Players | Controls | Layout mode | Control count | Linked profiles | Audit status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `mk2` | Midnight fighter | Fighting | 2 | `block` | Players (2 stations) | 14 | 0 (manual) | Pass |
| 2 | `modern-32` | Rolling 32 | Modern custom | 2 | `six` | Players (2 stations) | 16 | 0 (manual) | Pass |
| 3 | `smash-tv` | Arena duo | Twin stick | 2 | `twin` | Players (2 stations) | 6 | 0 (manual) | Pass |
| 4 | `super-sprint` | Triple apex | Racing | 3 | `wheel` | Players (3 stations) | 9 | 0 (manual) | Pass |
| 5 | `pac` | Maze runner | Golden Age | 1 | `none` | Players (1 station) | 2 | 0 (manual) | Pass |
| 6 | `tmnt` | Sewer squad | Multiplayer | 4 | `pair` | Players (4 stations) | 16 | 0 (manual) | Pass |
| 7 | `astro` | Orbital pair | Japanese | 2 | `six` | Players (2 stations) | 16 | 0 (manual) | Pass |
| 8 | `dock` | Twin dock | Modern custom | 2 | `dock` | Dock (2 detachable slots) | 18 | 0 (manual) | Pass · Dual-player independent hardware verified |
| 9 | `galaga` | Star patrol | Golden Age | 1 | `single` | Players (1 station) | 3 | 0 (manual) | Pass |
| 10 | `kong` | Girder climb | Golden Age | 1 | `single` | Players (1 station) | 3 | 0 (manual) | Pass |
| 11 | `defender` | Horizon | Golden Age | 1 | `six` | Players (1 station) | 8 | 0 (manual) | Pass |
| 12 | `joust` | Twin wings | Golden Age | 2 | `single` | Players (2 stations) | 6 | 0 (manual) | Pass |
| 13 | `umk3` | Run circuit | Fighting | 2 | `run` | Players (2 stations) | 16 | 0 (manual) | Pass |
| 14 | `sf2` | Tournament blue | Fighting | 2 | `six` | Players (2 stations) | 16 | 0 (manual) | Pass |
| 15 | `ki` | Combo breaker | Fighting | 2 | `six` | Players (2 stations) | 16 | 0 (manual) | Pass |
| 16 | `simpsons` | Family rush | Multiplayer | 4 | `pair` | Players (4 stations) | 16 | 0 (manual) | Pass |
| 17 | `nba` | Fast break | Multiplayer | 4 | `trio` | Players (4 stations) | 20 | 0 (manual) | Pass |
| 18 | `xmen` | Six across | Multiplayer | 6 | `trio` | Players (6 stations) | 30 | 0 (manual) | Pass |
| 19 | `gauntlet` | Dungeon party | Multiplayer | 4 | `pair` | Players (4 stations) | 16 | 0 (manual) | Pass |
| 20 | `new-astro` | Porcelain twin | Japanese | 2 | `eight` | Players (2 stations) | 20 | 0 (manual) | Pass |
| 21 | `blast` | Blue canopy | Japanese | 2 | `eight` | Players (2 stations) | 20 | 0 (manual) | Pass |
| 22 | `vewlix` | Redline HD | Japanese | 2 | `eight` | Players (2 stations) | 20 | 0 (manual) | Pass |
| 23 | `mvs` | Four across | Specialty | 2 | `four` | Players (2 stations) | 12 | 0 (manual) | Pass |
| 24 | `tee` | Fairway | Specialty | 1 | `ball` | Players (1 station) | 4 | 0 (manual) | Pass |
| 25 | `centipede` | Garden mini | Specialty | 1 | `ball` | Players (1 station) | 4 | 0 (manual) | Pass |
| 26 | `tempest` | Vector dial | Specialty | 1 | `spin` | Players (1 station) | 4 | 0 (manual) | Pass |
| 27 | `robotron` | Signal storm | Twin stick | 1 | `twin` | Players (1 station) | 3 | 0 (manual) | Pass |
| 28 | `championship-sprint` | Circuit pair | Racing | 2 | `wheel` | Players (2 stations) | 6 | 0 (manual) | Pass |
| 29 | `off-road` | Dust rally | Racing | 3 | `nitro` | Players (3 stations) | 12 | 0 (manual) | Pass |
| 30 | `solo-wheel` | Solo racer | Racing | 1 | `brake` | Players (1 station) | 4 | 0 (manual) | Pass |
| 31 | `dock-32` | Dock compact 32 | Home arcade | 2 | `dock` | Dock (2 detachable slots) | 18 | 0 (manual) | Pass · Dual-player independent hardware verified |
| 32 | `dock-43` | Dock wide 43 | Home arcade | 2 | `dock` | Dock (2 detachable slots) | 18 | 0 (manual) | Pass · Dual-player independent hardware verified |
| 33 | `home-42` | Home fighter 42 | Home arcade | 2 | `run` | Players (2 stations) | 16 | 0 (manual) | Pass |
| 34 | `home-17` | Home solo 17 | Home arcade | 1 | `trio` | Players (1 station) | 5 | 0 (manual) | Pass |
| 35 | `deluxe` | Room compact | Home arcade | 1 | `six` | Players (1 station) | 8 | 0 (manual) | Pass |
| 36 | `pedestal` | Open pedestal | Home arcade | 2 | `six` | Players (2 stations) | 16 | 0 (manual) | Pass |
| 37 | `cocktail` | Parlor table | Home arcade | 2 | `pair` | Players (2 stations) | 8 | 0 (manual) | Pass |
| 38 | `wall` | Wall bar | Home arcade | 1 | `six` | Players (1 station) | 8 | 0 (manual) | Pass |
| 39 | `slim` | Slim tower | Home arcade | 2 | `four` | Players (2 stations) | 12 | 0 (manual) | Pass |
| 40 | `modern-43` | Wide 43 | Modern custom | 4 | `six` | Players (4 stations) | 32 | 0 (manual) | Pass |
| 41 | `bartop` | Counter duo | Modern custom | 2 | `six` | Players (2 stations) | 16 | 0 (manual) | Pass |
| 42 | `modern-27` | Studio 27 | Modern custom | 2 | `eight` | Players (2 stations) | 20 | 0 (manual) | Pass |
| 43 | `opposed` | Crosscurrents | Cabinet Legends II | 2 | `pair` | Players (2 stations) | 8 | 0 (manual) | Pass |
| 44 | `pinball` | Gravity lane | Cabinet Legends II | 1 | `none` | Players (1 station) | 2 | 0 (manual) | Pass |
| 45 | `candy-low` | Mint arcade | Cabinet Legends II | 2 | `six` | Players (2 stations) | 16 | 0 (manual) | Pass |
| 46 | `wall-slim` | Wall ribbon | Cabinet Legends II | 1 | `six` | Players (1 station) | 8 | 0 (manual) | Pass |
| 47 | `split-pedestal` | Lift-off duo | Cabinet Legends II | 2 | `six` | Players (2 stations) | 16 | 0 (manual) | Pass |
| 48 | `driver-seat` | Slipstream seat | Cabinet Legends II | 1 | `wheel` | Players (1 station) | 3 | 0 (manual) | Pass |
| 49 | `light-aim` | Beacon pair | Cabinet Legends II | 2 | `pair` | Players (2 stations) | 6 | 0 (manual) | Pass |
| 50 | `ball-deck` | Long roll | Cabinet Legends II | 1 | `ball` | Players (1 station) | 4 | 0 (manual) | Pass |
| 51 | `dial-deck` | Counterspin | Cabinet Legends II | 2 | `spin` | Players (2 stations) | 8 | 0 (manual) | Pass |

### 3.2 Five editable fight-stick reference additions (`editor/fightstick-references.mts`)

| Slug | Panel (W × D × T in) | Controls (button/aux profiled) | `hardwareProfileId` values (all resolve in `supplierCatalog`) | Linked canonical supplier variants | `inspectDesign` conflicts |
| --- | --- | --- | --- | --- | --- |
| `american-fight-stick` | `18 × 12 × 0.75` | 10 (9 profiled + 1 stick) | `il-a0211` (6 actions), `il-a0213` (3 aux) | `il-psl-l-d44x-187`, `il-psl-lcv-d44x-187`, `il-eurojoystick-2-d44x-187`, `cherry-d44x-187`, `suzohapp-competition-convex-58-9610-l`, `suzohapp-competition-50-6070-160`, `fa-usa-wire-bundle`, `brook-gen5-full` | `0` |
| `japanese-fight-stick` | `18 × 12 × 0.125` | 9 (8 profiled + 1 stick; reuses `fight-stick`) | `sanwa-obsf-30` (6 actions), `sanwa-obsf-24` (2 aux) | `sanwa-obsf-30-110`, `sanwa-obsf-24-110`, `sanwa-jlf-tp-8yt-5pin`, `seimitsu-ps-14-g-110`, `seimitsu-ls-32-01-5pin`, `fa-ufb20pin-harness`, `brook-gen5-full` | `0` |
| `korean-fight-stick` | `17 × 11 × 0.125` | 12 (11 profiled + 1 stick) | `crown-sdb-203-30` (8 actions), `sanwa-obsf-24` (3 aux) | `crown-sdb-203-30-110`, `crown-309mj-187`, `ist-alpha-49s-187`, `sanwa-obsf-24-110`, `fa-187-to-5pin-lever-adapter`, `fa-ufb20pin-harness`, `brook-gen5-full` | `0` |
| `leverless-fight-stick` | `16 × 9 × 0.125` | 14 (14 profiled; separate `p1-directions` & `p1-actions`) | `sanwa-obsf-24` (13 controls), `sanwa-obsf-30` (thumb jump `p1-up`) | `sanwa-obsf-24-110`, `sanwa-obsf-30-110`, `qanba-gravity-ks-30-110`, `brook-gen5-full`, `brook-fighting-board-cable` | `0` |
| `hybrid-fight-stick` | `18 × 11.5 × 0.125` | 13 (12 profiled + 1 stick) | `qanba-gravity-ks-30` (8 actions @ `30.2 mm`), `il-a0211` (Start/Coin), `sanwa-obsf-24` (Select/Home) | `qanba-gravity-ks-30-110`, `il-psl-l-d44x-187`, `sanwa-obsf-24-110`, `sanwa-jlf-tp-8yt-5pin`, `fa-usa-wire-bundle`, `fa-ufb20pin-harness`, `brook-gen5x-full` | `0` |

### 3.3 Dual-player independent hardware verification (`dock`, `dock-32`, `dock-43`)

For each detachable two-player dock legend (**Twin dock** `dock`, **Dock compact 32** `dock-32`, and **Dock wide 43** `dock-43`), `tests/unit/fightstick-references.test.mts` verifies:

1. Rebinding Player 1 (`slots[0]`) to American Industrias Lorenzo PSL-L (`il-a0211` / `il-psl-l-d44x-187`, `28.5 mm` openings, `0.75 in` panel) leaves Player 2 (`slots[1]`) byte-for-byte unchanged.
2. Independently rebinding Player 2 (`slots[1]`) to Japanese Sanwa OBSF-30 (`sanwa-obsf-30` / `sanwa-obsf-30-110`, `30 mm` openings, `0.125 in` panel) produces two distinct validated enclosure digests in the same dock (`slot0.digest !== slot1.digest`) with zero geometry conflicts and zero cross-player leakage.
3. Rebuilding the legend from `editor/legend-catalog.mts` yields the fresh original unlinked dock unchanged.
