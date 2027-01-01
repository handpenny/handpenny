// Draws the indigo cloth behind the table, after Yoruba adire eleko: squares of
// motifs painted by hand in starch, which stay pale when the cloth is dyed.
// Every line wobbles a little, because a hand drew the real thing.
//
//   node brand/cloth.mjs > public/cloth.svg
const SQUARE = 96;
const COLUMNS = 4;
const ROWS = 3;

let state = 20_270_101;
/** The same wobble every time, so that the file only changes when the code does. */
function random() {
  state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
  return state / 4_294_967_296;
}
const wobble = (size = 1.1) => (random() - 0.5) * 2 * size;
const n = (value) => Number(value.toFixed(1));

const lines = [];
const dots = [];
const dot = (x, y, r = 1.5) =>
  dots.push([n(x + wobble(0.7)), n(y + wobble(0.7)), n(r + wobble(0.3))]);

/** A line through points, nudged and smoothed. */
function line(points, closed = false) {
  const p = points.map(([x, y]) => [x + wobble(), y + wobble()]);
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = closed ? middle(p.at(-1), p[0]) : p[0];
  let d = `M${n(start[0])} ${n(start[1])}`;
  p.forEach((point, i) => {
    const next = p[i + 1] ?? (closed ? p[0] : undefined);
    const to = next ? middle(point, next) : point;
    d += `Q${n(point[0])} ${n(point[1])} ${n(to[0])} ${n(to[1])}`;
  });
  lines.push(d + (closed ? "Z" : ""));
}
const ring = (x, y, r, parts = 14) =>
  line(
    Array.from({ length: parts }, (_, i) => {
      const turn = (i / parts) * 2 * Math.PI;
      return [x + r * Math.cos(turn), y + r * Math.sin(turn)];
    }),
    true,
  );
const ringOfDots = (x, y, r, count) => {
  for (let i = 0; i < count; i++) {
    const turn = (i / count) * 2 * Math.PI;
    dot(x + r * Math.cos(turn), y + r * Math.sin(turn));
  }
};

const motifs = {
  /** Ripples, for the drum. */
  drum(x, y) {
    for (const r of [8, 17, 26, 36]) ring(x, y, r);
    ringOfDots(x, y, 31, 22);
    dot(x, y, 2.5);
  },
  /** Four leaves around a seed. */
  leaves(x, y) {
    for (let i = 0; i < 4; i++) {
      const turn = (i / 4) * 2 * Math.PI + Math.PI / 4;
      const at = (along, across) => [
        x + along * Math.cos(turn) - across * Math.sin(turn),
        y + along * Math.sin(turn) + across * Math.cos(turn),
      ];
      line([at(7, 0), at(18, 9), at(32, 9), at(47, 0), at(32, -9), at(18, -9)], true);
      line([at(10, 0), at(42, 0)]);
      for (const along of [18, 25, 32]) {
        line([at(along, 0), at(along + 5, 6)]);
        line([at(along, 0), at(along + 5, -6)]);
      }
    }
    ring(x, y, 5, 8);
  },
  /** Tally marks, which is what this project is named around. */
  tally(x, y) {
    for (const side of [-1, 1]) {
      line([
        [x + side * 24, y - 38],
        [x + side * 24, y],
        [x + side * 24, y + 38],
      ]);
      line([
        [x + side * 9, y - 38],
        [x + side * 9, y],
        [x + side * 9, y + 38],
      ]);
      for (let i = -3; i <= 3; i++)
        line([
          [x + side * 9, y + i * 11],
          [x + side * 24, y + i * 11],
        ]);
    }
    for (let i = -3; i <= 3; i++) dot(x, y + i * 11);
    for (const side of [-1, 1]) for (let i = -3; i <= 3; i++) dot(x + side * 35, y + i * 11);
  },
  /** A basket weave. */
  mat(x, y) {
    for (let i = -3; i <= 3; i++) {
      const reach = 40 - Math.abs(i) * 0.5;
      line([
        [x - reach, y + i * 12],
        [x, y + i * 12 + 2],
        [x + reach, y + i * 12],
      ]);
      for (let j = -3; j < 3; j++) dot(x + j * 12 + 6, y + i * 12 + 6 - (i === 3 ? 12 : 0), 1.3);
    }
  },
};

const order = [
  "drum",
  "tally",
  "leaves",
  "mat",
  "leaves",
  "mat",
  "drum",
  "tally",
  "tally",
  "drum",
  "mat",
  "leaves",
];
for (let row = 0; row < ROWS; row++) {
  for (let column = 0; column < COLUMNS; column++) {
    const [left, top] = [column * SQUARE, row * SQUARE];
    motifs[order[row * COLUMNS + column]](left + SQUARE / 2, top + SQUARE / 2);
    // The borders repeat across tiles, so they must not wobble at the edge.
    for (let i = 0; i < 8; i++) {
      dot(left, top + (i + 0.5) * (SQUARE / 8), 1.2);
      dot(left + (i + 0.5) * (SQUARE / 8), top, 1.2);
    }
  }
}

const [width, height] = [COLUMNS * SQUARE, ROWS * SQUARE];
// Dots on the left and top edges are drawn again on the far side of the tile.
const all = dots.flatMap(([x, y, r]) => {
  const xs = x < 3 ? [x, x + width] : [x];
  const ys = y < 3 ? [y, y + height] : [y];
  return xs.flatMap((cx) => ys.map((cy) => [n(cx), n(cy), r]));
});
const circle = ([x, y, r]) =>
  `M${n(x - r)} ${y}a${r} ${r} 0 1 0 ${n(2 * r)} 0a${r} ${r} 0 1 0 ${n(-2 * r)} 0`;
process.stdout.write(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<path fill="none" stroke="#5b72c9" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="${lines.join("")}"/>` +
    `<path fill="#5b72c9" d="${all.map(circle).join("")}"/></svg>\n`,
);
