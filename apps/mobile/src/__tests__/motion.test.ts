import {appleSpring, motion, springParams, springs} from "../theme/motion";

/**
 * The spring presets are expressed the way a designer reasons about them
 * (response + damping ratio) and converted to the mass/stiffness/damping
 * triplet React Native's Animated.spring wants. These tests pin the
 * conversion, because a wrong constant there is invisible in review and shows
 * up only as motion that feels subtly off.
 */
const criticalDamping = ({
  stiffness,
  mass,
}: {
  stiffness: number;
  mass: number;
}) => 2 * Math.sqrt(stiffness * mass);

const achievedRatio = (config: {
  stiffness: number;
  mass: number;
  damping: number;
}) => config.damping / criticalDamping(config);

describe("appleSpring", () => {
  it("produces exactly critical damping at a ratio of 1", () => {
    const config = appleSpring(0.35, 1);
    expect(achievedRatio(config)).toBeCloseTo(1, 10);
  });

  it("produces the requested under-damped ratio", () => {
    expect(achievedRatio(appleSpring(0.3, 0.8))).toBeCloseTo(0.8, 10);
    expect(achievedRatio(appleSpring(0.5, 0.5))).toBeCloseTo(0.5, 10);
  });

  it("makes a shorter response stiffer", () => {
    expect(appleSpring(0.18, 1).stiffness).toBeGreaterThan(
      appleSpring(0.35, 1).stiffness,
    );
  });

  it("scales stiffness and damping with mass so the ratio is unchanged", () => {
    expect(achievedRatio(appleSpring(0.35, 1, 3))).toBeCloseTo(1, 10);
  });
});

describe("springs presets", () => {
  it("never overshoots on the presets meant for taps", () => {
    for (const name of ["standard", "press", "release", "reposition"] as const) {
      expect(achievedRatio(springs[name])).toBeCloseTo(1, 10);
    }
  });

  it("reserves overshoot for the momentum and sheet presets", () => {
    expect(achievedRatio(springs.sheet)).toBeLessThan(1);
    expect(achievedRatio(springs.momentum)).toBeLessThan(1);
  });

  it("answers a press faster than it settles back", () => {
    expect(springs.press.stiffness).toBeGreaterThan(springs.release.stiffness);
  });
});

describe("springParams", () => {
  it("defaults to the native driver", () => {
    expect(springParams(springs.standard).useNativeDriver).toBe(true);
  });

  it("can opt out for properties the native driver cannot animate", () => {
    expect(springParams(springs.standard, false).useNativeDriver).toBe(false);
  });

  it("carries the spring config through untouched", () => {
    const params = springParams(springs.sheet);
    expect(params.mass).toBe(springs.sheet.mass);
    expect(params.stiffness).toBe(springs.sheet.stiffness);
    expect(params.damping).toBe(springs.sheet.damping);
  });
});

describe("motion tokens", () => {
  it("keeps the press scale subtle enough not to disturb the layout", () => {
    expect(motion.pressScale).toBeGreaterThan(0.9);
    expect(motion.pressScale).toBeLessThan(1);
  });

  it("shrinks a large surface less than a small control", () => {
    expect(motion.pressScaleCard).toBeGreaterThan(motion.pressScale);
  });

  it("keeps the reduced-motion cross-fade short", () => {
    expect(motion.reducedFadeMs).toBeLessThanOrEqual(200);
  });
});
