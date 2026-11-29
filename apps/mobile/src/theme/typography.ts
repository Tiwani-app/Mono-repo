export const typography = {
  size: {
    xs: 10,
    sm: 11,
    base: 13,
    md: 15,
    lg: 17,
    xl: 20,
    xxl: 24,
    xxxl: 32,
  },
  weight: {
    regular: '400' as const,
    medium: '500' as const,
    semibold: '600' as const,
    bold: '700' as const,
    black: '800' as const,
  },
  lineHeight: {
    tight: 1.2,
    normal: 1.5,
    loose: 1.7,
  },

  /**
   * Tracking is size-specific. One letter-spacing value across a whole scale
   * is wrong somewhere: as type grows the letters read too far apart and want
   * pulling in, while small text needs a little air to stay legible.
   *
   * Points, keyed to `size`, at roughly -0.025em for display sizes down to
   * neutral at body and slightly open below it.
   */
  tracking: {
    xs: 0.3,
    sm: 0.2,
    base: 0.1,
    md: 0,
    lg: -0.2,
    xl: -0.4,
    xxl: -0.5,
    xxxl: -0.8,
  },

  /**
   * Uppercase micro-labels are the exception and want the opposite treatment:
   * caps have no ascenders or descenders to separate them, so they read
   * cramped without extra space. This matches the 0.8 already used on the
   * app's section labels.
   */
  trackingCaps: 0.8,
};
