/**
 * Where each piece is, and the eyes: { places: [{ seat, turn }] by piece, eyes: { piece: look } }.
 * A piece is named after the seat that it comes from. Every gesture gives a new arrangement and leaves the first one as it
 * was, so that undoing is only going back to it. One piece per seat, always.
 */

/** Every piece at home, without eyes. */
export const firstArrangement = (seats) => ({ places: seats.typeOf.map((_, seat) => ({ seat, turn: 0 })), eyes: {} });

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
  if (eye) eyes[piece] = eye;
  else delete eyes[piece];
  return { ...arrangement, eyes };
}

/** An eye changes hole; when there is one there too, they change places. */
export function moveEye(arrangement, from, to) {
  const { [from]: eye, [to]: other } = arrangement.eyes;
  if (!eye || from === to) return arrangement;
  return setEye(setEye(arrangement, from, other), to, eye);
}

/** Refuses an arrangement, read from a code or a link, in which a piece does not fit or two pieces are on one seat. */
export function checkArrangement(seats, { places, eyes }) {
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
}
