---
title: "Privacy and site funding"
description: "How Arcade Builders handles local design data, third-party links and project support."
sidebar:
  order: 6
---

Arcade Builders is a free, open-source controller layout editor and arcade-building handbook. No account is required.

## Your designs

The editor saves the active design and appearance preferences in your browser's local storage. The application does not send designs, imported JSON, component coordinates or exported plans to a server. Downloads are generated on your device. Named revisions, recovery snapshots, normalized image assets and saved enclosure drafts use local IndexedDB storage. **File → Save JSON** preserves the controller geometry. **Export → Project archive** also includes its local images. Back up the separate assembly with **File → Plan enclosure → Export enclosure JSON**. Clearing site data can erase all of these local records. See [saving and exporting](../../studio/saving-and-exporting/).

For a combined project, [Project Studio](../../studio/project/#choose-what-to-share) provides separate options for service history and private notes, prices and orders, and review evidence. All three start off. Local project saves retain private fields. Check labels, instructions, drawings and original image metadata before sharing an editable ZIP.

### Quotes, supplier terms and procurement exports

Shopping & Procurement Studio runs strictly offline in your browser with no retailer login, no live price or stock requests, no tracking parameters and no automated checkout or cart creation.

- **Default shared exports stay private-free:** Shared Project JSON, Shareable ZIP archives, default procurement CSV files and default shared print sheets redact private quotes (`private-quote`), supplier names and terms, shipping and tax entries, order records, receipts, personal notes and private URLs. Only design requirements, canonical hardware variants and neutral quantities remain.
- **Explicit private order lists and full backups:** Including supplier quotes, charges, order history and seller links in a **Private order list** CSV, offline printable HTML sheet or **Full backup ZIP** requires explicitly opting in (**Prices, suppliers and orders**). Private CSV files neutralize spreadsheet formula prefixes, and offline HTML sheets escape all text and render only validated `http://` or `https://` links with zero external scripts or assets.
- **Local-only storage and recovery:** Quotes and orders are saved only on your device. Clearing browser storage removes them unless you keep an offline **Full backup ZIP** from [Project Studio → Backup](../../studio/project/#move-a-build-to-another-device).

The handbook stores reading preferences locally. Its search index is served with the site and searches in the browser.

## Share links

A share link contains the design in a URL fragment. It omits local image bytes, the project library and separate enclosure drafts. It is not a cloud save or encrypted storage. The site does not upload the payload, but people and services receiving the link can read it. Open a link only after reviewing the confirmation; invalid links do not replace local saves.

## Hosting and links

The website is hosted on GitHub Pages. Hosting providers may process ordinary request information, such as IP addresses, to serve and secure the website. See [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). External references and sponsor links lead to independent websites with their own privacy practices.

## Funding

We aim to cover the domain renewal through optional project-related support. If we accept a static sponsor, a clearly labeled advertisement may appear after a relevant building guide. There are no advertising scripts, tracking pixels, interstitials or advertisements in the editor or its exports. Sponsor links do not include your design data.

Google AdSense ad serving is not enabled. If we introduce an advertising service in the future, we will update this notice and implement the required privacy and consent controls before activation. An ownership-verification tag or seller declaration alone is not an ad-serving script.

Questions or corrections can be raised through [the project repository](https://github.com/zevarix/arcade-builders/issues). Please do not post private designs or personal information in public issues.
