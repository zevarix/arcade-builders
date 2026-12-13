# Unobtrusive funding and discovery

The owner's goal is to recover the approximately $40 annual domain cost, not turn Arcade Builders into an advertising site.

## Placement contract

A single clearly labeled, ordinary text sponsorship is supported after substantive controller and cabinet building guides only. The component emits nothing when no sponsor is configured. No paid placement in the editor, toolbar, dialogs, inspector, reference tables, search results, downloads or print output. No sticky banners, overlays, forced waits, auto-refresh or deceptive click targets.

Set an actual, owner-approved sponsor's name, brief relevant description and HTTPS destination in config/monetization.json; otherwise keep sponsor null. The markup is first-party and static; an external request occurs only when a visitor chooses the link. The link carries rel=sponsored and no design data.

## AdSense readiness, not live ad serving

Google permits site ownership verification through a publisher meta tag, ads.txt or the ad code. Use verification without third-party JavaScript. Set adsensePublisherId to the real ca-pub- plus 16-digit ID supplied by the owner's account; never invent one. The build emits google-adsense-account metadata on the root editor and a root ads.txt with the corresponding pub-ID. The template public/ads.txt.example is not deployed. A declaration verifies a real seller; it does not enable ad serving. Leave both settings null until supplied and approved.

The handbook and editor currently share the same origin. A script loaded into /docs/ has access to origin-wide localStorage, including the editor's saved JSON. Merely excluding scripts from the editor HTML does not create a privacy boundary. Before loading Google advertising scripts, design and verify a separate handbook/ad-serving origin (e.g. a dedicated docs host), or an alternative architecture explicitly supported by Google's policies. Keep the editor's origin and saved designs isolated. This is a separate owner-reviewed deployment; do not create another domain or hosting service silently.

Before enabling AdSense: confirm hosting permission and site Ready status, actual publisher and ad-unit IDs, disabling Auto ads, applicable privacy disclosures and consent requirements (including Google's certified CMP requirements), and layout/blocked-script/consent tests. Start with one manual unit after an article. Do not inject ads into every page, refresh impressions, or use a simulated click. Use Google's generated unit markup and approved initialization method once the isolated serving and consent design is ready. The current editor has no client-side router; handbook links navigate to distinct documents. There is no reason to add a router hook or ad refresh loop.

The current Astro integration is deliberately verification-only. AdSlot.astro implements the approved static sponsor placement. No third-party ad-serving code is in the build.

## Hosting and policy references

- [GitHub advertising policy](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies#10-advertising-on-github)
- [GitHub Pages product terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features)
- [Google site verification and approval](https://support.google.com/adsense/answer/12131223)
- [Google placement policies](https://support.google.com/adsense/answer/1346295)
- [Google consent requirements](https://support.google.com/adsense/answer/13554116)
- [Google ads.txt guide](https://support.google.com/adsense/answer/7532444)

GitHub Pages already uses a repository-level custom domain and workflow publishing. A CNAME artifact is ignored in this workflow and unnecessary; keep the existing four A and four AAAA records and www CNAME. Do not change DNS for ad setup.

## Search and agent discovery

The assembler publishes a combined sitemap.xml, robots.txt, llms.txt, design.schema.json and an editable fight-stick example. Canonical URLs and social images follow the actual deployment's base with HTTPS as the intended public scheme. Starlight supplies article metadata and internal links. No ratings, testimonials, or guarantees of rich results are fabricated. Google Search does not use llms.txt as a ranking signal; it is a convenience for agents.

After valid HTTPS is available, verify the domain in Google Search Console using its supplied ownership challenge, submit the root sitemap and inspect the main editor and representative guide URLs. Search Console and AdSense account actions need their own confirmed access. Monitor search impressions, clicks, indexing and useful queries; do not install visitor tracking merely to measure rankings. Read [Google's sitemap guide](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) and [AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide).

Track implementation and subsequent activation in issue #4. Keep third-party code, origin changes, provider account setup and costs explicitly reviewed.
