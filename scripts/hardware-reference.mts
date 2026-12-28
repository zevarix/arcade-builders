import { mountingLabel } from '../hardware/button-catalog.mts';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  hardwareCatalog,
  validateCatalog,
  assessPanelThickness,
  holeLabel,
} from '../hardware/catalog.mts';
import type { ButtonProfile, LeverProfile } from '../hardware/catalog.mts';
import { controlDeckCatalog, validateControlDeckCatalog } from '../hardware/deck-catalog.mts';
import type { PublishedPair } from '../hardware/deck-catalog.mts';

const reference = fileURLToPath(
  new URL('../handbook/src/content/docs/reference/hardware-profiles.md', import.meta.url),
);
const label = (p: ButtonProfile | LeverProfile): string =>
  '[' +
  p.manufacturer +
  ' ' +
  p.model +
  (p.kind === 'lever' && p.plate !== null ? ' (' + p.plate + ' base)' : '') +
  '](' +
  p.source.url +
  ')';
const missing = (value: number | null | undefined): string =>
  value == null ? 'Unknown' : String(value);

function orderingNote(p: ButtonProfile | LeverProfile): string[] {
  if (!p.ordering) return [];
  const source = p.source;
  return [
    '- **' +
      label(p) +
      ':** ' +
      p.ordering.variants.map((v) => v.sku + ' (' + v.color + ')').join(', ') +
      '. Rev. ' +
      source.revision +
      ' (' +
      source.documentDate +
      '); ordering PDF p. ' +
      p.ordering.page +
      ' (printed ' +
      p.ordering.printedPage +
      '), drawing PDF p. ' +
      source.page +
      ' (printed ' +
      source.printedPage +
      ').',
  ];
}

function renderDeckReference(): string[] {
  validateControlDeckCatalog(controlDeckCatalog);
  const pair = (v: PublishedPair): string =>
    (v.approximate ? 'Approx. ' : '') + v.mm + ' mm / ' + v.inches + ' in (listed)';
  const ball = controlDeckCatalog.profiles.find((p) => p.kind === 'trackball');
  const spinner = controlDeckCatalog.profiles.find((p) => p.kind === 'spinner');
  if (!ball || !spinner) throw Error('Missing control-deck profiles');
  const m = ball.mounting;
  return [
    '## Trackballs and spinners',
    '',
    'Trackball and spinner references can be explicitly selected in the studio. Choose the published opening basis or accessory size; an undocumented bore is not inferred. The version-one [control-deck catalog](../../../control-deck-catalog.json) is separate from the version-three button/lever catalog. Neither qualifies a machining plan.',
    '',
    '### [Ultimarc U-Trak](' + ball.source.url + ')',
    '',
    'Nominal ball: ' +
      ball.nominalBallDiameterIn +
      ' in. Maximum panel thickness as listed: ' +
      pair(ball.maxPanelThickness) +
      '. The ball diameter is not the panel opening.',
    '',
    ...ball.variants.map(
      (v) =>
        '- **' +
        (v.trim ? 'With trim' : 'Without trim') +
        ':** ' +
        pair(v.opening) +
        ' panel opening.' +
        (v.alternateOpeningMm === null
          ? ''
          : ' Separate alternatives are ' +
            v.alternateOpeningMm +
            ' mm and ' +
            v.alternateOpeningInches +
            ' in.') +
        (v.preferredThickness === null
          ? ''
          : ' Preferred thickness: ' + pair(v.preferredThickness) + '.'),
    ),
    '',
    'Ultimarc lists the optional trim as [' +
      ball.trimListing.sku +
      '](' +
      ball.trimListing.url +
      '). The installation instructions give the opening choices. Published unit pairs differ, so verify the selected trim and panel stack. The illustrated housing height is ' +
      pair(ball.illustratedHousingHeight) +
      '. Installed depth is unknown.',
    '',
    'The top view shows ' +
      m.fastenerCount +
      ' housing holes of diameter ' +
      m.housingHoleDiameterMm +
      ' mm and ' +
      m.spacingMm.x +
      ' by ' +
      m.spacingMm.y +
      ' mm spacing (' +
      m.listedSpacingIn +
      ' in listed). Panel instructions specify blind insert bores of ' +
      pair(m.insertBore) +
      ', not through-panel holes. Signed positions and blind depth are unknown. Verify the actual unit, rearward arrow orientation and screw engagement.',
    '',
    '### [Ultimarc SpinTrak](' + spinner.source.url + ')',
    '',
    'Published resolution: ' +
      spinner.pulsesPerRevolution +
      ' pulses per revolution. Knobs and flyweights are selected separately. Mounting bore, thickness limit and installed envelope remain unknown.',
    '',
    'The [SpinTrak dimensional illustration](' +
      spinner.dimensionalIllustration.url +
      ') was reviewed on ' +
      spinner.source.reviewedOn +
      '. ' +
      spinner.unresolved.slice(0, 2).join(' '),
    '',
    'Each link identifies one part number checked against the listing. Selecting a size leaves the choice of finish to the builder.',
    '',
    ...spinner.attachments.map(
      (a) =>
        '- **' +
        a.id +
        ' (' +
        a.kind +
        ')** · [' +
        a.listing.sku +
        '](' +
        a.listing.url +
        ') · ' +
        a.diameterMm +
        ' mm visible diameter.',
    ),
    '',
    'Small and large flyweights are separate options with unknown dimensions. Attachment size does not establish an opening or underside clearance. See the [official accessory list](' +
      spinner.supportingSources[0] +
      ').',
    '',
  ];
}

export function renderHardwareReference(): string {
  validateCatalog(hardwareCatalog);
  const buttons: readonly ButtonProfile[] = hardwareCatalog.profiles.filter(
    (p) => p.kind === 'button',
  );
  const levers: readonly LeverProfile[] = hardwareCatalog.profiles.filter(
    (p) => p.kind === 'lever',
  );
  const thickness = (p: ButtonProfile): string => {
    const range = p.panelThicknessMm;
    if (!range) return 'Unknown';
    return range.min === null
      ? 'Max ' + range.max + ' (min unknown)'
      : range.max === null
        ? 'Min ' + range.min + ' (max unknown)'
        : range.min + '–' + range.max;
  };
  const evidence = (p: ButtonProfile): string =>
    p.evidence === 'community-cad'
      ? 'Community CAD (' + (p.source.revision ?? 'unversioned') + ')'
      : p.source.page === null
        ? p.evidence === 'manufacturer-drawing'
          ? 'Unpaginated drawing'
          : 'Official specification'
        : 'Drawing p. ' + p.source.page + (p.source.revision ? ', rev ' + p.source.revision : '');
  const buttonRows = buttons.map((p) =>
    [
      label(p),
      mountingLabel(p),
      holeLabel(p),
      missing(p.flangeDiameterMm),
      thickness(p),
      evidence(p),
    ].join(' | '),
  );
  const dimensionColumns: readonly (readonly [
    heading: string,
    separator: string,
    cell: (p: ButtonProfile) => string,
  ])[] = [
    ['Model', '---', label],
    ['Cap', '---:', (p) => missing(p.capDiameterMm)],
    ['Body / thread', '---', (p) => p.bodyThread ?? missing(p.bodyCalloutDiameterMm)],
    ['Rim above seat', '---:', (p) => missing(p.flangeSeatToRimTopMm ?? null)],
    ['Cap above seat', '---:', (p) => missing(p.aboveFlangeSeatMm)],
    ['Seat to bare terminal', '---:', (p) => missing(p.flangeSeatToTerminalTipMm)],
    ['Seat to body end', '---:', (p) => missing(p.flangeSeatToBodyEndMm)],
    ['Overall length', '---:', (p) => missing(p.overallLengthMm)],
    [
      'Nut radius',
      '---',
      (p) => (p.retainerOutsideRadiusMm === null ? 'Unknown' : 'R' + p.retainerOutsideRadiusMm),
    ],
    ['Nut thickness', '---:', (p) => missing(p.retainerThicknessMm)],
  ];
  const dimensionRows = [
    dimensionColumns.map(([heading]) => heading),
    dimensionColumns.map(([, separator]) => separator),
    ...buttons.map((p) => dimensionColumns.map(([, , cell]) => cell(p))),
  ];
  const leverRows = levers
    .filter((p) => p.evidence === 'manufacturer-drawing')
    .map((p) =>
      [
        label(p),
        p.plateWidthMm + ' × ' + p.plateDepthMm,
        missing(p.plateThicknessMm),
        missing(p.roundMountHoleDiameterMm),
        p.upperShaftReferenceHeightMm === null
          ? 'Unknown / variant-specific'
          : p.upperShaftReferenceHeightMm + ' (' + p.upperShaftReference + ')',
        missing(p.plateTopToBottomMm),
        p.shaftThread ?? 'Unknown',
      ].join(' | '),
    );
  const example = buttons.find((p) => p.id === 'seimitsu-ps-14-g');
  if (!example) throw Error('Missing worked example');
  if (assessPanelThickness(example, 19.05) !== 'outside-documented-range')
    throw Error('Invalid worked example');
  return [
    '---',
    'title: "Manufacturer hardware profiles"',
    'description: "Traceable model-specific dimensions, mounting references and qualification gaps."',
    'sidebar:',
    '  order: 7',
    '---',
    '',
    'These reference records describe exact named models and plate variants from manufacturer drawings or official specifications, not qualified drilling templates. Every model links to its evidence. The Seimitsu drawings (page 1) and Sanwa product listings were reviewed on December 12–13, 2026; neither establishes a production revision. The Industrias Lorenzo English drawings identify document revisions 1.0.0, 2.0.0 or 3.0.0. Check the production revision separately. The Qanba KS, LX Clear, Clear and KT figures and the four GamerFinger Black G3 listings were reviewed December 19, 2026. None identifies a production revision; listed opening intervals and elevation callouts are distinct from the body diameter. The Ultimarc drawings and corresponding product listings were reviewed December 19, 2026; unpaginated drawings do not establish a page number or production revision. Baolian document revisions and ordering pages were checked against the matching dimensioned variants on December 19–20, 2026; cover pages count in the PDF page index.',
    '',
    ':::caution[Do not cut from this table alone]',
    'All profiles are physically untested. The editor uses circular planning geometry. For action and auxiliary buttons, explicitly applying a reference sets the documented nominal hole if available and any known flange diameter. If the manufacturer leaves the opening unspecified, the existing opening is retained. For a documented interval the chooser also keeps it unless you enter a measured opening in millimeters. Preview the change before applying. Lever references remain documentation only. Trackball and spinner references support explicit configuration selection; mounting features remain unqualified. The editor does not verify underside collisions. Measure the actual hardware and mounting stack before machining.',
    ':::',
    '',
    '## Buttons',
    '',
    'All dimensions are in millimeters. Hole means a documented nominal opening or permitted opening interval; flange is the visible outer diameter where documented. One-sided thickness specifications are incomplete. An interval does not specify a drill size. Unknown values are never assumed to be zero.',
    '',
    '| Manufacturer / model | Fixing | Hole | Flange | Panel thickness | Evidence |',
    '| --- | --- | ---: | ---: | --- | --- |',
    ...buttonRows.map((row) => '| ' + row + ' |'),
    '',
    '### Additional dimensional callouts',
    '',
    'Body is the indicated diameter or nominal thread designation, not a maximum retaining-hardware envelope. Rim above seat and cap above seat measure from the flange seating plane to the respective tops; the raised 3D preview uses the documented dimensions without qualifying fit. The Seimitsu seat-to-terminal dimension ends at the bare terminal tip; iL overall and seat-to-body-end dimensions refer to the illustrated assembly. None includes a qualified connector envelope.',
    '',
    'Scroll horizontally to see all columns, or focus the table region and use the arrow keys.',
    '',
    '<div class="hardware-dimension-table" role="region" aria-labelledby="additional-dimensional-callouts" tabindex="0">',
    '',
    ...dimensionRows.map((row) => '| ' + row.join(' | ') + ' |'),
    '',
    '</div>',
    '',
    'The standard-model Sanwa official listings specify SW-68, nominal 24/30 mm holes with ±0.1 mm tolerance, and maximum thickness 3.9 mm (OBSF) or 5 mm (OBSN). They do not supply complete flange or retainer dimensions or a minimum thickness. The separately reviewed OBSFE-24/30 elastomer, OBSC-30 clear and OBSJ-30 metallic models specify 3.9 mm maximum. OBSF-30RG specifies 3.7 mm maximum and the RG-SG switch. Do not generalize these values. The official OBSC-24 listing identifies a 24 model but states a 30 mm mounting hole; it is excluded until this discrepancy is resolved.',
    '',
    'The iL A0201, A0211 and A0213 technical drawings specify M28 body threads and a separate 28.5 mm panel opening, not 28 mm or an exact 1-1/8 inch hole. The standard PSL has a 20 mm upper thickness limit; the long concave and convex models specify 25 mm. Switch options include 6.35 mm and 4.75 mm terminals and mini-switch variants; measure the selected switch, mating connector and cable.',
    '',
    'The A0204 PSL-MI English revision 3.0.0 drawing specifies a 28.5 mm panel opening, 34 mm flange, 21.5 mm cap, 42.7 mm illustrated overall length and 1–20 mm panel range. Its 28 mm body diameter callout does not explicitly designate a thread. It uses an internal miniature switch; the related unthreaded A0203 is not the same configuration.',
    '',
    'The independently reviewed Qanba Gravity LX Clear 30 and Clear 30 screw-in figures both specify 30–32 mm openings and 1–13 mm panels. Their cap-to-seat heights sum to 6.5 mm (3.5 + 3 and 2.7 + 3.8 respectively), with rim tops 3 and 3.8 mm above the seat. Both KS sizes have a 2.8 mm rim height and 5.6 mm seat-to-cap height. The 19.7 mm dimension ends at the barrel, the 5.97 mm dimension spans the nut thickness, and the 4.95 mm dimension spans the exposed terminals only. Seat-to-terminal depth, nut diameter and thread designation remain unknown. KT 30 measures 6.14 mm from seat to cap top (3.26 + 2.88), 2.88 mm from seat to rim top, and 28.25 mm from seat to bare terminal tips. Its 28.9 mm body callout does not specify a mounting hole. Do not transfer the KS limits to KT; the KT 24 product photographs do not supply size-specific mounting dimensions.',
    '',
    'For PV2, choose the actuator and termination separately. Flat, high and domed tops stand 1.5, 3.1 and 3 mm above the flange seat. Solder tabs reach 17 mm. On the screw version the bore center is 15.9 ± 1 mm from the seat and the block ends at 19 mm. Measure the extra screw projection. Leave additional space for the lead and tool. The part codes follow the manufacturer configurator. Verify availability before ordering.',
    '',
    'For PV4F2B0SS use drawing 52-PV4F2B0SS revision D (ECO-104373). This unlit SPDT part uses a 19–19.2 mm round opening and a 1–11 mm panel. From the seating face the body ends at 27.5 mm and the bare tabs at 35 mm, both ±1 mm. The [March PV4 sheet](https://configured-product-images.s3.amazonaws.com/Datasheets/PV4.pdf#page=2) gives 36.9 ± 1 mm to the tabs. Check the revision and actual installed leads. Keep the two values separate.',
    '',
    'E-Switch service switches were reviewed on December 26–27, 2026. For PV0H240SS use drawing 52-PV0H240SS revision F. For PV2F240SS use the March 2026 PV2 series sheet, pages 1–3, flat actuator with solder terminals. Both specify a one-sided opening allowance of +0.20/−0.00 mm and a 1–6 mm panel. The [older PV2F240SS drawing](https://configured-product-images.s3.amazonaws.com/2D/specs/PV2F240SS.pdf) gives a 16 mm nominal opening, 6 mm maximum and 17 ± 0.5 mm terminal depth. The series sheet gives 17 ± 1 mm. Confirm the actual revision. Neither terminal depth includes wiring, and the thread designation cannot establish usable engagement or nut clearance.',
    '',
    'GamerFinger HBFS Black G3 listings identify four exact SKUs: HBFS-B24K, HBFS-S24K, HBFS-B30K and HBFS-S30K. Only 24 Screw and 30 Buckle specify panel thickness (1–10 and 2–4 mm respectively). The stated hole sizes are nominal, without a tolerance. The listed switch travel is not an installed button height. The flange, cap, mounting retainer, underside and connector geometry remain unknown for these listings.',
    '',
    'Ultimarc Classic identifies a body thread, not a nominal opening; the current [Classic listing](https://www.ultimarc.com/arcade/buttons/classic-pushbuttons/) warns of changing thread lengths. The [chrome Ultralux](https://www.ultimarc.com/arcade/buttons/ultralux-chrome-illuminated-pushbuttons/) and [translucent Ultralux](https://www.ultimarc.com/arcade/buttons/ultralux-translucent-illuminated-pushbuttons/) each specify an opening interval of 28–30 mm and 3.8 mm rim height. The 28 mm drawing callout is the body, not a drill size. The standard LED configuration is not an RGB harness envelope. GoldLeaf specifies a maximum panel thickness of 19 mm and 10 mm depth for its moving part alone; flange, opening and complete depth are unknown.',
    '',
    'The Seimitsu threaded drawings call out the outer nut radius. A GN nut therefore occupies a nominal 35 mm diameter (2 × 17.5); it extends beyond the 33 mm visible flange. The DN nut occupies a nominal 28.4 mm diameter. That is not the total underside clearance: the switch, terminals, connectors, tool access and wiring remain to measure. Unknown is not zero.',
    '',
    '### How far does the illustrated assembly project below a 19 mm panel?',
    '',
    'Compare two iL assemblies reviewed December 28, 2026. Each drawing gives a 28.5 mm opening, M28 thread and a 1–20 mm panel range. For a first check, subtract the height above the flange seat and the local panel stack from the illustrated overall length.',
    '',
    '- [PSL/CV A0212](https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=990#page=2) · 64.2 − 7.8 − 19 = **37.4 mm** below the panel. Check which switch is fitted. A 22 mm stack exceeds the A0212 limit, even though it is within the long A0213 range.',
    '- [PSL-H+PCI LED RGB Milky A0201C4TT000](https://www.industrias-lorenzo.com/en/index.php?controller=attachment&id_attachment=996#page=1) · 65.1 − 7.6 − 19 = **38.5 mm** below the panel. Identify the CH3T-4,75 switch and RGB board. Check the route and bend of the 200 mm lead separately.',
    '',
    'Those are estimates for the drawn assemblies. Before placing a support rail, measure the underside projection with the actual switch, mating terminals and cable in place. Check nut access and the path for removing the switch.',
    '',
    '### Crown 203 button identification',
    '',
    'Match the prefix and suffix. The CWB 203 A keeps your existing hole. The threaded CWB 203 C drawing specifies a 27.5 mm opening. Both SDB Cherry models specify 30 mm and show a nut and clips. Their English and Korean thickness limits disagree, so the chooser leaves thickness unknown. [Compare the drawings and model numbers](../sources/#crown-203-drawings) before changing a panel.',
    '',
    '### Baolian button ordering references',
    '',
    'Each entry groups only order codes covered by the same revision, drawing and click configuration. Body diameters, clip spans, advertised nominal size and threaded body designations do **not** specify the opening. The picker preserves the existing hole and applies the documented flange; panel thickness and complete wired clearance remain unknown. Rim-only dimensions are retained, but the cap height is illustrative where the cap top is not dimensioned.',
    '',
    ...buttons.flatMap(orderingNote),
    '',
    'Round-Locking III shows a 38.3 mm free clip span and two body callouts (29.66 and 29.4 mm), not a cutout. Its 7.42 mm seat-to-cap height combines the 3.5 mm rim and 3.92 mm cap extension. The short-travel drawing combines 3.5 and 3.7 mm for 7.2 mm; the 24.2 mm length ends at the illustrated body, not at terminal tips. 10123036 is not in the ordering table. The 24 / 28 threaded drawings show M24 × 2 and M28 × 1.5; the 23 and 27.8 mm callouts end at different lower faces than the 26 and 33.3 mm body ends. Do not treat them as bare-terminal depths or connector clearance. The AC1 revision 1.0 (2019-06-24) sheet lacks an exact ordering code; it remains a family-level research lead.',
    '',
    '### OpenStickCommunity printable OSB buttons',
    '',
    'The OpenStickCommunity OSBMX v2, OSBLP v2, OSBHE v2 and OSBLP v2 SiTong Edition button profiles are CAD-derived from `OpenStickCommunity/Hardware` commit `99a8e6f` (CC BY 4.0, © 2025 TheTrain). Because upstream does not document panel cutout tolerances, FDM print shrinkage, or allowable panel thickness limits, the chooser preserves your existing hole and leaves panel thickness unknown (while warning when thickness exceeds the ~6 mm geometric thread-engagement ceiling). Standard Nut outside diameters (29.36–29.56 mm for 24 mm buttons; 34.68–34.76 mm for 30 mm buttons) can interfere on tight leverless pitches such as 28.5 mm; the Thin Nut variants (28.00 / 33.50 mm) provide tighter clearance but are undocumented in the upstream MX and LP READMEs. OSBHE v2 adds 4 mm of body depth (16.2 mm vs 12.2 mm) plus a bottom-mounted JST PH 3-pin header and requires GP2040-CE v0.7.12+ (with an external ADC mux board for more than 3–4 buttons). The OSBLP v2 SiTong Edition omits a printed plunger and relies on a purchased third-party non-art SiTong cap whose dimensions remain unknown. See the [OpenStickCommunity reference](../openstick-community/) for full provenance and attribution.',
    '',
    '#### Will two 24 mm OSBMX v2 buttons fit side by side?',
    '',
    '![Underside view with enlarged details showing standard nuts overlapping and thin nuts separated.](../../../assets/diagrams/osb-retainers.svg)',
    '',
    'At **28.5 mm center spacing**, the 28 mm flanges leave 0.50 mm between them above the panel. Check the underside separately. Subtract both nuts’ outside radii from the center spacing.',
    '',
    '- **Standard nuts** take up 2 × 14.78 mm = 29.56 mm. Their circular envelopes overlap by **1.06 mm**.',
    '- **Thin nuts** take up 2 × 14 mm = 28 mm. The nominal gap is **0.50 mm**.',
    '',
    'These dimensions come from TheTrain’s [OpenStickCommunity CAD](../openstick-community/). Print and measure a pair before committing to the spacing. Check that you can turn each nut with the other button installed.',
    '',
    '### Worked example: a 3/4-inch wood panel',
    '',
    'A 0.75-inch panel is 19.05 mm thick. The PS-14-G and PS-14-D drawings specify a 1.2–3.0 mm mounting plate. A full-thickness 19.05 mm mounting location is outside that documented range and the Sanwa standard-model maximums. The GN and DN drawings do not specify allowable thickness. The iL PSL, PSL-L, PSL-L/CV and PSL-MI drawings do include 19.05 mm within their documented ranges; this establishes only one dimension, not actual fit. Verify thread engagement, material, added layers, nut access and connectors with the actual hardware before cutting.',
    '',
    '## Joystick levers',
    '',
    'The base plate designation is part of the profile. These are dimensions of the indicated plate and round mounting-hole callout, not a full bolt/slot template. Vertical values reference the upper central plate plane in the drawing; they are not installed protrusion or depth below the finished panel.',
    '',
    '| Drawing / model | Plate width × depth (mm) | Plate thickness (mm) | Round hole (mm) | Upper shaft reference (mm) | Plate top to bottom (mm) | Shaft thread |',
    '| --- | --- | ---: | ---: | --- | ---: | --- |',
    ...leverRows.map((row) => '| ' + row + ' |'),
    '',
    'The LS-32 SE drawing measures to the exposed thread tip; the LS-32-01 SS drawing uses the shaft shoulder. Do not subtract these values as though their upper reference were identical. A flat and stepped plate are different installation conditions. For those Seimitsu models, the shaft opening and complete slot geometry remain unknown. Mounted depth and cable envelope require verification for every model. Seimitsu also [announced an LS-32 family retaining-ring change on August 25, 2023](https://seimitsu.co.jp/post-2391/); confirm the actual unit revision.',
    '',
    '### Partial mounting callouts',
    '',
    'Absolute X/Y offsets below are the magnitudes of indicated round-hole offsets from the shaft centerlines, not signed coordinates or a complete bolt pattern. The SE holes are staggered; the VF drawings depict two round holes on the horizontal centerline. Do not infer unmarked slot centers or lengths from the table. The side-view span is one illustrated width, not an installed or moving underside envelope.',
    '',
    '| Model | Absolute X offset (mm) | Absolute Y offset (mm) | Illustrated side-view span (mm) |',
    '| --- | ---: | ---: | ---: |',
    ...levers.flatMap((p) =>
      p.mountingCallouts
        ? [
            '| ' +
              [
                label(p),
                p.mountingCallouts.roundHoleAbsXmm,
                p.mountingCallouts.roundHoleAbsYmm,
                p.mountingCallouts.sideViewSpanMm,
              ].join(' | ') +
              ' |',
          ]
        : [],
    ),
    '',
    'The LS-58-01 SS P=40 drawing labels a 59 mm mounting-tab span and a separate 65 mm central span. Its upper height is measured to the ball underside, not the thread tip; the drawing does not identify the shaft thread. The LS-56 and LS-56-01 VF drawings have the same plate dimensions but different illustrated side-view spans (67.3 and 64 mm). Do not infer interchangeable connector clearances.',
    '',
    '### Industrias Lorenzo panel mounting references',
    '',
    'The panel drawings specify a central shaft opening and several mounting feature groups. X and Y are the axes of the panel mounting illustration, not an assumed orientation in the finished cabinet. Flattened round features retain their indicated diameter and flat-to-flat width rather than being described as ordinary drill holes. These callouts are incomplete references, not signed coordinates, a cutting file, manufacturing tolerances or a fit guarantee.',
    '',
    '| Model / evidence | Shaft opening (mm) | Feature | Count | X center spacing (mm) | Y center spacing (mm) |',
    '| --- | ---: | --- | ---: | ---: | ---: |',
    ...levers.flatMap(
      (p) =>
        p.panelMountingCallouts?.groups.map(
          (g) =>
            '| ' +
            [
              label(p) + ' (panel drawing p. ' + p.panelMountingCallouts?.page + ')',
              missing(p.shaftOpeningDiameterMm),
              'Diameter ' +
                g.diameterMm +
                (g.shape === 'round'
                  ? ' (round)'
                  : '; ' + g.flatWidthMm + ' across ' + g.flatAxis?.toUpperCase() + ' flats'),
              g.columns * g.rows,
              g.spacingXmm,
              g.spacingYmm ?? 'Single row',
            ].join(' | ') +
            ' |',
        ) ?? [],
    ),
    '',
    'For A03442, the illustrated standard assembly is 146.5 mm long with the handle top 86.95 mm above the plate. The PCB option is a distinct configuration. The right half-span label in the panel drawing appears inconsistent with the total round-hole center spacing, so no signed coordinates are inferred. Confirm the actual part and drawing with the manufacturer before machining.',
    '',
    'A03551 lists 70, 80 and 87 mm handle-top heights with 24, 34 and 41 mm dust covers respectively. Its illustrated 126 mm overall length is not a universal length for every shaft option. The 43.2 mm side-view dimension does not reach the lowest shaft tip; do not treat it as installed depth. Optional threaded shafts remain separate configurations.',
    '',
    '### Ultimarc and Crown mounting references',
    '',
    'Standard UltraStik 360 oval and ball tops have separate heights. The [flight elevation](https://www.ultimarc.com/images/1/u360f_dims.jpg) pairs with a different flight mounting diagram. These dimensioned plan spacings do not identify all slots, shaft openings or drilling tolerances.',
    '',
    'The [Crown 303](../sources/#crown-303-lever-drawings) and [309](../sources/#crown-309-lever-drawings) drawings measure X between the centers of the outer slot ends and Y between the slot rows. Check the [plate and wired clearance](../joystick-mounting-plates/#crown-309-replacement) before reusing a panel. The drawings give no panel opening diameter.',
    '',
    '| Model | Feature | X spacing (mm) | Y spacing (mm) |',
    '| --- | --- | ---: | ---: |',
    ...levers.flatMap((p) => {
      const spacing = p.mountingSpacingsMm;
      return spacing
        ? ['| ' + [label(p), spacing.feature, spacing.x, spacing.y].join(' | ') + ' |']
        : [];
    }),
    '',
    '### Ultimarc plate and accessory boundaries',
    '',
    ...levers.flatMap((p) => {
      const span = p.illustratedPlanSpanMm;
      return span
        ? [
            label(p) +
              ': plate ' +
              p.plateWidthMm +
              ' × ' +
              p.plateDepthMm +
              ' mm; illustrated plate-and-motor span ' +
              span.width +
              ' × ' +
              span.depth +
              ' mm. Neither includes the separate control board or qualified wiring clearance.',
            '',
          ]
        : [];
    }),
    'The [UltraStik 360 product listing](https://www.ultimarc.com/arcade-controls/joysticks/ultrastik-360-oval-top-en-2/) describes longer shaft and restrictor options separately; flight versions are not compatible with the standard restrictors. A [front-mounted ball-top restrictor kit](https://www.ultimarc.com/arcade-controls/joystick-accessories/ultrastik-front-mounted-restrictor-kit-for-ball-top/) requires a 32 mm panel opening for that kit, not for the base lever. The Mag-Stik Plus drawing gives 54 mm from below the plate, not from the plate top; its alternate ball top is not the illustrated grip. Verify the actual accessory, finished panel stack and clearance.',
    '',
    '### Baolian joystick ordering and reference planes',
    '',
    'Match the exact code to the drawing before selecting a plate or ball configuration. Joystick levers remain documentation-only. The table reports the actual drawing diameter, which can differ from the nominal ball advertised in the ordering table.',
    '',
    ...levers.flatMap(orderingNote),
    '',
    'Scroll horizontally to see all columns, or focus the table region and use the arrow keys.',
    '',
    '<div class="hardware-dimension-table" role="region" aria-labelledby="baolian-joystick-ordering-and-reference-planes" tabindex="0">',
    '',
    '| Model | Ball Ø (mm) | Plate top to ball underside (mm) | Plate underside to illustrated bottom (mm) | Plate top to same bottom (mm) |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...levers
      .filter((p) => p.ordering)
      .map(
        (p) =>
          '| ' +
          [
            label(p),
            missing(p.ballDiameterMm),
            missing(p.ballUndersideAbovePlateMm),
            missing(p.plateUndersideToBottomMm),
            missing(p.plateTopToBottomMm),
          ].join(' | ') +
          ' |',
      ),
    '',
    '</div>',
    '',
    'For the Hall 10111200 lit connector configuration, the drawing labels 57.7 mm from the plate underside, and the 2 mm plate gives 59.7 mm from the top to the same bottom line. The no-connector drawings give 55.9 mm and 57.9 mm respectively. These are not depths beneath the finished panel or wired clearances. The 35 mm with-connector drawing on PDF p. 9 has no matching ordering code and is excluded. The Hall drawings call out a 65 mm housing in two elevations and partial 5.5 mm round holes; no complete slot or shaft-opening pattern is established. The BL iron-base 56 ± 5 mm operating diameter is motion, and its illustrated 86.5 mm underside span includes protrusions; neither is a shaft opening or a complete installation envelope.',
    '',
    '### IST Alpha multi-mount levers',
    '',
    'Check the model code and switch before ordering a replacement. IST lists a flat collar, a bat top and a round gate for each of these assemblies. The four individual specifications and plate drawings were reviewed on December 20, 2026. No production revision is stated.',
    '',
    ...levers.flatMap((p) => {
      const spec = p.alphaSpecification;
      if (!spec) return [];
      return [
        '- **' +
          label(p) +
          '** — ' +
          spec.switchDescription +
          ', ' +
          spec.connectorPins +
          '-pin connection. The ' +
          spec.bodyHeightMm +
          ' mm body measurement excludes the ' +
          spec.excludes +
          '.',
      ];
    }),
    '',
    'Each drawing shows a 95 × 65 mm plate with a 35 mm center bore. IST separately calls for a panel opening of **at least 35 mm**. A 30 mm panel opening falls 5 mm short in diameter. Check the dust cover, fasteners and full stick travel before changing the panel.',
    '',
    'IST warns that the body measurement can vary by 2–3 mm with measuring method. Leave installed depth unknown until you can [measure the assembled lever](../joystick-mounting-plates/#ist-alpha-49s-shaft-opening) with its cable attached. Plate thickness and a complete fastener pattern remain unverified.',
    '',
    '### Sanwa official mounting-size specifications',
    '',
    'These listings state a mounting size, not the overall plate dimensions. The no-plate JLF models specify two-point mounting; the flat-plate models specify a rectangular mounting size. Hole sizes, slot geometry, shaft opening and installed clearance remain unknown. The listed tilt is not a measured in-use result. All five list selectable 4/8-way operation and a separately sold ball top.',
    '',
    '| Model | Listed mounting size (mm) | Flat plate included | Shaft cover included | Tilt |',
    '| --- | --- | --- | --- | --- |',
    ...levers.flatMap((p) => {
      const spec = p.mountingSpecification;
      if (!spec) return [];
      return [
        '| ' +
          [
            label(p),
            spec.crossSpanMm === null
              ? spec.spanMm + ' (two-point)'
              : spec.spanMm + ' × ' + spec.crossSpanMm,
            spec.flatPlateIncluded ? 'Yes' : 'No',
            spec.shaftCoverIncluded ? 'Yes' : 'No',
            '±' + spec.tiltAngleDeg + '°',
          ].join(' | ') +
          ' |',
      ];
    }),
    '',
    'The JLX2-TPML-8YT-SK silent variant is a further research lead: its listing describes compatibility with conventional mounting dimensions but does not independently state numeric dimensions. Do not transfer this table to that variant without further evidence.',
    '',
    ...renderDeckReference(),
    '## Next evidence required',
    '',
    'Record the exact SKU and revision of the physical part, instrument resolution, measured flange/retainer and plate pattern, effective panel thickness, connector and wiring space, and an actual sample fit. Keep independent measurements separate from manufacturer callouts. See [hardware selection](../../build/hardware/) and [mounting clearances](../../build/panel-and-mounting/).',
    '',
    'The public machine-readable catalog version 3 uses millimeters. Existing version 2 records retain their field names and values; version 3 permits a null nominal opening with an optional holeRangeMm interval, and either thickness bound may be null. The interval is independent of any body diameter. Explicit null values mark unavailable dimensions and unpaginated evidence. For threaded buttons, alsoSnapIn indicates that the drawing also shows a clip fitting. Optional alphaSpecification records separate the panel minimum, plate bore and body measurement from installed clearance. Optional Baolian ordering variants associate exact product codes with the document revision, ordering and drawing pages. Ball and plate-underside callouts are independently referenced. Partial named plan spacings and combined plan spans are not complete patterns. This is a separate catalog version; editable design format v1 remains unchanged and uses inches. The catalog is available at [hardware-catalog.json](../../../hardware-catalog.json). No manufacturer drawings or photographs are redistributed here.',
    '',
    'Complete envelopes, current physical revisions, SUZOHAPP and additional manufacturer variants remain research work. See the [source register](../sources/) and [issue #16](https://github.com/zevarix/arcade-builders/issues/16).',
    '',
  ].join('\n');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const rendered = renderHardwareReference();
  if (process.argv.includes('--write')) await writeFile(reference, rendered);
  else if ((await readFile(reference, 'utf8')) !== rendered)
    throw Error('Hardware reference is stale; run node scripts/hardware-reference.mts --write');
}
