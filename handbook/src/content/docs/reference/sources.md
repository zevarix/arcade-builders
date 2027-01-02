---
title: "Research sources and attribution"
description: "Where our guidance comes from, what was reviewed, and what remains to validate."
sidebar:
  order: 4
---

The Arcade Builders handbook is original work. It was informed by Slagcoin's [joystick guide](https://www.slagcoin.com/joystick.html) and [reference list](https://www.slagcoin.com/joystick/references.html), contemporary manufacturer resources, and independent community documentation. Slagcoin's material dates primarily to 2008–2009. Its author and the contributors named below deserve credit.

Our first research pass accessed all 17 sections and located important sources behind them. This is a topic and source survey, not an exhaustive audit of every statement, link, product, measurement or photograph.

The [cabinet reference register](../../cabinet/references/) separates Arcade History listings, Classic Arcade Cabinets reconstructions and builder reports, and Monster Arcades specifications. It records the unresolved Asteroids front door warning, shared Lunar Lander drawing and Centipede cabaret filename discrepancy. Independent physical checks remain open.

The [FightBox pattern register](../layouts/#fightbox-pattern-register) compares 54 manufacturer listings with studio presets, designer references and arcade manuals. It separates reusable button groups from complete panels and artwork masks.

The [OpenStickCommunity hardware register](../openstick-community/) audits 26 open-source controller, enclosure, printable button, and RP2040 breakout designs pinned to `OpenStickCommunity/Hardware` commit `99a8e6f` (reviewed December 21, 2026), documenting provenance, per-asset licenses, revision mismatches, and CAD-verified geometry separately from MIT-licensed GP2040-CE firmware.

## How we choose evidence

| Question | Preferred evidence |
| --- | --- |
| What is a current part's size and mounting requirement? | Exact current manufacturer drawing and physical measurement |
| Will this board work with my console? | Board maker and firmware documentation for that revision, then a host test |
| What is a historic arcade arrangement? | Dimensioned historical reference, original drawings if available, and measured hardware |
| How does a lever feel? | Clearly identified independent reviews and personal testing |
| Is a cutting or electrical technique safe? | Tool/material instructions, applicable safety guidance and qualified expertise |

We do not reuse another author's illustrations, product rankings, photographs, charts or prose as our own. Source-derived layout coordinates are independently represented in our model. The source guide and community archives are not a substitute for real-world qualification.

## Slagcoin topic coverage

| Original guide | Our corresponding chapter |
| --- | --- |
| [Introduction](https://www.slagcoin.com/joystick/introduction.html) | [First project](../../start/first-project/) |
| [Joystick versus pad](https://www.slagcoin.com/joystick/pad.html) | [Hardware](../../build/hardware/) and [ergonomics](../../build/ergonomics/) |
| [Basic parts](https://www.slagcoin.com/joystick/basic.html) | [Hardware](../../build/hardware/) and [wiring](../../build/wiring/) |
| [Joystick components](https://www.slagcoin.com/joystick/joystick_components.html) | [Glossary](../glossary/) and [hardware](../../build/hardware/) |
| [Attributes and brands](https://www.slagcoin.com/joystick/attributes_brands.html) | [Hardware selection](../../build/hardware/) |
| [Engagement and restrictors](https://www.slagcoin.com/joystick/restrictors.html) | [Hardware selection](../../build/hardware/) |
| [Panel layout](https://www.slagcoin.com/joystick/layout.html) | [Ergonomics](../../build/ergonomics/) and [presets](../layouts/) |
| [Tools](https://www.slagcoin.com/joystick/tools.html) | [Tools and safety](../../build/tools-and-safety/) |
| [Mounting and layering](https://www.slagcoin.com/joystick/mounting_layering.html) | [Panel and mounting](../../build/panel-and-mounting/) |
| [Controller box](https://www.slagcoin.com/joystick/box.html) | [Enclosure](../../build/enclosure/) |
| [PCB and wiring](https://www.slagcoin.com/joystick/pcb_wiring.html) | [Low-voltage wiring](../../build/wiring/) |
| [Materials and decoration](https://www.slagcoin.com/joystick/decoration.html) | [Materials and finishing](../../build/materials-and-finishing/) |
| [Example ingredients](https://www.slagcoin.com/joystick/example1.html) | [First controller checklist](../../build/first-controller/) |
| [Detailed example](https://www.slagcoin.com/joystick/example2.html) | [First controller checklist](../../build/first-controller/) |
| [Other examples](https://www.slagcoin.com/joystick/example3.html) | [Enclosure](../../build/enclosure/) |
| [Controller makers](https://www.slagcoin.com/joystick/brand_controllers.html) | [Hardware](../../build/hardware/) and source register below |
| [Links and references](https://www.slagcoin.com/joystick/references.html) | This register |

## Sources Slagcoin credited: research register

"Located" means a relevant current or archived source was found in the first pass. It does not mean every model or recommendation is validated. "Historical lead" means the name is preserved from the reference list but we have not established a reliable current destination or reviewed it in depth. Do not use an unverified historic vendor domain to order parts.

| Named source | Status and intended use |
| --- | --- |
| Sanwa | Located — [official product history](https://www.sanwa-d.co.jp/product/index.html); identify lever and button families, then obtain exact drawings |
| Seimitsu | Located — [official manufacturer](https://seimitsu.co.jp/); find model-specific product data |
| Happ | Historical — [Suzo-Happ 2007–2008 amusement catalog](https://archive.org/details/suzo-happ-2007-2008-amusement-catalog). The [illustrated parts guide](../suzo-happ/) covers Competition buttons and compares Super, Ultimate and Competition joysticks. The catalog cannot establish current availability. |
| Suzo | Historical — the combined catalog covers multiple product families. Check the original manufacturer, model and revision before comparing parts. |
| Industrias Lorenzo | Located — [official arcade joystick catalog](https://www.industrias-lorenzo.com/en/8-joysticks); obtain exact plate and pushbutton specifications |
| TaeYoung | Historical manufacturer lead; [kowal's review index](https://kowalarcade.wordpress.com/arcade-parts/joystick/) includes Korean lever models; current primary model drawings not yet established |
| Ultimarc | Located — [I-PAC2 product/support](https://www.ultimarc.com/control-interfaces/i-pacs/i-pac2/); board modes, wiring and testing |
| Groovy Game Gear | Located — [catalog](https://groovygamegear.com/webstore/); specialty hardware and historical innovation; store notice dated Nov 25, 2026 reports new orders paused, so not a purchasing recommendation |
| Lizard Lick Amusements | A [2009 SDM-18 question](https://archive.supercombo.gg/t/the-sanwa-and-seimitsu-faq/18028?page=57) in post 1141 links to a period seller image and a Joystick Vault example. Neither the color range nor current stock is verified. |
| Akihabara Shop / TheRealNeoGeo | [Plate comparison](#compare-a-period-plate-with-a-maker-drawing) recovered from a 2009 reply. Measure the plate on your own lever. |
| Gremlin Solutions | [Post 57, September 23, 2009](https://archive.supercombo.gg/t/learning-to-drive-stick-for-hdr-st-is-it-better-in-the-long-run-or-not/75431?page=3) points to the UK seller’s Sanwa GT-Y restrictor. The [LS-56-01 discussion](https://archive.supercombo.gg/t/ls-56-01-sizing/129876), posts 1–3 on July 20, 2011, distinguishes case fasteners from lever screws. Confirm the fitted VF or MS plate before copying a hole pattern. |
| Arcade Shop | In [post 881, March 26, 2009](https://archive.supercombo.gg/t/the-sanwa-and-seimitsu-faq/18028?page=44), System_1 links to the German seller’s LS-32 SS plate image in response to a question about the stepped plate. The surviving link identifies the plate, without establishing dimensions. |
| Hori | Located — [official US stick catalog](https://stores.horiusa.com/arcade-sticks/); reference for serviceable cases and contemporary platform-specific products |
| Arcade-in-a-Box | In [post 14, September 14, 2007](https://archive.supercombo.gg/t/hello-from-arcade-in-a-box-10-off-coupon-srk10/29120), Ed Farias describes a nine-button Xbox 360 build. His parts list separates the controls, donor gamepad and case materials from machining, assembly and wiring labor. Treat it as a historical build record. |
| Woodcraft | Located — [woodworking resource](https://www.woodcraft.com/); tools and material education |
| Rockler | Located — [woodworking resource](https://www.rockler.com/); fixtures, materials and techniques |
| Electronics123 | The [COM-11968 listing](https://www.electronics123.com/shop/com-11968-metal-pushbutton-momentary-16mm-green-8900) gives a 16 mm thread with 1 mm pitch and 1½ inches (38.1 mm) overall including leads. A thread designation alone cannot set the hole allowance. Measure from the seating face for underside clearance. |
| Digi-Key | Located — [contact terminology](https://forum.digikey.com/t/what-are-normally-open-and-normally-closed-switches/35388); switch data and electronic component selection |
| McMaster-Carr | In [post 1, November 7, 2015](https://archive.supercombo.gg/t/mounting-encoder-to-joystick-with-3d-printed-brackets/176866), cudbur links to plastic push rivets for a printed encoder bracket. Confirm the rivet’s grip range against the combined board and bracket thickness. The archived link does not establish a part number. |
| Harbor Freight | The [HA217 Forstner set](https://www.harborfreight.com/14-in-to-1-38-in-carbide-tipped-forstner-drill-bit-set-with-38-in-shanks-8-piece-58271.html) spans ¼ to 1⅜ inches but jumps directly from 1 to 1⅜ inches. Check the actual bit list before planning a 1⅛ inch test opening. |
| Byrdo | [Posts 8 and 12, April 8, 2008](https://archive.supercombo.gg/t/does-byrdo-still-make-arcade-sticks/39553) contrast a report that orders had stopped with a customer’s account of a recent commission. This dates a custom build but gives no reproducible case dimensions. |
| Arcade Controls | Located — [BYOAC wiki](https://wiki.arcadecontrols.com/wiki/Main_Page); cabinet designs, controls, construction, materials |
| Shoryuken | Located — [archived technical discussions](https://archive.supercombo.gg/); useful historical community evidence |
| kowal | Located — [joystick review index](https://kowalarcade.wordpress.com/arcade-parts/joystick/); measured independent comparisons; review opinions and unit revisions are not manufacturer specifications |
| Joystick Vault | Historical gallery referenced in the SDM-18 discussion above. A linked image alone cannot identify a button model. |
| SD Tekken / MarkMan | [SDTECHIN history](https://sdtechin.com/about/staff/) and [Hori case comparisons](https://github.com/zevarix/arcade-builders/blob/main/docs/CONTROL-DECK-COMPONENTS.md#other-open-installation-decisions). Verify the original bracket before using a replacement lever reported to work in a different case. |
| Toodles | Located in archived discussions of the Cthulhu board and [historical input testing](https://archive.supercombo.gg/t/how-much-does-your-arcade-stick-lag-arcade-stick-input-lag-testing-results-thread/170154); no blanket compatibility or latency claims |

### Trace a historical claim

The [original credits](https://www.slagcoin.com/joystick/references.html) distinguish builders, reviewers and suppliers. These records help identify what a drawing or discussion actually describes. Some archived posts have lost their images and some authors appear under a generic account. Keep the thread, post number and date together.

- **Paik4Life.** The [Sanwa and Seimitsu FAQ](https://archive.supercombo.gg/t/the-sanwa-and-seimitsu-faq/18028), post 1 on August 17, 2006, separates switch engagement from full lever travel. Record both when comparing controls. The FAQ also identifies TheRealNeoGeo as a source of period catalogs. In [post 41, August 26, 2006](https://archive.supercombo.gg/t/the-sanwa-and-seimitsu-faq/18028?page=3), Paik4Life reports LS-32-02 on boards installed in LS-32-01 levers. The explanation offered for the marking is conjecture. Log the assembly label, board marking, connector and plate independently.
- **kowal.** The [independent JLF-TP-8Y review](https://kowalarcade.wordpress.com/arcade-parts/joystick/e/) distinguishes a flat JLF-P-1 from a stepped JLF-P-1S plate and compares throw with different gates. Match both plate and gate before comparing a sample with this review.
- **Timoe / TMO.** The [March 7, 2006 jig discussion](https://forum.arcadecontrols.com/index.php?topic=51235.0) covers recessed top and underside mounts for several families including Happ and Wico. A [November 2008 JLF question](https://archive.supercombo.gg/t/control-panel-rebuild-jlf-routing-questions-thoughts/49829) links back to it. The later request leaves the Sanwa pattern unverified.
- **Jaxel / Crooked Jester.** [Posts 84–89, June 6, 2008](https://archive.supercombo.gg/t/my-introduction-and-joystick-controller-site/40833?page=5) trace the classic Hori Real Arcade Pro layout to an image shared for Slagcoin's diagram. Check the panel version and which two buttons a six-button layout omits before comparing its centers.
- **TheRealNeoGeo.** [Post 106, September 4, 2008](https://archive.supercombo.gg/t/my-introduction-and-joystick-controller-site/40833?page=6) credits the Vewlix update. Slagcoin credits a panel image. Neither record supplies a revision-matched machining drawing.
- **Toodles.** The [Cthulhu and ChImp thread](https://archive.supercombo.gg/t/the-official-cthulhu-and-chimp-thread-try-our-new-dreamcast-flavor/45730), opened August 11, 2008, indexes separate instructions for PS3 and MC Cthulhu, ChImp and ChimpSMD. Match the board before following a wiring diagram. Old firmware links and platform support remain unverified.

Slagcoin's [builder notes](https://www.slagcoin.com/joystick/brand_controllers.html) identify Byrdo and TMO Gaming as examples of custom case work. Credit the original builder and obtain permission before redistributing any artwork or plan.

### Compare a period plate with a maker drawing

In [post 2, February 24, 2009](https://archive.supercombo.gg/t/mounting-plate-thickness/57015), TheRealNeoGeo gives dimensions for two mounting plates and links to Akihabara Shop images. The text survives. We checked it against manufacturer sources on December 26, 2026.

- **Sanwa JLF-P-1.** The reply gives 95 × 53 × 1.6 mm. [Sanwa’s flat plate listing](https://www.sanwa-d.shop/shopdetail/000000000118/) identifies the plate and four screw and nut sets but gives no dimensioned pattern. Keep those numbers as a historical report. Check the plate edges, slots and fastener seats on your part.
- **Seimitsu SS.** The reply gives 91.6 × 65 × 1.6 mm. The [LS-32-01 SS drawing](https://seimitsu.co.jp/wp-content/uploads/2023/11/%E5%AF%B8%E6%B3%95%E5%9B%B3%E7%94%A8_LS-32-01.pdf) gives 91.6 × 59 × 1.6 mm. That leaves a 6 mm difference on the short side. The [LS-32 SE drawing](https://seimitsu.co.jp/wp-content/uploads/2023/11/%E5%AF%B8%E6%B3%95%E5%9B%B3%E7%94%A8_LS-32.pdf) does show 65 mm, paired with a 97 mm width on a different base. The post lacks a plate revision. Leave the cause open until you can identify the original specimen.

**Will a centered 65 mm cavity clear the LS-32-01?** Its wall would be 32.5 mm from the shaft. The drawing places the connector tips 45.5 mm from the shaft, **13 mm beyond that wall**. A cavity that narrow at connector height would interfere even before you attach the plug. Check the plate recess, lower cavity and cable bend at their actual heights. The drawing supplies no clearance allowance for a mated plug.

## Cabinet Legends sources

Use these names to find a style in [Cabinet Legends](../../cabinet/planning/#cabinet-legends). The manufacturer and era filters describe the inspiration. Credits can vary by region and license. The gallery combines original cabinet proportions and finishes with editable [control layouts](../layouts/) and example displays. A title match supplies no cutting dimensions, endorsement or rights to artwork.

The **Museum of the Game** records the games below. The **Arcade Flyer Archive** identifies specific manufacturers and markets. The other catalogs identify cabinet variants. We reviewed these records for attribution, independently of the [outside dimensions and drawing checks](../../cabinet/references/).

- **Golden Age.** Namco’s [Pac-Man](https://www.arcade-museum.com/Videogame/pac-man) and [Galaga](https://www.arcade-museum.com/Videogame/galaga), Nintendo’s [Donkey Kong](https://www.arcade-museum.com/Videogame/donkey-kong) and Williams’ [Defender](https://www.arcade-museum.com/Videogame/defender--williams) and [Joust](https://www.arcade-museum.com/Videogame/joust).
- **Fighting.** Midway’s [Mortal Kombat II](https://www.arcade-museum.com/Videogame/mortal-kombat-ii), [Ultimate Mortal Kombat 3](https://www.arcade-museum.com/Videogame/ultimate-mortal-kombat-3) and US [Killer Instinct flyer](https://flyers.arcade-museum.com/videogames/show/525), plus Capcom’s [Street Fighter II – The World Warrior](https://www.arcade-museum.com/Videogame/street-fighter-ii-the-world-warrior).
- **Multiplayer.** Konami’s [Teenage Mutant Ninja Turtles](https://www.arcade-museum.com/Videogame/teenage-mutant-ninja-turtles), [The Simpsons](https://www.arcade-museum.com/Videogame/simpsons-the) and [six-player X-Men](https://www.arcade-museum.com/tech-center/machine/xmen6p), Midway’s [NBA Jam](https://www.arcade-museum.com/Videogame/nba-jam) and Atari Games’ [Gauntlet](https://www.arcade-museum.com/Videogame/gauntlet). The six-player record lists two screens. The gallery uses one wide display for its six stations.
- **Japanese.** Sega’s [Astro City flyer](https://flyers.arcade-museum.com/videogames/show/2824), the Hard\*Candy entries for Sega’s [New Astro City](https://www.hard--candy.com/wiki/candy/New_Astro_City) and [Blast City](https://www.hard--candy.com/wiki/candy/Blast_City), and Taito’s [Vewlix flyer](https://flyers.arcade-museum.com/videogames/show/5104).
- **Specialty.** Neo-Arcadia’s [SNK Neo Geo MVS-4-25](https://www.neo-arcadia.com/materiel/bornes/neo-geo-mvs-4-25/) documents the red four-slot upright. Compare Incredible Technologies’ [Golden Tee Golf ’97](https://www.arcade-museum.com/Videogame/golden-tee-golf-97) and Atari’s [Centipede](https://www.arcade-museum.com/Videogame/centipede) and [Tempest](https://www.arcade-museum.com/Videogame/tempest) for alternative controls.
- **Twin stick.** Williams’ [Smash T.V.](https://www.arcade-museum.com/Videogame/smash-t-v) supports two simultaneous players. [Robotron: 2084](https://www.arcade-museum.com/Videogame/robotron-2084) uses one station with alternating players. Both records list separate eight-way sticks for movement and firing. The [gallery examples](../../cabinet/planning/#twin-sticks-and-steering-wheels) supply their own spacing.
- **Racing.** Atari Games’ [Super Sprint](https://www.arcade-museum.com/Videogame/super-sprint) and [Championship Sprint](https://www.arcade-museum.com/Videogame/championship-sprint) support three and two simultaneous players respectively. For **Dust rally**, compare the three-wheel version of Leland’s [Ironman Ivan Stewart’s Super Off Road](https://www.arcade-museum.com/Videogame/ironman-ivan-stewarts-super-off-road). Its [illustrated parts list](https://www.arcade-museum.com/manuals-videogames/S/SuperOffRoad.pdf) shows the wheels and foot pedals on PDF page 10. The gallery uses buttons for throttle and an illustrative rim size. **Solo racer** is an original time trial layout.
- **Home arcade and Modern custom.** The [Arcade1Up Deluxe series](https://arcade1up.com/pages/series-deluxe) illustrates a compact upright with a 17-inch screen. The other home layouts and modern builds are independent design examples.

- **[Cabinet Legends II](../../cabinet/legends-ii/).** Arcade Builders designed all nine examples and their diagrams. The dimensions describe the editable starters. No production machine, mounting pattern or load rating was verified. For each build, record the actual parts, drawing revisions and measurements under Review.

## Current supplementary references

- [GP2040-CE official wiring](https://gp2040-ce.info/controller-build/wiring/), [GPIO configuration](https://gp2040-ce.info/web-configurator/menu-pages/gpio-pin-mapping/), [console compatibility](https://gp2040-ce.info/faq/faq-console-compatibility/) and [troubleshooting](https://gp2040-ce.info/faq/faq-troubleshooting/): board-specific modern controller workflow.
- [BYOAC building](https://wiki.arcadecontrols.com/index.php/Building), [controls](https://wiki.arcadecontrols.com/wiki/Controls) and [basics](https://wiki.arcadecontrols.com/index.php/Basics): cabinet and modular control concepts.
- [OSHA woodworking eTool](https://www.osha.gov/etools/woodworking): tool, dust, noise and finish hazards; follow the actual tool and finish manuals.
- [Starlight](https://starlight.astro.build/) and [Astro GitHub Pages deployment guide](https://docs.astro.build/en/guides/deploy/github/): this documentation site's implementation.

## Extended control-deck research

- **[Ultimarc U-Trak](https://www.ultimarc.com/trackballs-and-spinners/trackballs/u-trak/).** The instructions for the [CTUB01 bezel](https://www.ultimarc.com/trackballs-and-spinners/trackball-accessories/optional-trim-bezel-for-u-trak/) give an approximate 86 mm opening and two alternatives. A 3½-inch cutter is 88.9 mm across. Choosing 90 mm instead changes the radius by 0.55 mm. The preferred panel labels also differ. A ⅝-inch stack measures 15.875 mm, which is 1.125 mm thinner than 17 mm. Check scale in both axes, then measure the narrowest bezel overlap and the flange height on your actual stack.
- **[Ultimarc SpinTrak](https://www.ultimarc.com/trackballs-and-spinners/spinners/spintrak/).** The [illustration](https://www.ultimarc.com/images/1/spintrakdiag.gif) labels two knobs 34 and 44 without identifying the units or part numbers. The [accessory list](https://www.ultimarc.com/trackballs-and-spinners/spinner-accessories/) and [three individual listings](../hardware-profiles/#ultimarc-spintrak) distinguish the 38 mm sculptured knob, 42 mm large knob and 160 mm wheel. Switching from the large knob to the wheel adds 59 mm of reach on each side. Check hand room above the panel and [flyweight](https://www.ultimarc.com/trackballs-and-spinners/spinner-accessories/flyweight-for-spintrak/) rotation below it. Measure the shaft, bore and wired depth separately.
- [Suzo-Happ 2007–2008 amusement catalog](https://archive.org/details/suzo-happ-2007-2008-amusement-catalog) — the Trackballs section lists assemblies and mounting accessories separately. [Compare both part numbers](../suzo-happ/#trackballs-and-mounting-kits) and verify dimensions on the actual hardware. Shipping dimensions cannot establish a cutout.

The [control-deck component design proposal](https://github.com/zevarix/arcade-builders/blob/main/docs/CONTROL-DECK-COMPONENTS.md) records this research and a measured model for future trackball and spinner support. The version-one companion [control-deck catalog](../../../control-deck-catalog.json) records two typed manufacturer references without changing the existing button/lever catalog. Trackball and spinner placement and explicit reference selection are available; these are not qualified machining plans.

## Button and joystick fit

Reviewed December 16, 2026. These sources support the [button comparison](../arcade-button-hole-sizes/) and [joystick mounting guide](../joystick-mounting-plates/). For a part listed without a drawing revision, match the size and fixing on the part itself and check the current instructions.

- **Qanba** publishes dimensions in images on the [Gravity KS](https://www.qanba.com/products/qanba-gravity-30ks-button-clear-blue), [LX Clear](https://www.qanba.com/products/qanba-gravity-clear-30mm-mechanical-pushbutton-9) and [KT](https://www.qanba.com/products/gravity-kt) pages. The [Clear 30 screw-in listing](https://www.qanba.com/products/qanba-gravity-clear-30mm-mechanical-pushbutton) also gives an opening range and panel limits. Keep KT opening limits separate until confirmed.
- **GamerFinger** lists [HBFS G3 30 Buckle](https://shop.gamerfinger.com/product/hbfs-30-g3-black/), [30 Screw](https://shop.gamerfinger.com/product/hbfs-30-g3-black-screw/), [24 Buckle](https://shop.gamerfinger.com/product/hbfs-24-g3-black/) and [24 Screw](https://shop.gamerfinger.com/product/hbfs-24-g3-black-screw/) separately. The Black listings give a panel range for two of those four combinations.
- **Baolian** identifies [Round-Locking III](https://www.bao-lian.com/en/products/button-series/30mm-enhanced-snap-in-arcade-button-iii/) and the [Hall RGB joystick](https://www.bao-lian.com/en/products/joysticks/hall-effect-rgb-omnidirectional-joystick/) by product code. Reviewed exact ordering tables and dimensioned variants on December 19–20, 2026: [Round-Locking III rev. 1.1](https://www.bao-lian.com/wp-content/uploads/2026/06/30加强型卡式按钮Ⅲ-规格书.pdf), [short travel rev. 1.1](https://www.bao-lian.com/wp-content/uploads/2016/05/30加强型卡式按钮-短行程-规格书.pdf), [24 threaded rev. 1.0](https://www.bao-lian.com/wp-content/uploads/2016/05/24型加强圆按即插按钮-规格书.pdf), [28 threaded rev. 1.0](https://www.bao-lian.com/wp-content/uploads/2016/05/新凸型豪华即插按钮-规格书.pdf), [BL iron-base rev. 1.0](https://www.bao-lian.com/wp-content/uploads/2016/05/BL铁座摇杆红圆头铁锥体_规格书.pdf) and [Hall rev. 1.0](https://www.bao-lian.com/wp-content/uploads/2026/05/霍尔感应万向游戏摇杆-规格书.pdf). The [AC1 rev. 1.0](https://www.bao-lian.com/wp-content/uploads/2026/05/AC1凹型按钮-规格书.pdf) family sheet and Hall 35 mm with-connector drawing do not identify a matching order code; do not add an exact SKU or transfer dimensions. The [manufacturer profiles](../hardware-profiles/) retain the printed and PDF page numbers, document dates and associated codes.
- **Ultimarc** (reviewed December 19, 2026): [mounting diagram directory](https://www.ultimarc.com/mounting-diagrams/), [Classic drawing](https://www.ultimarc.com/images/1/button-diag.gif) and [Classic listing](https://www.ultimarc.com/arcade/buttons/classic-pushbuttons/), [Ultralux drawing](https://www.ultimarc.com/images/1/ulux-diag.gif), [chrome](https://www.ultimarc.com/arcade/buttons/ultralux-chrome-illuminated-pushbuttons/) and [translucent](https://www.ultimarc.com/arcade/buttons/ultralux-translucent-illuminated-pushbuttons/) listings, and [GoldLeaf](https://www.ultimarc.com/arcade/buttons/goldleaf-pushbuttons/). Keep body/thread dimensions, explicit opening intervals, moving-part depth and complete installation depth separate. For levers compare the [standard UltraStik drawing](https://www.ultimarc.com/images/1/ultrastik_diag.jpg), [flight plan](https://www.ultimarc.com/images/1/u360f-diag3.jpg) and [flight elevation](https://www.ultimarc.com/images/1/u360f_dims.jpg), [UltraStik product listing](https://www.ultimarc.com/arcade-controls/joysticks/ultrastik-360-oval-top-en-2/), [front restrictor kit](https://www.ultimarc.com/arcade-controls/joystick-accessories/ultrastik-front-mounted-restrictor-kit-for-ball-top/), [ServoStik plan](https://www.ultimarc.com/images/1/servostik_mounting.pdf) and [product](https://www.ultimarc.com/arcade-controls/joysticks/servostik/), and [Mag-Stik Plus drawing](https://www.ultimarc.com/images/1/tstik-diag.gif). No signed hole coordinates or scale measurements were extracted from images. Compare base lever and accessory separately.
- **IST Solution** (reviewed December 20, 2026) publishes a product table and multi-bracket drawing for each [Alpha 45R](https://www.us.istmall.co.kr/Mobile/Product/Detail/view/pid/478/cid/131), [47C](https://www.us.istmall.co.kr/Mobile/Product/Detail/view/pid/154/cid/131), [49S](https://www.us.istmall.co.kr/Mobile/Product/Detail/view/pid/234/cid/131) and [N](https://www.us.istmall.co.kr/Mobile/Product/Detail/view/pid/425/cid/131). Compare the [four switch configurations](../hardware-profiles/#ist-alpha-multi-mount-levers) by model code. The tables differ in which parts they exclude from body height. Check the actual switch on replacements.

### Crown 203 drawings

Samducksa lists four different **203** buttons. Check the prefix, suffix and retainer on the actual part. In the English button catalog at `samducksa.com`, locate each entry by its product name or the number in `/new/eng/product/index_view.php?UidNum=`. These unpaginated sheets were reviewed on December 20, 2026. The legacy site served them over HTTP and its HTTPS certificate failed validation, so these notes give manual identifiers. No production revision was stated.

- **CWB 203 A** · entry 114 · `PD_1_410.jpg`. The illustrated clips, 32 mm outside diameter and 40 mm overall length identify the drawing. The 23 mm inner dimension does not specify a panel opening. The plan labels conflict with the stated diameters. Leave the cutout unknown.
- **CWB 203 C** · entry 115 · `PD_1_409.jpg`. The threaded version shows a nut and solder connections. The panel diagram calls for 27.5 mm, distinct from the 27 mm inner dimension. The outer diameter is 32 mm and the overall length is 40 mm. Compare the [black](https://paradisearcadeshop.com/products/crown-cwb203c-black) and [blue](https://paradisearcadeshop.com/products/crown-cwb203c-blue) retail listings. A color or retailer size label alone cannot establish that a sample matches this drawing.
- **SDB-203-30mm-Cherry** · entry 421 · `PD_1_540.jpg`. The solid-color version shows a 30 mm mounting hole and a 33 mm flange. The switch is a Cherry MX Speed Silver.
- **SDB-203C-30mm-Cherry** · entry 422 · `PD_1_541.jpg`. The clear version independently specifies the same opening, flange and switch. Both SDB drawings show a 3 mm rim plus 4 mm to the cap top and a 25 mm body below the seat. Neither establishes wired depth.

Both SDB sheets show a threaded nut and push-in clips. Each sheet states **10 mm maximum in English and 16 mm in Korean** without assigning either limit to a retainer. Leave the supported thickness unknown until Samducksa clarifies it or you test the specific assembly. Do not transfer dimensions to a silent or other suffixed version. See [how to check a 12 mm panel](../arcade-button-hole-sizes/#crown-203-buttons).

### Crown 303 lever drawings

Match the product heading to the model printed above the side view. In the English joystick catalog at `samducksa.com`, use the number after `/new/eng/product/index_view.php?UidNum=`. These unpaginated sheets were checked over HTTP on December 20, 2026. No production revision was stated.

- **CWL-303FJ** · entry 395 · `PD_1_483.jpg`
- **CWL-303FJ-DX** · entry 390 · `PD_1_477.jpg`

**Excluded pending confirmation** — entry 398 (`PD_1_486.jpg`) labels the product CWL303MJ but the elevation CWL309MJ. Entries 389 (`PD_1_476.jpg`) and 373 (`PD_1_474.jpg`) both show CWL303MJ-Plus above a CWL309FJ-Plus elevation. Ask Samducksa for a matching drawing before using any of these dimensions for an MJ build.

### Crown 309 lever drawings

In the English joystick catalog at `samducksa.com`, use the entry number after `/new/eng/product/index_view.php?UidNum=`. The site served these unpaginated sheets over HTTP on December 20, 2026. Its HTTPS certificate failed validation. No production revision was stated.

- **CWL-309MJ** · entry 397 · `PD_1_485.jpg`
- **CWL-309FJ Ver. Helpme** · entry 396 · `PD_1_484.jpg`
- **CWL-309MJ-DX** · entry 386 · `PD_1_472.jpg`
- **CWL-309FJ-DX** · entry 378 · `PD_1_487.jpg`
- **CWL-309FJ-Plus Ver. Helpme** · entry 384 · `PD_1_470.jpg`

The MJ and MJ-DX elevations show a 4.90 mm vertical dimension above the plate. It gives no diameter for the panel opening. The FJ sheets omit that dimension. See [how to check a 309 replacement](../joystick-mounting-plates/#crown-309-replacement).

**Excluded pending confirmation** — entry 385 (`PD_1_471.jpg`) says CWL309MJ-Plus in the heading and CWL309FJ-Plus above the elevation. Confirm the model with Samducksa before using that drawing.

### Check a part against its drawing

Reviewed December 26, 2026. These sources narrow four questions about control fit. Keep the revision and the two measurement endpoints with each reading.

- **Qanba Gravity KT.** Page 1 of this [third-party copy of the Qanba instruction sheet](https://ae01.alicdn.com/kf/S7a1187bb8f0c4c7f99cc3d85d13f86f3u.pdf#page=1) specifies a 30.2–30.5 mm opening for KT-30 and 24–24.5 mm for KT-24. It lists 2.5–5 mm panels and 2.8 mm spade terminals. Compare the insert in your package with the [KT listing](https://www.qanba.com/products/gravity-kt). Confirm the revision before transferring those ranges. The LX screw-in drawing describes another assembly.
- **Ultimarc GoldLeaf.** The [maker](https://www.ultimarc.com/arcade/buttons/goldleaf-pushbuttons/) links a [US supplier](https://www.ebay.com/itm/392436810423). Its [second drawing](https://i.ebayimg.com/images/g/VE4AAOSwSh1nqlNs/s-l1600.webp) shows 28.6 mm from the seating face to the threaded barrel end and another 5.5 mm to the bare projections. Their sum is 34.1 mm for the illustrated two-contact version. Check the version and add the actual terminal and wire bend when measuring installed depth. The thread label alone cannot specify the opening.
- **Happ Competition.** The [58-9610-L red](https://na.suzohapp.com/products/pushbuttons/58-9610-L) and [58-9616-L black](https://na.suzohapp.com/products/pushbuttons/58-9616-L) listings describe a longer design and still specify a 1⅛ inch opening (28.575 mm). Neither gives the added length or the production change date. Measure the installed stack, switch and connectors on the actual revision.
- **Crown CWB203C.** The [black listing](https://paradisearcadeshop.com/products/crown-cwb203c-black) says 24 mm and the [blue listing](https://paradisearcadeshop.com/products/crown-cwb203c-blue) says 30 mm. Neither title identifies the drawing revision. Use the [203 drawing notes](#crown-203-drawings) to distinguish the CWB and SDB families. Leave the sample opening unknown until the actual model is matched.

### When published numbers disagree

Keep both sources and check which physical part each describes. Leave the disputed measurement open until the maker resolves it or you measure an identified sample.

| Part | What needs confirmation |
| --- | --- |
| [Baolian short travel](https://www.bao-lian.com/en/products/button-series/strengthened-locking-short-push-button/) | The 10123036 page and [Chinese listing](https://www.bao-lian.com/zh-cn/products/button-series/strengthened-locking-short-push-button/) link the same [rev. 1.1 sheet](https://www.bao-lian.com/wp-content/uploads/2016/05/30加强型卡式按钮-短行程-规格书.pdf#page=2) dated 2019-01-19. Its ordering table ends at 10123035. Confirm the finish and switch before comparing parts. Even for the six listed codes the 24.2 mm dimension stops short of the terminals. |
| [Paradise LED button](https://paradisearcadeshop.com/products/paradise-led-button-black-and-green) | PA-LED-K/G-12V lists both 24–30 mm and 24–28 mm openings. A 1⅛ inch hole exceeds the smaller maximum by 0.575 mm. The description and included parts list also disagree on whether you get a switch. Verify the switch, nut and washer before ordering. Measure from the flange seat to the connected switch and LED socket. The listed 65 mm starts at the plunger. |
| [Zippyy short handle](https://www.sparkfun.com/arcade-joystick-short-handle.html) | SparkFun lists 101 mm overall and a 60 mm joystick height for COM-09182. The [short-actuator manual](https://cdn.sparkfun.com/datasheets/Components/Switches/ZippyyStick.pdf) shows 103.14 and 60.08 mm for ID 6048. Only the manual shows both endpoints. Check the plate face, ball and lowest moving point on the same assembly before estimating clearance. |
| [Sanwa OBSC-24](https://www.sanwa-d.shop/shopdetail/000000000176/) | Sanwa describes a clear version of [OBSF-24](https://www.sanwa-d.shop/shopdetail/000000000110/) but gives the same 30 ± 0.1 mm opening as [OBSC-30](https://www.sanwa-d.shop/shopdetail/000000000177/). The [archived 2020–21 catalog](https://rs2006.co.jp/e/sanwaseimitsu/Sanwa2020OCR.pdf#page=12) shows a 24 mm round option and a 3.9 mm maximum stack for OBSC-24. Confirm the revision before adopting it. Check clip seating on a sample. |

### Record a sample without changing the reference

1. Keep a private record for each assembly. Identify the part code, revision or purchase date, finish, plate or retainer, switch and each attached accessory. Include the source page or drawing revision, sample date, instrument, resolution and units.
2. Mark both measurement endpoints and the viewing side. Record the actual layer thicknesses at the seat, the two measured opening diameters across perpendicular axes, the flange or clip contact and the below-panel projection.
3. Repeat with the plug, wire bend and full control travel. Record what touched, what cleared and what you could not inspect. Keep raw readings separate from the published values.
4. Choose **Record trial** in the [matching assembly plan](../../build/assembly-plans/). Enter observations, evidence references, the fit outcome and any retest for that configuration. Save the trial JSON privately. A different trim, plate or switch needs its own check.

## Hardware catalog and curated supplier references

Reviewed January 1, 2027. These records back the offline supplier catalog (`hardware/supplier-catalog.mts`) and keep manufacturer specifications, exact variants, curated public listings and private builder quotes separate. Retailer listings are reviewed offline as dated snapshots; no live pricing, affiliate tracking or automatic cart creation is used.

- **ZF Switches & Sensors (formerly Cherry) Miniature D4.** Compare the [Miniature D4 preferred parts table](https://switches-sensors.zf.com/products/miniature-d4/), the [D4 series datasheet (rev. 2026-04-29)](https://switches-sensors.zf.com/wp-content/uploads/2026/04/240422-Miniature_D4_Microswitch_Datasheet-1.pdf) and the [D449-V3AA line drawing](https://switches-sensors.zf.com/line-drawings/D449-V3AA.pdf). ZF terminal code `R1` specifies `4.8 × 0.5 mm` (`.187"`) straight quick-connect blades (`D449-R1AA` pushbutton, `D449-R1LD` 26.6 mm straight joystick lever), whereas `V1`/`V3` specifies `6.3 × 0.8 mm` (`.250"`) blades (`D449-V3AA`). See also the [Paradise Arcade Shop Cherry pushbutton microswitch listing](https://paradisearcadeshop.com/products/cherry-pushbutton-microswitch) documenting `D449-R1AA-CF`.
- **Full-size Brook Gen-5 J9 and J4 wiring.** Use the [Gen-5 User Guide](https://www.brookaccessory.com/products/gen5series/index.html) under Support (Gen-5, `Gen-5 _Manual_202508V4.pdf`, page 2) for connector functions, the [numbered board photograph](https://www.brookaccessory.com/products/gen5series/images/fea1-img2.webp) for orientation and the [Brook cable guide](https://www.brookaccessory.com/detail/59387342/) for harness alignment. These assignments apply to `brook-gen5-full` only. The mounting drawing cannot establish electrical assignments.
- **Brook Gen-5 fighting boards and cable.** Each model retains its own specifications, connectors and vendor platform claims (all physical host trials remain untested, and no board includes a harness or USB cable): [Gen-5 and Gen-5 Mini](https://www.brookaccessory.com/products/gen5series/index.html), the [Gen-5 full-size layout drawing](https://www.brookaccessory.com/products/gen5series/images/gen-5-layout.png) (applies to `brook-gen5-full` only — never inherited by Mini, 5X or 5W), [Gen-5X and Gen-5X Mini](https://www.brookaccessory.com/products/gen5xseries/index.html), [Gen-5W wireless](https://www.brookaccessory.com/products/gen5w/index.html) and the [Gen-5W FAQ](https://www.brookaccessory.com/faq/Gen-5_wireless_Fighting_Board/) (preserving the battery inclusion conflict between hero copy and the Specifications table for a 3.7 V ≥ 1800 mAh JST 2.0 mm lithium battery), [Brook User Guides](https://www.brookaccessory.com/download/User_Guide/), [Brook Fighting Board Center / Setting Tools](https://www.brookaccessory.com/download/Setting_Tools/) (Windows or macOS with Google Chrome required), and the standalone [Brook Fighting Board Cable specification](https://www.brookaccessory.com/detail/59387342/) and [official store listing](https://store.brookgaming.com/products/fighting-board-cable) (20-pin + 4-pin `.110"` harness, sold separately).
- **Focus Attack (curated offline listings).** [Brook Gen-5 board](https://focusattack.com/brook-gen-5-native-ps4-ps5-switch-switch-2-pc-fighting-board/), [American wiring bundle (`FA-USA-WIRE-BUNDLE`)](https://focusattack.com/bundle-american-wiring-for-afs-happ-il-enclosure/), [20-pin `.110"` harness (`FA-UFB20PIN-HARNESS`)](https://focusattack.com/20-pin-joystick-button-harness/), [`.187"`-to-5-pin lever-only conversion harness](https://focusattack.com/187-to-5-pin-conversion-harness/), [USB cabling category (Neutrik NAUSB-W reference)](https://focusattack.com/electrical/cabling/by-type/usb/), [Sanwa OBSF-30 black](https://focusattack.com/sanwa-obsf-30mm-pushbuttons-black/), [Industrias Lorenzo PSL-L blue (split into bare vs Cherry D44X `.187"` options)](https://focusattack.com/il-psl-l-translucent-concave-long-stem-pushbutton-blue/), and [Suzo-Happ Player 1 concave white (option-dependent)](https://focusattack.com/suzo-happ-player-1-imprint-concave-long-stem-pushbutton-white/).
- **Retro Arcade Crafts (curated offline listings).** [Brook Gen-5 series board](https://retroarcadecrafts.com/products/brook-gaming-gen-5-series-fighting-board-ps5-ps4-switch-pc), [Sanwa JLF-TP-8YT + OBSF-30/24 + USB board DIY kit](https://retroarcadecrafts.com/products/original-sanwa-jlf-tp-8yt-joystick-obsf-30-24-buttons-usb-board-arcade-diy-kits), [Baolian pushbuttons collection](https://retroarcadecrafts.com/collections/baolian-buttons), [FightBox M8 controller](https://retroarcadecrafts.com/products/fightbox-m8-arcade-game-controller-for-pc-ps-xbox-switch), and [FightBox R8 Mortal Kombat fight stick (unverified/unavailable during offline review)](https://retroarcadecrafts.com/products/fightbox-r8-mortal-kombat-arcade-fight-stick).

## Cabinet structure references

These worked examples inform [cross rails and cleats](../../cabinet/construction/#decide-what-holds-the-shell-together). Their stock sizes, joints and fasteners apply to the individual projects. Check your actual loads, materials and hardware.

- Mike Trello, ArcadeCab. Compare the [framed base and monitor shelf](https://www.arcadecab.com/Base.htm), [rear beams for side spacing](https://www.arcadecab.com/BackBeams.htm) and [ledgers in the second build](https://www.arcadecab.com/CabinetPlans2/CabinetPlans2_Ledgers.html).
- [WOOD Magazine on dadoes, grooves and rabbets](https://www.woodmagazine.com/woodworking-how-to/tool-reviews/tablesaws/cut-cleaner-dadoes-and-rabbets). See the [stopped dado exercise](../../cabinet/construction/#work-a-stopped-dado).
- [Woodsmith on face frames](https://www.woodsmith.com/article/the-secrets-of-a-face-frame/) and [Woodworker’s Journal on a fixed back](https://www.woodworkersjournal.com/folding-work-station-plan/). Compare how the two assemblies resist racking.
- Raw Thrills, [Fast & Furious Arcade manual](https://www.betson.com/wp-content/uploads/2022/10/Fast-and-Furious-Arcade-Manual.pdf#page=10), pages 10–11. The lower monitor installation shows the order of support, mounting and restraint.
- Raw Thrills and Play Mechanix, *Minecraft Dungeons Arcade* four-player [service manual `MC-1.10-5.26.21`](https://rawthrills.com/wp-content/uploads/2021/05/Minecraft-v1.10.pdf) (listed in the [Raw Thrills documents directory](https://rawthrills.com/documents/) alongside the [game overview](https://rawthrills.com/games/minecraft-dungeons-arcade/)). Reviewed as an architectural reference for [open-pedestal rear TV stands](../../cabinet/display-and-ventilation/#plan-a-rear-tv-stand-for-an-open-pedestal): page 5 states whole-machine 65-inch assembled dimensions (`71.70 × 67.79 × 116.71 in`, W × D × H), which are **not** component, console, bracket or other-display dimensions; pages 6–9 illustrate the two-part frame, crossbar, display rails and retaining clips and note that the two documented screen sizes use different mounting details; pages 16–17 show the rear cable cover meeting the stand base without establishing a load-bearing connection; and page 40 diagrams the stand base, paired uprights, tube joiners, welded supports and cross tubes. Measure and physically qualify your own pedestal, stand and display hardware separately.
- [Doc’s modular panel mounting](https://beersmith.com/mame/panel_mounting.htm) shows bearing rails, locating dowels and catches in a removable control system.

## Workshop preparation references

Reviewed December 14, 2026. These sources support the [CNC and laser preparation guide](../../build/cnc-and-laser-preparation/) as planning and hazard-awareness guidance. No machine or physical part was qualified in this documentation pass.

| Source | Scope reviewed and limit |
| --- | --- |
| [APA plywood reference](https://www.apawood.org/engineered-wood-products/plywood-osb/plywood/) | Thickness designations and performance categories; actual sheet measurement remains necessary. |
| [Autodesk cutter radius compensation](https://help.autodesk.com/cloudhelp/ENU/Fusion-CAM/files/GUID89C78618-20FD-4A82-BFB4-BC66AFE417DD.htm) | CAM versus controller compensation; not a toolpath prescription. |
| [LightBurn kerf compensation](https://docs.lightburnsoftware.com/latest/Guides/Test-KerfOffset/) | Edge offset versus overall scale and review of compensation. |
| [ShopBot workholding](https://shopbottools.com/products/holddown/) and [desktop documentation](https://shopbottools.com/support-resources/documentation/desktop/) | Holding-method trade-offs and equipment-specific manuals. |
| [Harvard GSD FabLab CNC router SOP](https://fablab.gsd.harvard.edu/health-and-safety/standard-operating-procedure-sop/cnc-router/) | Example of trained, supervised stock/setup/program review and dust controls. |
| [ACRYLITE routing](https://www.acrylite.co/resources/fabrication-manuals/routing-premium-acrylite-acrylic-sheet) and [drilling](https://www.acrylite.co/resources/fabrication-manuals/drilling-acrylite-acrylic-sheet) | Acrylic-specific tooling, chip evacuation and stress; no copied feeds/speeds. |
| [HSE MDF FAQs](https://www.hse.gov.uk/woodworking/faqs.htm) and [OSHA wood dust](https://www.osha.gov/etools/woodworking/production/wood-dust) | Composite variability and dust extraction; actual product SDS and local safety rules still apply. |
| [Trotec unsuitable laser materials](https://www.troteclaser.com/en-nz/resources/faqs/unsuitable-materials-laser-processing) and [MIT EHS laser safety](https://ehs.mit.edu/workplace-safety-program/laser-cutter-safety/) | Material restrictions, ventilation, training, interlocks and fire risk. Neither establishes a universal approved-material list. |

## Research still to do

The 82 [manufacturer hardware profiles](../hardware-profiles/) include eleven Seimitsu drawings, fourteen official Sanwa product specifications, eight Industrias Lorenzo drawing records, five Qanba size/fixing records, four GamerFinger Black G3 listings, eight E-Switch configurations, eight Ultimarc configurations, nine revision-matched Baolian configurations, four IST Alpha lever specifications, four Crown button drawings and seven Crown lever drawings, with explicit unknown dimensions and measurement reference planes. The [official OBSC-24 listing](https://www.sanwa-d.shop/shopdetail/000000000176/) conflicts with itself on the hole diameter and is excluded until confirmed. Physical fit, current production revisions, other manufacturers, exact mounting-plate templates, all historical layout variants, detailed cable/board profiles and cabinet cut-list qualification still require evidence. Further investigate the historic contributor and vendor links that have not been recovered. Record the exact revision and evidence for each proposed product specification; when a manufacturer drawing and a physical part differ, surface the discrepancy rather than guessing.

Initial survey December 12, 2026. Historical sources, iL drawings and sample comparisons updated December 28, 2026. Report corrections or further sources in [GitHub Issues](https://github.com/zevarix/arcade-builders/issues).

## Compare a sample

In Controller, select a button and choose **Choose hardware reference → Compare a sample**. Pick the disputed specification. Check the links and measurement endpoints first. Record the sample identifier, revision, instrument, resolution, reading in millimetres and your observations. Use **Save sample JSON** for each reading. If you check two dimensions on one part, reuse the specimen ID and give each file a distinct name. Files stay local. Keep them separate from design files.

Open **Installation record** to log the trial date, revision or date code, measurement planes, retainer or plate, panel layers, plug, wire path and moving clearance. Give a reason for an inapplicable field. Choose **Pending** for an unfinished trial. **Fits this setup**, **Interference** and **Inconclusive** require a complete record. These are your observations for one assembly. Saving a trial leaves the catalog unchanged.

**Open sample JSON** accepts earlier version 1 files with a blank installation record and a pending outcome. New files use version 2 and include your installation entries. Keep each file under 8 KiB.

For example, if a test opening measures **28.575 mm**, the Paradise comparison places it inside one published range and **0.575 mm above** the other. Check the washer and nut on scrap. An instrument’s resolution alone gives no uncertainty bound. A match to a published number cannot establish the revision or the installed fit.

For Zippyy, compare overall height and ball-to-plate height in separate files. For Baolian, verify the ordering code first. Only 10123030–10123035 have a seat-to-body comparison against the rev. 1.1 drawing. The 10123036 worksheet records your measurement without assigning a nominal depth.

For U-Trak with the optional trim, compare the same opening against each alternative. At **88.9 mm** the opening matches 3½ inches but falls **1.1 mm** below 90 mm. Check the narrowest rim overlap. For SpinTrak CSKLGBLK, measure the outside of the knob. The [iL RGB example](../hardware-profiles/#how-far-does-the-illustrated-assembly-project-below-a-19-mm-panel) uses the thickness through the layers under the nut.

The worksheet withholds a numerical comparison when the codes or endpoints cannot be matched. Check the [Mini header](../../build/board-mounting/#check-the-header-height) from the underside of the PCB and [service switch terminals](../hardware-profiles/) from the seating face. Personal measurements never change the catalog.
