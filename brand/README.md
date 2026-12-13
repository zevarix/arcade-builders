# Arcade Builders — Brand kit

Approved artwork for https://arcade.builders.

## Assets

- `logo-full-color.png`: approved full-color transparent PNG; preferred on dark surfaces.
- `logo-white.png`: single-color white transparent PNG, for dark surfaces or monochrome printing.
- `logo-black.png`: single-color black transparent PNG, for light surfaces or monochrome printing.
- `logo-on-dark.png` and `logo-on-light.png`: opaque reference treatments.
- `banner-original.png`: selected original banner, for README and marketing.
- `social-preview.jpg`: 1280 × 640 social sharing image, below 1 MB.

The monochrome versions are derived from the approved raster artwork using a brightness mask, not redrawn. All logo variants are raster PNG, not editable vector art.

## Suggested palette

- Midnight: `#0B1020`
- Neon cyan: `#00E5FF`
- Electric blue: `#246BFF`
- Magenta: `#E900FF`
- Hot pink: `#FF197D`
- White: `#FFFFFF`

Preserve the proportions, use the original full-color mark on dark backgrounds, and keep clear space around the logo. Use the black variant on light backgrounds. These palette values are suggested brand tokens, not a measured color specification.

## Web-ready derivatives

The original files above are retained unchanged. In [web/](web/), cleaned
transparent PNGs preserve the original dimensions and all pixels with alpha
at least 32/255. The cleanup removes scattered very faint pixels, softens
near-edge low-alpha transitions, and zeros invisible RGB values. It does
not redraw or recolor the mark.

The 640-pixel WebP variants are intended for small website placements.
The controller studio uses the full-color WebP on the approved midnight
brand surface, independently of the selected Zevarix Themes palette.
See [the comparison sheet](web/edge-review.jpg) for original and cleaned
composites against light and dark backgrounds.

To regenerate the derivatives, run npm ci to install the pinned sharp 0.35.5 development dependency, then run:

    node scripts/prepare-brand.mts

The supplied social-preview.jpg is served as social-card metadata. The
original banner is used in the repository README.

The generated 64×64 PNG favicon contains the existing full-color mark on its midnight surface, without cropping. The generator copies it into the handbook public assets so standalone development and the combined site use the same icon.

The studio uses a dedicated 540-pixel WebP derived from the cleaned full-color artwork, preserving the original 640-pixel WebP and the source kit. The studio image supports at least three times its maximum displayed width.
