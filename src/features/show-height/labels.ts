const toCm = (metres: number): number => Math.round(metres * 100) + 0;

/** Whole centimetres without a sign. */
export const centimetres = (metres: number): number => Math.abs(toCm(metres));

/** Whole centimetres with their sign, as `+3` or `−12`. */
export const signedCentimetres = (metres: number): string => {
  const cm = toCm(metres);
  return cm > 0 ? `+${cm}` : cm < 0 ? `−${-cm}` : '0';
};

export const metres = (value: number): string => value.toFixed(2);
