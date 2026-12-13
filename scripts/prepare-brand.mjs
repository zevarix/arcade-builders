// Reproduce the web-ready brand assets without modifying the approved source kit.
// Run with Node.js and sharp 0.34.5 installed in a temporary tools directory:
// node scripts/prepare-brand.mjs /absolute/path/to/node_modules/sharp
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const sharp = require(process.argv[2] ? resolve(process.argv[2]) : 'sharp');
if (sharp.versions.sharp !== '0.34.5') throw Error('Expected sharp 0.34.5');
await mkdir('brand/web', { recursive: true });
const names = ['logo-full-color', 'logo-black', 'logo-white'];
const originals = [],
  cleaned = [];
for (const name of names) {
  const { data, info } = await sharp('brand/' + name + '.png')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info,
    out = Buffer.from(data);
  let cleared = 0,
    softened = 0;
  // Remove only faint alpha noise; preserve every RGB and alpha value at alpha >=32.
  // Low-alpha pixels next to a meaningful edge keep a smooth transition.
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4,
        a = data[i + 3];
      let next = a;
      if (a < 32) {
        if (a <= 6) next = 0;
        else {
          let near = false;
          for (let yy = Math.max(0, y - 2); yy <= Math.min(height - 1, y + 2) && !near; yy++)
            for (let xx = Math.max(0, x - 2); xx <= Math.min(width - 1, x + 2); xx++)
              if (data[(yy * width + xx) * 4 + 3] >= 32) {
                near = true;
                break;
              }
          const t = (a - 6) / 26;
          next = near ? Math.round(a * t * t * (3 - 2 * t)) : 0;
        }
      }
      if (a && next === 0) cleared++;
      else if (next !== a) softened++;
      out[i + 3] = next;
      if (next === 0) out[i] = out[i + 1] = out[i + 2] = 0;
    }
  const image = sharp(out, { raw: { width, height, channels: 4 } });
  await image
    .clone()
    .png({ compressionLevel: 9 })
    .toFile('brand/web/' + name + '.png');
  await image
    .clone()
    .resize({ width: 640 })
    .webp({ quality: 94, alphaQuality: 100 })
    .toFile('brand/web/' + name + '.webp');
  originals.push('brand/' + name + '.png');
  cleaned.push('brand/web/' + name + '.png');
  console.log(
    JSON.stringify({ name, width, height, cleared, softened, protectedAlphaAtLeast: 32 }),
  );
}
// Comparison sheet is only a repository review artifact, not a production asset.
const thumbs = [];
const sw = 600,
  sh = 240,
  header = 24;
for (let i = 0; i < names.length; i++) {
  const backgrounds =
    i === 2 ? ['#0b1020', '#233146'] : i === 1 ? ['#ffffff', '#ece6da'] : ['#0b1020', '#ffffff'];
  for (let j = 0; j < backgrounds.length; j++) {
    const bg = backgrounds[j];
    for (let k = 0; k < 2; k++) {
      const path = k === 0 ? originals[i] : cleaned[i];
      const buff = await sharp(path)
        .resize(sw, sh, { fit: 'contain', background: bg })
        .flatten({ background: bg })
        .png()
        .toBuffer();
      thumbs.push({ input: buff, top: (i * 2 + j) * (sh + header) + header, left: k * sw });
    }
    const label = Buffer.from(
      '<svg width="1200" height="24" xmlns="http://www.w3.org/2000/svg"><rect width="1200" height="24" fill="#eee"/><g font-family="sans-serif" font-size="14" fill="#111"><text x="12" y="17">Original - ' +
        names[i] +
        ' on ' +
        bg +
        '</text><text x="612" y="17">Cleaned - same artwork, alpha only</text></g></svg>',
    );
    thumbs.push({ input: label, top: (i * 2 + j) * (sh + header), left: 0 });
  }
}
await sharp({
  create: { width: 1200, height: 6 * (sh + header), channels: 3, background: '#eeeeee' },
})
  .composite(thumbs)
  .jpeg({ quality: 85 })
  .toFile('brand/web/edge-review.jpg');
