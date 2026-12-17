/**
 * The construction game (docs/etude-jeu-de-construction.md): a page of its own, jeu.html, beside the studio.
 * For now it only shows that the space is ready: its texts, the language of the user and the catalogue.
 */
import './style.css';
import { getLang, tr } from '../i18n.js';
import { loadCatalog } from '../mccooey.js';

const element = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text, ...props });

document.documentElement.lang = getLang();
document.title = tr('Jeu de construction');

const status = element('p', tr('Chargement…'), { id: 'jeu-status' });
const credit = element('p', tr('Coordonnées des polyèdres : David I. McCooey, avec son aimable autorisation.'), { className: 'credit' });
credit.append(' ', element('a', 'Visual Polyhedra', { href: 'https://dmccooey.com/polyhedra/' }));
document.getElementById('jeu').append(
  element('h1', tr('Jeu de construction')),
  element('p', tr('Cette page est en préparation.')),
  status,
  element('a', '← Polyhedra Studio', { href: './' }),
  credit,
);

loadCatalog().then(({ entries, isLocalMirror }) => {
  const count = Object.values(entries).filter((e) => e.convex).length;
  status.textContent = isLocalMirror ? tr(`${count} polyèdres convexes disponibles`) : tr('Le catalogue des polyèdres n’a pas pu être chargé.');
});
