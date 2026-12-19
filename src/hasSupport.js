/**
 * Whether a program puts its model on a socle, a table, or the floor of its box. Apart from support.js, which builds
 * them with polyEngine.js: that one needs to know too.
 */
const shown = (block) => Boolean(block && !block.hidden);

export const hasSocle = (program) => shown(program?.socle);
export const hasTable = (program) => shown(program?.table);
// in a box, a model that the code stands on a face (POLYHEDRA::stand) or unfolds lies on the floor, as on a table;
// otherwise it floats above it
export const restsOnBox = (program) => shown(program?.studio?.box) && Boolean(program.stand || program.unfold);
export const hasSupport = (program) => hasSocle(program) || hasTable(program) || restsOnBox(program);
// a net that unfolds on what holds it must not slide: its face down stays where it is, it is not brought to the middle
export const netStaysPut = hasSupport;
