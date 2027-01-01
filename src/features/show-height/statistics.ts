/** The median; `undefined` of nothing. */
export const median = (values: readonly number[]): number | undefined => {
  if (values.length === 0) {
    return undefined;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** How far apart the lowest and the highest value are; 0 of nothing. */
export const spread = (values: readonly number[]): number =>
  values.length === 0 ? 0 : Math.max(...values) - Math.min(...values);

/** To the millimetre, the resolution of what is sent; `+ 0` avoids a -0. */
export const roundMm = (value: number): number =>
  Math.round(value * 1000) / 1000 + 0;
