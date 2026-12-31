import { cabinetVersion, type Cabinet } from './cabinet-model.mjs';
import { fitMount } from './mount-fit.mjs';
import { passageClearance } from './review-checks.mjs';
import { reviewGeometry } from './review-geometry.mjs';
import { emptyReview, newPassage, validateReview, type Passage } from './review-model.mjs';

export type Doorway = Pick<Passage, 'width' | 'height' | 'allowance'> & {
  orientation: 'upright' | 'rotated';
};

export function validDoorway({ width, height, allowance, orientation }: Doorway) {
  return (
    typeof width === 'number' &&
    width > 0 &&
    width <= 1000 &&
    typeof height === 'number' &&
    height > 0 &&
    height <= 1000 &&
    typeof allowance === 'number' &&
    allowance >= 0 &&
    allowance <= 1000 &&
    (orientation === 'upright' || orientation === 'rotated')
  );
}

export function legendPassage(c: Cabinet, d: Doorway) {
  const fit = c.mount ? fitMount(c.shell, c.mount, c.equipment, c) : null;
  const { assembled } = reviewGeometry(c, fit);
  const dimensions = {
    width: assembled.width,
    depth: assembled.depth,
    height: assembled.height,
    minWidth: assembled.minWidth ?? null,
    minDepth: assembled.minDepth ?? null,
    minHeight: assembled.minHeight ?? null,
  };
  if (!validDoorway(d))
    return { ...dimensions, across: null, above: null, status: 'unknown' as const };
  const { across, above, status } = passageClearance(
    assembled,
    { ...d, stripped: false },
    c.review?.tolerance ?? null,
  );
  return { ...dimensions, across, above, status };
}

export function withDoorway(c: Cabinet, d: Doorway): Cabinet {
  if (!validDoorway(d)) throw Error('Check the opening width, height and handling allowance.');
  const copy = structuredClone(c);
  const review = (copy.review ??= emptyReview());
  const { width, height, allowance, orientation } = d;
  if (
    !review.passages.some(
      (p) =>
        !p.stripped &&
        p.width === width &&
        p.height === height &&
        p.allowance === allowance &&
        p.orientation === orientation,
    )
  ) {
    review.passages.push({
      ...newPassage(),
      label: 'Cabinet Legends doorway',
      width,
      height,
      allowance,
      orientation,
    });
    copy.review = validateReview(review);
  }
  copy.schemaVersion = cabinetVersion(copy);
  return copy;
}
