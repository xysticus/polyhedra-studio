# Règles de conception

À suivre pour toute évolution de Polyhedra Studio.

## Une nouveauté n'est finie qu'avec sa documentation, ses infobulles et ses traductions

Pour chaque ajout, changement ou retrait visible par l'utilisateur (opération, paramètre, sélecteur, directive, bouton, menu,
message, preset…), se poser ces questions avant de dire que c'est terminé :

1. **Référence du langage** ([public/hedra-reference.html](../public/hedra-reference.html)) : la syntaxe a-t-elle changé ?
   Penser aussi à l'aide-mémoire ([index.html](../index.html)) et au guide du serveur MCP ([mcp/server.js](../mcp/server.js)).
2. **Manuel de l'utilisateur** ([public/user-manual.html](../public/user-manual.html)) : l'usage a-t-il changé ? Les noms de
   boutons et de menus cités sont-ils encore ceux de l'interface, dans chaque langue ?
3. **Tutoriel** ([public/tutorial.html](../public/tutorial.html)) : ses codes et ses captures sont-ils encore justes ?
4. **Infobulles** : tout bouton sans texte, toute opération et tout paramètre en a une.
5. **Traductions** : tout texte affiché existe dans les 10 langues (fr, en, es, ca, pt, it, ru, uk, zh, ja), y compris les
   messages d'erreur, les états, les infobulles, les noms de presets, le manuel et la référence.
6. **Présentation du dépôt** : [README.md](../README.md) (anglais) et [LISEZMOI.md](../LISEZMOI.md) (français) disent la même
   chose. Toute modification de l'un se fait aussi dans l'autre, dans le même commit.

## Où mettre les textes

| Texte | Où |
|---|---|
| Textes fixes de l'interface (`t('clé')`, `data-i18n`) | `DICT`, dans [src/i18n.js](../src/i18n.js) |
| Textes écrits en français dans le code (`tr('…')`, `data-tr-title`) : presets, matières, options, messages, erreurs | [src/i18n-ui.js](../src/i18n-ui.js), une ligne par texte, `{x}` pour une valeur |
| Noms des opérations et des paramètres | `OP_LABELS_I18N` et `FIELD_LABELS_I18N`, dans [src/i18n.js](../src/i18n.js) |
| Infobulles des opérations et des paramètres | français et anglais : `OP_TIPS_I18N` et `FIELD_TIPS_I18N`, dans [src/i18n.js](../src/i18n.js) ; autres langues : [src/i18n-tips.js](../src/i18n-tips.js) |
| Manuel, référence et tutoriel | le français dans le HTML, chaque texte portant un identifiant `data-t` ; les autres langues dans [public/docs-i18n/](../public/docs-i18n/), une ligne par identifiant (format décrit dans [docs-i18n.js](../public/docs-i18n.js)) |

## Ce que les tests voient, et ce qu'ils ne voient pas

[tests/16-translations.test.js](../tests/16-translations.test.js) signale un texte manquant, une langue oubliée, et une opération
ou un paramètre absent de la référence. Il ne voit pas :

- un texte français **modifié** dans le manuel ou la référence : reprendre la ligne de son identifiant dans les neuf autres langues ;
- une page du manuel devenue **fausse** : la relire ;
- un README et un LISEZMOI qui **divergent** ;
- un texte français écrit dans le code **sans** `tr(…)` ni `t(…)`.
