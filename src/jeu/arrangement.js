/**
 * Where each piece is, and the eyes: { places: [{ seat, turn }] by piece, eyes: { piece: look } }.
 * A piece is named after the seat that it comes from. Every gesture gives a new arrangement and leaves the first one as it
 * was, so that undoing is only going back to it. One piece per seat, always.
 */

export const ACCESSORY_TYPES = ['fin', 'arm', 'foot', 'webbed', 'tuft', 'beak', 'carrot', 'hat', 'petal', 'leaf', 'twig', 'bowtie'];

/** Every piece at home, without eyes, custom colors, or accessories. */
export const firstArrangement = (seats) => ({
  places: seats.typeOf.map((_, seat) => ({ seat, turn: 0 })),
  eyes: {},
  colors: {},
  accessories: {},
});

/** The piece that is on a seat. */
export const pieceOn = ({ places }, seat) => places.findIndex((p) => p.seat === seat);

/** The rotation that brings a piece from home to where it is. */
export const rotationOfPiece = (seats, { places }, piece) => seats.rotation(piece, places[piece].seat, places[piece].turn);

const moved = (arrangement, changes) => ({ ...arrangement, places: arrangement.places.map((p, i) => changes[i] ?? p) });

/** The pieces of two seats change places. */
export function swapSeats(seats, arrangement, a, b) {
  if (a === b) return arrangement;
  if (!seats.ways(a, b)) throw new Error(`Les pièces des faces ${a + 1} et ${b + 1} ne peuvent pas s’échanger`);
  return moved(arrangement, { [pieceOn(arrangement, a)]: { seat: b, turn: 0 }, [pieceOn(arrangement, b)]: { seat: a, turn: 0 } });
}

/** The piece of a seat turned by `by` notches. */
export function turnSeat(seats, arrangement, seat, by = 1) {
  const piece = pieceOn(arrangement, seat);
  const ways = seats.ways(seat, seat);
  return moved(arrangement, { [piece]: { seat, turn: (((arrangement.places[piece].turn + by) % ways) + ways) % ways } });
}

/** The pieces mixed at random among the seats where they fit; the eyes stay in their pieces. `random`: () → 0…1. */
export function shuffle(seats, arrangement, random = Math.random) {
  const changes = {};
  for (const { seats: same, turns } of seats.types) {
    const left = [...same];
    for (const piece of same) {
      const [seat] = left.splice(Math.floor(random() * left.length), 1);
      changes[piece] = { seat, turn: Math.floor(random() * turns) };
    }
  }
  return moved(arrangement, changes);
}

/** Plugs an eye into the hole of a piece, in place of the one that was there; without an eye, takes it out. */
export function setEye(arrangement, piece, eye = null) {
  const eyes = { ...arrangement.eyes };
  const accessories = { ...(arrangement.accessories || {}) };
  if (eye) {
    eyes[piece] = eye;
    delete accessories[piece];
  } else {
    delete eyes[piece];
  }
  return { ...arrangement, eyes, accessories };
}

/** An eye changes hole; when there is one there too, they change places. */
export function moveEye(arrangement, from, to) {
  const { [from]: eye, [to]: other } = arrangement.eyes;
  if (!eye || from === to) return arrangement;
  return setEye(setEye(arrangement, from, other), to, eye);
}

/** Paints a piece with a hex color; pass null to restore its default type color. */
export function setPieceColor(arrangement, piece, color = null) {
  const colors = { ...(arrangement.colors || {}) };
  if (color) colors[piece] = color.toLowerCase();
  else delete colors[piece];
  return { ...arrangement, colors };
}

/** Paints every piece with a hex color, or clears all custom colors when null. */
export function setAllPieceColors(arrangement, color = null) {
  if (!color) return { ...arrangement, colors: {} };
  const hex = color.toLowerCase();
  const colors = {};
  for (let i = 0; i < arrangement.places.length; i++) colors[i] = hex;
  return { ...arrangement, colors };
}

/** Plugs an accessory ({ type, color, angle }) into a piece's hole, or removes it when null. */
export function setAccessory(arrangement, piece, accessory = null) {
  const accessories = { ...(arrangement.accessories || {}) };
  const eyes = { ...arrangement.eyes };
  if (accessory) {
    if (!ACCESSORY_TYPES.includes(accessory.type)) {
      throw new Error(`Accessoire inconnu : "${accessory.type}"`);
    }
    const rawAngle = Number(accessory.angle) || 0;
    const angle = ((rawAngle % 360) + 360) % 360;
    const rawScale = Number(accessory.scale);
    const scale = Number.isFinite(rawScale) ? Math.max(0.4, Math.min(2.5, Number(rawScale.toFixed(3)))) : 1;
    accessories[piece] = {
      type: accessory.type,
      color: (accessory.color || '#f59e0b').toLowerCase(),
      angle,
      scale,
    };
    delete eyes[piece];
  } else {
    delete accessories[piece];
  }
  return { ...arrangement, eyes, accessories };
}

/** Rotates an existing accessory around its hole axis by `byDeg` degrees. */
export function rotateAccessory(arrangement, piece, byDeg = 45) {
  const current = arrangement.accessories?.[piece];
  if (!current) return arrangement;
  return setAccessory(arrangement, piece, { ...current, angle: current.angle + byDeg });
}

/** Scales an existing accessory by `factor` (clamped to [0.4, 2.5]). */
export function scaleAccessory(arrangement, piece, factor = 1.1) {
  const current = arrangement.accessories?.[piece];
  if (!current) return arrangement;
  return setAccessory(arrangement, piece, { ...current, scale: (current.scale || 1) * factor });
}

/** Removes all accessories from the arrangement. */
export function clearAccessories(arrangement) {
  return { ...arrangement, accessories: {} };
}

/** Refuses an arrangement, read from a code or a link, in which a piece does not fit or two pieces are on one seat. */
export function checkArrangement(seats, { places, eyes, colors = {}, accessories = {} }) {
  const count = seats.typeOf.length;
  if (places.length !== count) throw new Error(`Il faut ${count} pièces`);
  const taken = [];
  places.forEach(({ seat, turn }, piece) => {
    const ways = Number.isInteger(seat) && seat >= 0 && seat < count ? seats.ways(piece, seat) : 0;
    if (!ways) throw new Error(`La pièce ${piece + 1} ne va pas sur la face ${seat + 1}`);
    if (!Number.isInteger(turn) || turn < 0 || turn >= ways) throw new Error(`La pièce ${piece + 1} ne peut pas être tournée ainsi`);
    if (taken[seat] !== undefined) throw new Error(`Les pièces ${taken[seat] + 1} et ${piece + 1} sont sur la même face`);
    taken[seat] = piece;
  });
  for (const piece of Object.keys(eyes)) {
    if (!(piece in places)) throw new Error(`Aucune pièce ${Number(piece) + 1} pour cet œil`);
  }
  for (const piece of Object.keys(colors)) {
    if (!(piece in places)) throw new Error(`La pièce ${Number(piece) + 1} n’existe pas`);
  }
  for (const [piece, acc] of Object.entries(accessories)) {
    if (!(piece in places)) throw new Error(`La pièce ${Number(piece) + 1} n’existe pas`);
    if (!acc || !ACCESSORY_TYPES.includes(acc.type)) {
      throw new Error(`Accessoire inconnu : "${acc?.type ?? ''}"`);
    }
    if (eyes[piece]) throw new Error(`La pièce ${Number(piece) + 1} a déjà un œil`);
  }
}
