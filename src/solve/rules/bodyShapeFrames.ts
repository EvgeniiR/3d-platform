/** Pure ordered selected-body face frames, shared by shape checks and formula discovery. */
/** The faces of a prism in the order its surface rule lists them: top, then each lateral face; the base is separate. */
export const prismLateralFace = (base: readonly string[], top: readonly string[], at: number): string[] => {
  const next = (at + 1) % base.length;
  return [base[at], base[next], top[next], top[at]];
};
