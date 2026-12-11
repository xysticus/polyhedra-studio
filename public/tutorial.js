/** Tutorial: screenshots of the interface in the chosen language, and the copy buttons. */
const showLanguage = () => {
  for (const img of document.querySelectorAll('img[data-lang-src]')) {
    const src = img.dataset.langSrc.replace('{lang}', document.documentElement.lang);
    if (img.getAttribute('src') !== src) img.src = src;
  }
};
new MutationObserver(showLanguage).observe(document.documentElement, { attributeFilter: ['lang'] });
showLanguage();

for (const button of document.querySelectorAll('button.copy')) {
  button.addEventListener('click', async () => {
    const pre = button.parentElement.querySelector('pre');
    try {
      await navigator.clipboard.writeText(pre.textContent.trim());
      button.classList.add('done');
      setTimeout(() => button.classList.remove('done'), 1500);
    } catch {
      getSelection().selectAllChildren(pre);
    }
  });
}
