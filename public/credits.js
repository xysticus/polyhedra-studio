/** List of the works cited in the catalog, each with its polyhedra. */
const SITE = 'https://dmccooey.com/polyhedra/';

const link = (url, text) => Object.assign(document.createElement('a'), { href: url, textContent: text, target: '_blank', rel: 'noreferrer' });

const { categories, entries } = await (await fetch('./polyhedra-data/catalog.json')).json();
const works = new Map(); // text -> { text, url, items: [{ id, name }] }
for (const item of [...categories.map((c) => ({ ...c, name: c.title })), ...Object.values(entries)]) {
  for (const { text, url } of item.references || []) {
    if (!works.has(text)) works.set(text, { text, url, items: [] });
    works.get(text).items.push(item);
  }
}

for (const { text, url, items } of [...works.values()].sort((a, b) => a.text.localeCompare(b.text, 'en'))) {
  const li = document.createElement('li');
  const list = document.createElement('p');
  items.forEach(({ id, name }, i) => list.append(i ? ' · ' : '', link(`${SITE}${id}.html`, name)));
  li.append(url ? link(url, text) : text, list);
  document.getElementById('works').append(li);
}
