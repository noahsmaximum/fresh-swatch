// Each band multiplies the palette's shared chroma, so the colors match in strength
// and only the last one, the accent, stands out.
const BANDS = [0.7, 0.9, 1, 0.9, 1.5];

// Range of the chroma shared by a whole palette.
const STRENGTHS = {
  calm: [0.025, 0.06],
  balanced: [0.05, 0.095],
  vivid: [0.1, 0.16],
};

// Hue offsets, in degrees, from the base hue. Most bands stay near the base, and only
// one or two take a contrasting hue. Weight is how often Auto picks the harmony.
const HARMONIES = {
  monochrome: { label: 'One hue', offsets: [0, 0, 0, 0, 0], weight: 20 },
  analogous: { label: 'Neighbors', offsets: [0, 20, -20, 35, -35], weight: 40 },
  accented: { label: 'Neighbors + accent', offsets: [0, 15, -15, 25, 180], weight: 20 },
  complementary: { label: 'Opposites', offsets: [0, 8, 0, 180, 180], weight: 8 },
  split: { label: 'Split opposites', offsets: [0, 8, 150, 0, 210], weight: 7 },
  triadic: { label: 'Triad', offsets: [0, 8, 120, 0, 240], weight: 5 },
};

// Lightness steps: full range, mostly light, mostly dark.
const LIGHTNESS_KEYS = [
  [0.36, 0.54, 0.69, 0.82, 0.94],
  [0.5, 0.66, 0.77, 0.87, 0.95],
  [0.27, 0.39, 0.52, 0.66, 0.84],
];

// Smallest OKLab distance allowed between two colors, in normal vision and in
// simulated red-green color blindness.
const MIN_DISTANCE = 0.08;
const MIN_DISTANCE_CVD = 0.065;
const MAX_TRIES = 40;

// Machado, Oliveira and Fernandes (2009), full severity, for linear RGB.
const PROTANOPIA = [
  [0.152286, 1.052583, -0.204868],
  [0.114503, 0.786281, 0.099216],
  [-0.003882, -0.048116, 1.051998],
];
const DEUTERANOPIA = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.011820, 0.042940, 0.968881],
];

const random = (min, max) => min + Math.random() * (max - min);
const pick = (items) => items[Math.floor(Math.random() * items.length)];
const radians = (degrees) => degrees * Math.PI / 180;

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

// OKLCH keeps perceived lightness even across hues, unlike HSL.
function oklchToLinearRgb(L, C, hue) {
  const a = C * Math.cos(radians(hue));
  const b = C * Math.sin(radians(hue));
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

function linearRgbToOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

const hexToLinearRgb = (hex) => hex.match(/../g).map((pair) => {
  const v = parseInt(pair, 16) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

const linearRgbToHex = (rgb) => rgb.map((v) => {
  const x = Math.min(1, Math.max(0, v));
  const encoded = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  return Math.round(encoded * 255).toString(16).padStart(2, '0');
}).join('').toUpperCase();

function hexToOklch(hex) {
  const [L, a, b] = linearRgbToOklab(hexToLinearRgb(hex));
  return { L, C: Math.hypot(a, b), hue: Math.atan2(b, a) * 180 / Math.PI };
}

// The most chroma sRGB can show at this lightness and hue.
function maxChroma(L, hue) {
  let low = 0;
  let high = 0.4;
  for (let i = 0; i < 12; i++) {
    const mid = (low + high) / 2;
    if (oklchToLinearRgb(L, mid, hue).every((v) => v >= 0 && v <= 1)) low = mid;
    else high = mid;
  }
  return low;
}

// Light colors lean toward yellow and dark ones toward blue, as in daylight and shade.
const shiftHue = (hue, L) => hue + 20 * (L - 0.62) * Math.sin(radians(100 - hue));

function simulate(rgb, matrix) {
  return matrix.map((row) => {
    const v = row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2];
    return Math.min(1, Math.max(0, v));
  });
}

// How well the closest pair is told apart. 1 or more meets every minimum distance.
// Pairs where both colors are kept are skipped, since they cannot change.
function separation(palette, kept) {
  const rgb = palette.map(hexToLinearRgb);
  const views = [
    [rgb, MIN_DISTANCE],
    [rgb.map((c) => simulate(c, PROTANOPIA)), MIN_DISTANCE_CVD],
    [rgb.map((c) => simulate(c, DEUTERANOPIA)), MIN_DISTANCE_CVD],
  ];
  let worst = Infinity;
  for (const [view, minimum] of views) {
    const labs = view.map(linearRgbToOklab);
    for (let i = 0; i < labs.length; i++) {
      for (let j = i + 1; j < labs.length; j++) {
        if (kept[i] && kept[j]) continue;
        const distance = Math.hypot(...labs[i].map((v, k) => v - labs[j][k]));
        worst = Math.min(worst, distance / minimum);
      }
    }
  }
  return worst;
}

function oklchToHex(L, C, hue) {
  return linearRgbToHex(oklchToLinearRgb(L, Math.min(C, maxChroma(L, hue)), hue));
}

function pickHarmony() {
  const names = Object.keys(HARMONIES);
  return pick(names.flatMap((name) => Array(HARMONIES[name].weight).fill(name)));
}

function candidate(kept, settings) {
  const harmony = settings.harmony === 'auto' ? pickHarmony() : settings.harmony;
  const { offsets } = HARMONIES[harmony];
  const lights = [...pick(LIGHTNESS_KEYS)];
  const anchors = [];
  kept.forEach((hex, i) => {
    if (!hex) return;
    const color = hexToOklch(hex);
    // Each kept color uses up the nearest lightness step.
    const gaps = lights.map((L) => Math.abs(L - color.L));
    lights.splice(gaps.indexOf(Math.min(...gaps)), 1);
    // Near-grays have no meaningful hue to build on.
    if (color.C > 0.02) anchors.push(color.hue - offsets[i]);
  });
  const base = anchors.length ? pick(anchors) : random(0, 360);
  const chroma = random(...STRENGTHS[settings.strength]);
  shuffle(lights);
  // Very light and very dark colors show little chroma, so the accent, which takes
  // the first step popped, gets a middle one if any is left.
  const middle = lights.findIndex((L) => L > 0.45 && L < 0.8);
  if (middle >= 0) lights.push(...lights.splice(middle, 1));

  // Runs from the accent back to the main color.
  const colors = BANDS.reduceRight((palette, multiplier, i) => {
    if (kept[i]) return [kept[i], ...palette];
    const L = lights.pop() + random(-0.02, 0.02);
    const hue = shiftHue(base + offsets[i] + random(-4, 4), L);
    return [oklchToHex(L, chroma * multiplier, hue), ...palette];
  }, []);
  return { colors, harmony };
}

// kept holds a hex color for each band to keep, and null for the rest.
function generate(kept = BANDS.map(() => null), settings) {
  let best;
  let bestScore = -1;
  for (let i = 0; i < MAX_TRIES && bestScore < 1; i++) {
    const result = candidate(kept, settings);
    const score = separation(result.colors, kept);
    if (score > bestScore) {
      best = result;
      bestScore = score;
    }
  }
  return best;
}

function textColor(hex) {
  const [r, g, b] = hexToLinearRgb(hex);
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.179 ? '#000' : '#fff';
}

// Hue and strength count double, since a wrong hue is more jarring in a name than a
// wrong lightness.
const nameSpace = (hex) => {
  const [L, a, b] = linearRgbToOklab(hexToLinearRgb(hex));
  return [L, 2 * a, 2 * b];
};
const NAMED_COLORS = COLOR_NAMES.map(([name, hex]) => ({ name, point: nameSpace(hex) }));
const NAME_SLACK = 0.04;

// The closest everyday name for each color. A name already used in the palette gives
// way to the next one, as long as that fits almost as well.
function namePalette(palette) {
  const used = new Set();
  return palette.map((hex) => {
    const point = nameSpace(hex);
    const ranked = NAMED_COLORS
      .map(({ name, point: other }) => ({
        name,
        distance: Math.hypot(...point.map((v, k) => v - other[k])),
      }))
      .sort((x, y) => x.distance - y.distance);
    const limit = ranked[0].distance + NAME_SLACK;
    const { name } = ranked.find((c) => !used.has(c.name) && c.distance <= limit) ?? ranked[0];
    used.add(name);
    return name;
  });
}

const $ = (id) => document.getElementById(id);
const locked = BANDS.map(() => false);
const history = [];
const settings = load('settings', {});
if (!HARMONIES[settings.harmony]) settings.harmony = 'auto';
if (!STRENGTHS[settings.strength]) settings.strength = 'calm';
let { colors, harmony } = generate(undefined, settings);
let shadesFor = null; // Index of the band showing its shades.
let adjustFrom = null; // Colors before the sliders moved.
let statusTimer;

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
const store = (key, value) => localStorage.setItem(key, JSON.stringify(value));

function element(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function announce(message) {
  $('status').textContent = message;
  $('status').classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => $('status').classList.remove('show'), 1400);
}

async function copy(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    announce(message);
  } catch {
    announce('Could not copy');
  }
}

const bands = BANDS.map((_, i) => {
  const hex = element('button', {
    className: 'hex',
    onclick: () => copy(`#${colors[i]}`, `Copied #${colors[i]}`),
  });
  const name = element('span', { className: 'name' });
  const code = element('span', { className: 'code' });
  hex.append(name, code);
  const lock = element('button', {
    className: 'lock',
    onclick: () => {
      locked[i] = !locked[i];
      render();
    },
  });
  const shades = element('button', {
    textContent: 'Shades',
    onclick: () => {
      shadesFor = i;
      render();
    },
  });
  const left = element('button', { textContent: '←', title: 'Move left', onclick: () => move(i, i - 1) });
  const right = element('button', { textContent: '→', title: 'Move right', onclick: () => move(i, i + 1) });
  left.disabled = i === 0;
  right.disabled = i === BANDS.length - 1;

  const tools = element('div', { className: 'tools' }, lock, shades, element('div', {}, left, right));
  const ramp = element('div', { className: 'ramp' });
  const band = element('section', { className: 'band' }, hex, tools, ramp);
  $('palette').append(band);
  return { band, hex, name, code, lock, shades, ramp };
});

// The same hue from light to dark, fading toward both ends.
function shadesOf(hex) {
  const { C, hue } = hexToOklch(hex);
  return [0.96, 0.9, 0.82, 0.74, 0.65, 0.56, 0.47, 0.38, 0.29, 0.2].map((L) => {
    const fade = 1 - (Math.abs(L - 0.6) / 0.6) ** 2;
    return oklchToHex(L, C * fade, hue);
  });
}

function render() {
  const names = namePalette(colors);
  bands.forEach(({ band, hex, name, code, lock, shades, ramp }, i) => {
    band.style.backgroundColor = `#${colors[i]}`;
    band.style.color = textColor(colors[i]);
    name.textContent = names[i];
    code.textContent = colors[i];
    hex.setAttribute('aria-label', `Copy ${names[i]}, #${colors[i]}`);
    lock.textContent = locked[i] ? 'Kept' : 'Keep';
    lock.setAttribute('aria-label', `Keep #${colors[i]}`);
    lock.setAttribute('aria-pressed', locked[i]);
    shades.setAttribute('aria-label', `Shades of #${colors[i]}`);
    band.classList.toggle('open', shadesFor === i);
    ramp.replaceChildren(...(shadesFor === i ? shadesOf(colors[i]) : []).map((shade) => {
      const option = element('button', {
        textContent: shade,
        onclick: () => change(colors.map((color, j) => (j === i ? shade : color))),
      });
      option.style.backgroundColor = `#${shade}`;
      option.style.color = textColor(shade);
      return option;
    }));
  });
  $('back').disabled = history.length === 0;
  $('open').href = `https://coolors.co/${colors.join('-').toLowerCase()}`;
  $('harmony').options[0].textContent = settings.harmony === 'auto' && harmony
    ? `Auto: ${HARMONIES[harmony].label}` : 'Auto';
}

function remember() {
  history.push({ colors, harmony, locked: [...locked] });
}

function resetSliders() {
  adjustFrom = null;
  for (const id of ['hue', 'chroma', 'lightness']) $(id).value = 0;
}

const SPREAD_MS = 900;
const SPREAD_FRAMES = 24;
const BLOB_POINTS = 14;
const RIM_WIDTH = 28;
let origin = null; // Where the last click was, or null after a key press.

// A closed curve through points around (x, y). Slow sine waves push the radius in and
// out by up to 17%, and turning them over time makes the shape shift as it grows.
function blobPath(x, y, radius, waves, time) {
  const points = Array.from({ length: BLOB_POINTS }, (_, i) => {
    const angle = 2 * Math.PI * i / BLOB_POINTS;
    const wobble = waves.reduce(
      (sum, { lobes, size, phase, speed }) => sum + size * Math.sin(lobes * angle + phase + speed * time),
      1,
    );
    return [x + radius * wobble * Math.cos(angle), y + radius * wobble * Math.sin(angle)];
  });
  const at = (i) => points[(i + BLOB_POINTS) % BLOB_POINTS];
  const pair = ([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`;
  // Catmull-Rom spline, written as cubic curves.
  const curves = points.map((start, i) => {
    const [before, end, after] = [at(i - 1), at(i + 1), at(i + 2)];
    const first = start.map((v, k) => v + (end[k] - before[k]) / 6);
    const second = end.map((v, k) => v - (after[k] - start[k]) / 6);
    return `C${pair(first)} ${pair(second)} ${pair(end)}`;
  });
  return `M${pair(points[0])}${curves.join('')}Z`;
}

// Keeps the old palette on top and opens a growing hole in it, from the click point.
function spread() {
  document.querySelector('.spread')?.remove();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const { innerWidth: width, innerHeight: height } = window;
  const { x, y } = origin ?? { x: width / 2, y: height / 2 };
  // Far enough for even the most dented side to pass the farthest corner.
  const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) / 0.8;
  const waves = [[2, 0.08], [3, 0.06], [5, 0.03]].map(([lobes, size]) => ({
    lobes, size, phase: random(0, 2 * Math.PI), speed: random(-2.5, 2.5),
  }));

  const holes = [];
  const rims = [];
  for (let i = 0; i <= SPREAD_FRAMES; i++) {
    const time = i / SPREAD_FRAMES;
    const radius = reach * (time + time * time * (3 - 2 * time)) / 2;
    const inner = blobPath(x, y, radius, waves, time);
    const outer = blobPath(x, y, radius + RIM_WIDTH * Math.min(1, 4 * time), waves, time);
    holes.push({ clipPath: `path(evenodd, "M0 0H${width}V${height}H0Z${inner}")` });
    rims.push({ clipPath: `path(evenodd, "${outer}${inner}")` });
  }

  const old = $('palette').cloneNode(true);
  old.removeAttribute('id');
  const rim = element('div', { className: 'rim' });
  const layer = element('div', { className: 'spread', inert: true }, old, rim);
  $('palette').after(layer);
  rim.animate(rims, { duration: SPREAD_MS, fill: 'forwards' });
  old.animate(holes, { duration: SPREAD_MS, fill: 'forwards' }).onfinish = () => layer.remove();
}

function change(newColors, newHarmony = harmony) {
  spread();
  remember();
  colors = newColors;
  harmony = newHarmony;
  shadesFor = null;
  resetSliders();
  render();
}

function next() {
  const kept = colors.map((color, i) => (locked[i] ? color : null));
  const fresh = generate(kept, settings);
  change(fresh.colors, fresh.harmony);
}

function back() {
  if (!history.length) return;
  spread();
  const previous = history.pop();
  ({ colors, harmony } = previous);
  previous.locked.forEach((value, i) => { locked[i] = value; });
  shadesFor = null;
  resetSliders();
  render();
}

function move(from, to) {
  const swapped = [...colors];
  [swapped[from], swapped[to]] = [swapped[to], swapped[from]];
  change(swapped);
  [locked[from], locked[to]] = [locked[to], locked[from]];
  render();
}

// Shifts every color that is not kept, measured from where the sliders started.
function adjust() {
  if (!adjustFrom) {
    remember();
    adjustFrom = colors;
  }
  const [hue, chroma, lightness] = ['hue', 'chroma', 'lightness'].map((id) => Number($(id).value));
  colors = adjustFrom.map((hex, i) => {
    if (locked[i]) return hex;
    const color = hexToOklch(hex);
    const L = Math.min(0.98, Math.max(0.12, color.L + lightness / 100));
    return oklchToHex(L, color.C * (1 + chroma / 100), color.hue + hue);
  });
  render();
}

function savedPalettes() {
  const saved = load('saved', []);
  return Array.isArray(saved) ? saved.filter((p) => /^([0-9A-F]{6}-){4}[0-9A-F]{6}$/.test(p)) : [];
}

function save() {
  const palette = colors.join('-');
  const saved = savedPalettes();
  if (saved.includes(palette)) {
    announce('Already saved');
    return;
  }
  store('saved', [palette, ...saved]);
  renderSaved();
  announce('Saved');
}

function renderSaved() {
  const saved = savedPalettes();
  $('no-saved').hidden = saved.length > 0;
  $('saved').replaceChildren(...saved.map((palette) => {
    const swatches = palette.split('-');
    const show = element('button', {
      className: 'strip',
      ariaLabel: `Show ${swatches.map((c) => `#${c}`).join(', ')}`,
      onclick: () => {
        locked.fill(false);
        change(swatches, null);
      },
    }, ...swatches.map((color) => {
      const swatch = element('span');
      swatch.style.backgroundColor = `#${color}`;
      return swatch;
    }));
    const remove = element('button', {
      textContent: 'Remove',
      onclick: () => {
        store('saved', savedPalettes().filter((p) => p !== palette));
        renderSaved();
      },
    });
    return element('li', {}, show, remove);
  }));
}

const copyAll = () => copy(colors.map((c) => `#${c}`).join(', '), 'Copied all five');
const copyCss = () => copy(
  `:root {\n${colors.map((c, i) => `  --color-${i + 1}: #${c};`).join('\n')}\n}`,
  'Copied CSS',
);

$('harmony').append(
  new Option('Auto', 'auto'),
  ...Object.entries(HARMONIES).map(([key, { label }]) => new Option(label, key)),
);
for (const id of ['harmony', 'strength']) {
  $(id).value = settings[id];
  $(id).addEventListener('change', () => {
    settings[id] = $(id).value;
    store('settings', settings);
    $(id).blur(); // Gives Space back to New palette.
    next();
  });
}
for (const id of ['hue', 'chroma', 'lightness']) $(id).addEventListener('input', adjust);

$('next').addEventListener('click', next);
$('back').addEventListener('click', back);
$('save').addEventListener('click', save);
$('copy').addEventListener('click', copyAll);
$('css').addEventListener('click', copyCss);
$('more').addEventListener('beforetoggle', renderSaved);

// These run before the buttons' own handlers, so the origin is set in time.
document.addEventListener('keydown', () => { origin = null; }, true);
document.addEventListener('click', (event) => {
  // Pressing Enter on a button also counts as a click, but has no position.
  const box = event.target.getBoundingClientRect();
  origin = event.detail > 0
    ? { x: event.clientX, y: event.clientY }
    : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}, true);

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.target.matches('select')) return;
  const key = event.key.toLowerCase();
  if (event.code === 'Space') {
    event.preventDefault(); // Otherwise Space also presses the focused button.
    if (!event.repeat) next();
  } else if (key === 'arrowleft' && !event.target.matches('input')) {
    back();
  } else if (key === 'c') {
    copyAll();
  } else if (key === 's') {
    save();
  } else if (key === 'h') {
    document.body.classList.toggle('clean');
  } else if (key === 'escape' && shadesFor !== null) {
    shadesFor = null;
    render();
  }
});

render();
