// Five measured tracks from the supplied Rocket Tech onboarding animation.
// Positions are in the source WebGL mesh's 1600 × 900 coordinate system.
export const guides = [
    [1.0, [-40, 188, 160, 188, 320, 190, 484, 195, 628, 208, 735, 236, 808, 258, 828, 290, 812, 325, 800, 358, 815, 384, 862, 402, 932, 415, 1022, 425, 1122, 431, 1240, 435, 1360, 438, 1480, 441, 1640, 445, 1960, 452]],
    [0.45, [-40, 220, 160, 220, 320, 221, 481, 225, 608, 234, 701, 250, 750, 275, 752, 302, 722, 331, 694, 360, 694, 387, 728, 409, 802, 430, 902, 449, 1030, 466, 1170, 481, 1312, 495, 1456, 508, 1640, 523, 1960, 548]],
    [0.0, [-40, 240, 160, 240, 320, 241, 480, 245, 580, 253, 652, 268, 688, 291, 678, 315, 638, 341, 602, 366, 594, 391, 622, 416, 694, 442, 804, 470, 940, 498, 1100, 520, 1272, 543, 1440, 567, 1640, 597, 1960, 648]],
    [-0.5, [-40, 258, 160, 258, 320, 259, 466, 263, 544, 270, 584, 284, 566, 311, 506, 341, 438, 371, 398, 400, 400, 428, 446, 458, 536, 493, 664, 533, 820, 576, 1000, 621, 1200, 668, 1404, 720, 1640, 788, 1960, 896]],
    [-1.0, [-40, 284, 160, 284, 300, 284, 392, 287, 438, 296, 420, 310, 350, 337, 262, 366, 196, 394, 164, 423, 172, 454, 228, 492, 334, 540, 480, 597, 640, 656, 804, 716, 966, 778, 1130, 848, 1330, 946, 1640, 1120]],
  ];
export const flowView = {width: 1920, height: 1080};
export const flowTransform = {scale: 1.04, x: 0, y: 200};

const guideTracks = guides.map(([track]) => track);

export function sampleAcross(v, values) {
  const x = guideTracks;
  const last = x.length - 1;
  const slope = (a, b) => (values[b] - values[a]) / (x[b] - x[a]);
  if (v >= x[0]) return values[0] + (v - x[0]) * slope(0, 1);
  if (v <= x[last]) return values[last] + (v - x[last]) * slope(last - 1, last);

  const a = x.findIndex((track, i) => track >= v && x[i + 1] <= v);
  const b = a + 1;
  const span = x[b] - x[a];
  const t = (v - x[a]) / span;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * values[a]
    + (t3 - 2 * t2 + t) * span * slope(Math.max(0, a - 1), b)
    + (-2 * t3 + 3 * t2) * values[b]
    + (t3 - t2) * span * slope(a, Math.min(last, b + 1));
}
