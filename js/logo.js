/**
 * The logo, "The Key": a basketball with a keyhole in it. The painted area of a court is called the key and has
 * the same shape. This draws it on a canvas; css/base.css and assets/logo.svg hold the same drawing for pages.
 */
(function (Hoops) {
  'use strict';
  const HOLE = new Path2D('M14 3.66A31 31 0 1 0 -14 3.66L-32 60H32Z');
  /** Centred on (x, y). A height above the width makes up for a floor seen from the side. */
  Hoops.paintLogo = (g, x, y, width, height, { ball, line, hole }) => {
    g.save(); g.translate(x, y); g.scale(width / 224, height / 224);
    const disc = (r, colour) => { g.fillStyle = colour; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
    disc(112, line); disc(100, ball);
    g.save(); g.clip(); g.strokeStyle = line; g.lineWidth = 12;
    for (const side of [-140, 140]) { g.beginPath(); g.arc(side, 0, 86, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(0, -110); g.lineTo(0, 110); g.stroke(); g.restore();
    g.strokeStyle = line; g.lineWidth = 14; g.lineJoin = 'round'; g.stroke(HOLE); g.fillStyle = hole; g.fill(HOLE);
    g.restore();
  };
})(window.Hoops);
