/**
 * Motion tokens.
 *
 * Apple deliberately replaced the physics triplet (mass/stiffness/damping)
 * with two parameters a designer can reason about:
 *
 *   dampingRatio - controls overshoot. 1.0 settles with no bounce.
 *                  Below 1.0 overshoots. Lower is bouncier.
 *   response     - how quickly the value reaches its target, in seconds.
 *                  This is NOT a duration: a spring has no fixed duration,
 *                  its settle time emerges from the parameters.
 *
 * React Native's Animated.spring wants mass/stiffness/damping, so we convert.
 * These are the same formulas SwiftUI uses for spring(response:dampingFraction:):
 *
 *   stiffness = mass * (2*pi / response)^2
 *   damping   = 4*pi * dampingRatio * mass / response
 *
 * At dampingRatio 1.0 this lands exactly on critical damping
 * (damping == 2*sqrt(stiffness*mass)), so the value settles without ever
 * crossing its target.
 *
 * House rule: default to dampingRatio 1.0. Bounce is earned, not decorative -
 * spend it only where the gesture itself carried momentum (a flick, a throw,
 * a drag release). Overshoot on a menu that merely faded in feels wrong;
 * overshoot on a card you flicked feels right.
 */
const TWO_PI = Math.PI * 2;

export interface SpringConfig {
  mass: number;
  stiffness: number;
  damping: number;
}

export const appleSpring = (
  response: number,
  dampingRatio: number,
  mass = 1,
): SpringConfig => ({
  mass,
  stiffness: mass * (TWO_PI / response) ** 2,
  damping: (2 * TWO_PI * dampingRatio * mass) / response,
});

export const springs = {
  /** Default for anything a tap triggers. Critically damped, no overshoot. */
  standard: appleSpring(0.35, 1),
  /** Press-down feedback. Must feel instant, so a very short response. */
  press: appleSpring(0.18, 1),
  /** Releasing a press: slightly slower than the press so it reads as a settle. */
  release: appleSpring(0.3, 1),
  /** Sheets and drawers. Apple ships damping 0.8 / response 0.3 here. */
  sheet: appleSpring(0.3, 0.8),
  /** Repositioning something on screen. Apple's PiP values. */
  reposition: appleSpring(0.4, 1),
  /** Only for motion a gesture threw. Carries a little overshoot. */
  momentum: appleSpring(0.35, 0.8),
} as const;

export const motion = {
  springs,

  /**
   * How far a control shrinks under a finger. Enough to read as physical,
   * small enough not to disturb the layout around it.
   */
  pressScale: 0.97,
  /** Deeper shrink for large tap targets - a card needs more than a chip. */
  pressScaleCard: 0.985,
  /** Opacity under a press, for reduced-motion mode and as a subtle addition. */
  pressOpacity: 0.88,

  /**
   * Reduced motion does not mean no feedback. It means a gentler,
   * non-vestibular equivalent: a short cross-fade in place of travel.
   */
  reducedFadeMs: 160,

  /**
   * A tap target wants a little slop around it. Fingers are imprecise and
   * the user should be able to drag off a control and back without losing it.
   */
  hitSlop: 10,
} as const;

/**
 * Animated.spring already starts from the value's current position, which is
 * what interruption needs: grab something mid-flight and it continues from
 * where it visibly is rather than jumping to a logical start.
 */
export const springParams = (config: SpringConfig, useNativeDriver = true) => ({
  ...config,
  useNativeDriver,
  // Stop a touch earlier than the default so a press does not sit there
  // settling imperceptibly and holding the animation open.
  restDisplacementThreshold: 0.001,
  restSpeedThreshold: 0.001,
});
