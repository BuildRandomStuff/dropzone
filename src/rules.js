/** How hard the war is. The host picks one and everybody in the battle gets it. */
export const DIFF = {
  easy: { name: 'EASY', sub: 'Slow, shaky enemies', aim: 1.75, dmg: 0.55, see: 0.8, head: 30, squad: [16, 12], planes: 3, strafe: 42, miss: 2.6, shells: 0.75 },
  normal: { name: 'MEDIUM', sub: 'A fair fight', aim: 1, dmg: 1, see: 0.45, head: 50, squad: [13, 17], planes: 5, strafe: 24, miss: 1.7, shells: 1 },
  hard: { name: 'HARD', sub: 'They do not miss', aim: 0.66, dmg: 1.35, see: 0.25, head: 100, squad: [12, 22], planes: 7, strafe: 13, miss: 1, shells: 1.35 },
};
export const nextDiff = (d) => ({ easy: 'normal', normal: 'hard', hard: 'easy' }[d] || 'normal');
