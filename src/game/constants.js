// Tunable physics and gameplay constants.
export const WALK_SPEED = 7.0;
export const RUN_SPEED = 12.2;
export const GRAVITY = -32.0;
export const JUMP_VEL = 14.5;
export const BOUNCE_VEL = 21.5;
export const WALL_SLIDE_MAX_FALL = -3.4;
export const WALL_JUMP_VX = 10.5;
export const WALL_JUMP_VY = 14.2;
export const CLIMB_SPEED = 6.2;
export const DOUBLE_TAP_MS = 280;
export const PHYSICS_STEP = 1 / 120; // fixed physics timestep (frame-rate independent)
export const MAX_STEPS_PER_FRAME = 12;
export const PLAYER_HALF_W = 0.36;
export const PLAYER_HEIGHT = 1.85;

// Parkour movement & speedrun constants
export const SLIDE_HEIGHT = 0.92;
export const SLIDE_DURATION = 0.55;
export const SLIDE_BURST_SPEED = 16.0;
export const VAULT_MIN_H = 0.56;
export const VAULT_MAX_H = 1.6;
export const VAULT_BOOST_SPEED = 15.2;
export const AIR_DASH_SPEED = 17.5;
export const AIR_DASH_DURATION = 0.16;
export const ROLL_FALL_THRESHOLD = -14.0;
export const HEAVY_FALL_THRESHOLD = -18.5;
export const STD_WALL_SLIDE_MAX_FALL = -6.8;
export const WALL_COYOTE_TIME = 0.15;
export const WALL_RUN_MAX_TIME = 1.35;
export const WALL_RUN_SPEED = 13.5;
export const FLOW_DECAY_TIME = 2.8;
export const GHOST_SAMPLE_HZ = 20;
