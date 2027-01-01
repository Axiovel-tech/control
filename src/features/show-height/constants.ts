/**
 * @file The measures of the show height step, in metres unless named
 * otherwise. The pad margins are the ones the drones' firmware applies.
 */

/** Height of the tag antenna, which is what is measured, above the feet. */
export const TAG_HEIGHT_M = 0.04;

/** A drone farther than this from its pad height refuses to take off. */
export const PAD_MARGIN_M = 0.35;

/**
 * A drone farther than this from its pad height takes off, but may stand on a
 * wrong box. At rest on one floor, 3 of 113 drones were this far or farther from
 * the middle of their fleet (take-offs of December 2026, at most 0.24 m).
 */
export const PAD_CHECK_M = 0.15;

/** The same, common offset included; the server takes no larger one. */
export const MAX_PAD_OFFSET_M = 0.5;

/**
 * Past its margin by no more than this, a drone may still take off: it goes by
 * its own reading at the start, which differs a little from Control's.
 */
export const UNCERTAIN_MARGIN_M = 0.03;

/** The highest stage above the hall floor. */
export const MAX_STAGE_HEIGHT_M = 20;

/** Past this common offset or measured stage the operator gets a notice. */
export const FLEET_NOTICE_M = 0.1;

/** Past this one the operator must confirm. */
export const FLEET_STRONG_M = 0.3;

/** Two height groups that differ by more than this get a warning. */
export const GROUP_SPREAD_M = 0.1;

/** Two anchor tiers that disagree on the floor by more than this, too. */
export const TIER_SPREAD_M = 0.1;

/** A floor or an origin that moved by more than this voids what was set. */
export const FLOOR_TOLERANCE_M = 0.02;

/** The show must stay this high above the stage once it has climbed. */
export const MIN_CLEARANCE_M = 0.3;

/** Planned pads closer than this in height are one height group. */
export const GROUP_GAP_M = 0.05;

/** A planned height that falls by no more than this still climbs. */
export const CLIMB_TOLERANCE_M = 0.02;

/** How long a drone must stand calm: its height is averaged over that time. */
export const AVERAGING_MS = 3000;

/** A reading ends by then, whether every drone was calm or not. */
export const MAX_READING_MS = 10_000;

/** Fewer reports than this in the calm time are no reading. */
export const MIN_SAMPLES = 3;

/** Reports of a calm drone lie no farther apart than this. */
export const MAX_SPREAD_M = 0.05;

/** A position that was this old when the drone was last heard is no report. */
export const MAX_POSITION_AGE_MS = 2000;
