/**
 * Shared constants: court geometry, gameplay tuning and colours.
 * Units are metres and seconds. x runs along the court, z across it.
 */
(function (root) {
  'use strict';
  const Hoops = (root.Hoops = root.Hoops || {});

  Hoops.COURT = Object.freeze({
    halfLength: 14,
    halfWidth: 7.5,
    hoopX: 12.425,
    rimHeight: 3.05,
    threePoint: 7.24,
    cornerThree: 6.7,
  });

  Hoops.TUNING = Object.freeze({
    gravity: 9.8,
    gameSeconds: 180,
    shotClock: 24,
    offensiveReboundClock: 14,

    jogSpeed: 4.7,
    sprintSpeed: 6.5,
    defenderSpeed: 5.9,
    bringUpSpeed: 6.2,
    recoverySpeed: 6.3, // a defender chasing the man who just beat him
    acceleration: 19,
    braking: 26,
    bodyRadius: 0.4,

    // Jump shot: gather, leave the floor, release near the top of the jump.
    shotGather: 0.28,
    shotJumpSpeed: 3.15,
    shotIdeal: 0.6,
    shotPerfectWindow: 0.05,
    shotGoodWindow: 0.12,
    shotEarliest: 0.4,
    shotLatest: 0.84,

    finishRange: 3.1,
    drivingFinishRange: 4.4,
    dunkRange: 2.9,

    passSpeed: 13,
    stealRange: 1.55,
    stealChance: 0.13,
    blockRange: 1.45,
  });

  /**
   * How the away team plays against a person. 1 is the ordinary computer player
   * used in the demo game (EVEN); nothing here reacts to the score.
   *   reaction   how late defenders read the ball (higher is slower)
   *   speed      defender foot speed
   *   contest    how often they go up with a shooter, and how much they bother him
   *   steal      steal attempts and their success
   *   care       how easily they lose the ball themselves (lower is safer)
   *   shooting   multiplier on their shot making
   *   decision   time between decisions with the ball
   *   window     width of the user's release window
   *   solo       values that differ one on one, where nobody helps on either side
   */
  Hoops.EVEN = Object.freeze({ reaction: 1, speed: 1, contest: 1, steal: 1, care: 1, shooting: 1, decision: 1, window: 1 });
  Hoops.DIFFICULTY = Object.freeze({
    rookie: Object.freeze({ reaction: 1.6, speed: 0.89, contest: 0.78, steal: 0.5, care: 1.25, shooting: 1.03, decision: 1.5, window: 1.2, solo: { shooting: 1.4, contest: 1 } }),
    pro: Object.freeze({ reaction: 1, speed: 0.99, contest: 0.86, steal: 1, care: 0.7, shooting: 1.1, decision: 1, window: 1, solo: { shooting: 1.55, contest: 1.25 } }),
    allstar: Object.freeze({ reaction: 0.75, speed: 1.03, contest: 0.94, steal: 1.25, care: 0.45, shooting: 1.32, decision: 0.8, window: 0.9, solo: { shooting: 1.8, contest: 1.58, speed: 1.08 } }),
  });
})(typeof window === 'undefined' ? globalThis : window);
