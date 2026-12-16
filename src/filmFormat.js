/**
 * The picture of a film: its shape (FILM::format) and its size (FILM::size, the pixels of its smaller side).
 * Plain numbers and text: the studio, the hedra command and the tests share it.
 */

/** Width over height of each shape. */
export const FILM_FORMATS = { square: 1, wide: 16 / 9, tall: 9 / 16 };

export const DEFAULT_FILM_SIZE = 720;

/** [width, height] of a film, even numbers as the video encoders want. */
export function filmSize({ format = 'square', size = DEFAULT_FILM_SIZE } = {}) {
  const even = (x) => Math.round(x / 2) * 2;
  const ratio = FILM_FORMATS[format];
  return ratio >= 1 ? [even(size * ratio), even(size)] : [even(size), even(size / ratio)];
}

/**
 * The vertical field of view (degrees) that shows as much of the model in a picture of this aspect as in a square one:
 * a tall picture opens wider, so that nothing is cut at the sides.
 */
export function fovForAspect(fov, aspect) {
  if (!(aspect < 1)) return fov;
  return (2 * Math.atan(Math.tan((fov * Math.PI) / 360) / aspect) * 180) / Math.PI;
}

/**
 * The code with the line `FILM::key = value`: changed where it is, else added after the last directive; null or
 * undefined takes it away. The rest of the code, comments included, is left as it is.
 */
export function writeFilmLine(code, key, value) {
  const gone = value === undefined || value === null;
  const lines = code.split('\n');
  const at = lines.findIndex((l) => new RegExp(`^\\s*FILM::${key}\\s*=`, 'i').test(l));
  if (at >= 0) {
    if (gone) lines.splice(at, 1);
    else lines[at] = lines[at].replace(/=\s*[^\s;]+/, () => `= ${value}`);
  } else if (!gone) {
    const last = lines.findLastIndex((l) => /^\s*[a-z_]+::\w+\s*=/i.test(l));
    lines.splice(last + 1, 0, `FILM::${key} = ${value}`);
  }
  return lines.join('\n');
}
