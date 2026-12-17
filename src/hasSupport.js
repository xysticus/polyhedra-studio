/** Whether a program puts its model on a socle or a table. Apart from support.js, which builds them with polyEngine.js: that one needs to know too. */
const shown = (block) => Boolean(block && !block.hidden);

export const hasSocle = (program) => shown(program?.socle);
export const hasTable = (program) => shown(program?.table);
export const hasSupport = (program) => hasSocle(program) || hasTable(program);
