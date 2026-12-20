# pi-img-preview

[English](README.md) · [한국어](README-ko.md) · [日本語](README-ja.md) · [简体中文](README-zh-CN.md) · **Français** · [Español](README-es.md) · [Português (Brasil)](README-pt-BR.md)

Prévisualisez des images locales au-dessus de l'éditeur de l'[agent de programmation Pi](https://pi.dev), sans protocole graphique propre au terminal. Les chemins d'images dans votre brouillon s'affichent sous forme d'étiquettes sur une seule ligne. Appuyez sur **F8** pour ouvrir un aperçu ou cliquez sur une étiquette en mode plein écran.

**État :** la version 0.2.0 est disponible sur npm. L'extension fonctionne sous macOS et Linux et nécessite Node.js 22.19 ou une version ultérieure. Elle a été développée avec Pi 1.5.2 et ne prend pas en charge la syntaxe native des chemins Windows.

## Installation

```sh
pi install npm:pi-img-preview
```

Pour désinstaller l'extension, exécutez `pi remove npm:pi-img-preview`.

### Essayer depuis les sources

Dans le répertoire des sources, exécutez :

```sh
npm ci --ignore-scripts
npm run build
pi -e ./dist/index.js
```

`-e` ne charge l'extension que pour cette exécution de Pi. Pour conserver l'extension compilée à partir des sources, exécutez `pi install /absolute/path/to/checkout` après la compilation. Pour la désinstaller, exécutez `pi remove /absolute/path/to/checkout`. Redémarrez Pi après une recompilation ou une mise à jour : dans la version testée, `/reload` peut laisser en mémoire des modules chargés précédemment.

## Utilisation

1. Collez une image dans Pi avec **Ctrl+V**, glissez un fichier image local dans le terminal ou saisissez son chemin.
2. Appuyez sur **F8** pour ouvrir le premier aperçu. Appuyez encore pour l'image suivante, puis une fois de plus après la dernière pour fermer. Sur les claviers avec touches multimédias, utilisez **Fn+F8** si nécessaire.
3. En mode plein écran (`pi --tui-mode fullscreen`), cliquez sur une étiquette pour ouvrir ou fermer l'aperçu correspondant. Si des étiquettes ne tiennent pas à l'écran, cliquez sur `←` ou `→` au bord de la ligne pour les afficher. En mode normal, utilisez **F8**.

Illustration des commandes, sans la zone d'image :

```text
[expanded image]
▾ landscape.png  ▸ portrait.png  ▸ with spaces.png  ▸ tiny.png
```

Les étiquettes suivent l'ordre des chemins dans le brouillon. Elles occupent toujours une seule ligne : si elles ne tiennent pas toutes, passez d'une page à l'autre. Un seul aperçu peut être ouvert à la fois :

```text
[expanded image]
← ▸ portrait.png  ▾ with spaces.png  →
```

Jusqu'à quatre images sont représentées par des étiquettes. Quand **F8** ouvre un aperçu, la page de l'étiquette correspondante s'affiche si nécessaire. L'aperçu s'adapte à la largeur disponible et laisse de la place pour l'éditeur et le pied de page. Retirer un chemin ou envoyer le brouillon efface l'aperçu correspondant. L'extension **ne modifie ni le brouillon ni le contenu envoyé**. Elle ne lit pas le presse-papiers et ne joint pas d'images aux requêtes envoyées au modèle.

### Exemples de chemins

```text
./screenshot.png
@./photo.jpg
"/Users/me/Pictures/photo with spaces.png"
/Users/me/Pictures/photo\ with\ spaces.png
~/Pictures/animation.gif
file:///Users/me/Pictures/photo%20one.webp
Compare ./overview.png, then ./detail.png.
![overview](./overview.png)
--image=./photo.jpg
'./overview.png''./detail.png'
```

Les chemins relatifs sont résolus à partir du répertoire de travail de la session. Dans une phrase, entourez le chemin entier de guillemets ou faites précéder chaque espace d'un `\`. Les chemins absolus provenant du Finder sont reconnus sans guillemets s'ils occupent une ligne à eux seuls. L'extension n'exécute aucune commande shell et ne développe ni les variables ni les motifs glob. Si le nom d'une image se termine par un signe de ponctuation, l'extension essaie d'abord le chemin tel quel. Elle n'essaie le chemin sans la ponctuation finale que si le premier n'existe pas.

Le glisser-déposer depuis le Finder peut parfois produire un chemin contenant `comappleCloudDocs`. Dans ce cas, l'extension peut utiliser le fichier existant sous `com~apple~CloudDocs`. Cette correction n'affecte que l'aperçu. Corrigez le chemin dans votre brouillon si Pi doit lire le fichier après l'envoi. L'extension ne récupère aucune URL distante. En SSH, le chemin doit exister sur la machine qui exécute Pi.

### Aperçu manquant ?

Laissez à l'extension le temps de décoder l'image. Si vous souhaitez conserver votre brouillon, sauvegardez-le avant d'exécuter `/img-preview-status` dans un éditeur vide. La commande indique si l'extension est active, le nombre d'images listées et le résultat du dernier décodage, y compris l'éventuel recours à un autre chemin. Elle n'affiche ni chemins locaux ni noms de fichiers.

Le format d'image est détecté d'après le contenu du fichier. PNG, JPEG (orientation EXIF appliquée), WebP statique et la première image d'un GIF sont pris en charge. Les fichiers SVG, HEIC et WebP animés sont ignorés, tout comme les autres fichiers non pris en charge ou illisibles.

## Rendu

L'aperçu est constitué de texte coloré. Chaque caractère `▀` représente deux pixels : sa couleur de premier plan correspond à celui du haut et sa couleur de fond à celui du bas. Le moteur de rendu définit les deux couleurs par une séquence d'échappement SGR quand la paire change. Un aperçu de 90×50 pixels occupe 90 colonnes et 25 lignes. Il suffit d'un terminal compatible avec les couleurs SGR, d'une police qui contient `▀` (U+2580) et de suffisamment d'espace.

| Mode de couleur | Aspect de l'aperçu |
| --- | --- |
| Couleurs sur 24 bits (`COLORTERM=truecolor`, iTerm2, Kitty, WezTerm, Ghostty, VS Code, Windows Terminal ou `PI_TRUE_COLOR=1`) | couleurs proches de l'original |
| 256 couleurs (Apple Terminal, `screen`/`tmux` sans indication de prise en charge des couleurs sur 24 bits, terminaux non reconnus ou `PI_TRUE_COLOR=0`) | couleurs ramenées à la palette xterm, ce qui peut faire apparaître des bandes dans les dégradés |
| Sans couleur (`NO_COLOR` ou `TERM=dumb`) | aperçus désactivés |

## Couleurs et transparence

| Variable | Valeur par défaut | Valeurs |
| --- | --- | --- |
| `PI_IMG_PREVIEW_COLOR` | `auto` | `auto`, `truecolor`, `256` |
| `PI_IMG_PREVIEW_BACKGROUND` | `#1e1e1e` | `#RRGGBB` |

Si le mode détecté automatiquement ne convient pas, définissez `PI_IMG_PREVIEW_COLOR=truecolor` ou `PI_IMG_PREVIEW_COLOR=256`. Ces deux réglages priment sur `PI_TRUE_COLOR` dans Pi. Si le rendu des images transparentes ne vous convient pas, utilisez la même couleur de fond que votre terminal, par exemple `PI_IMG_PREVIEW_BACKGROUND='#ffffff'` pour un fond blanc. Définir `NO_COLOR` ou `TERM=dumb` désactive les aperçus, quel que soit le mode de couleur.

## Limites et développement

- Interface terminal interactive uniquement. L'extension vérifie le brouillon toutes les 300 ms, auxquelles s'ajoute le temps de décodage. Elle ne consulte pas périodiquement le presse-papiers et ne surveille pas les fichiers. Elle ne vérifie pas périodiquement le brouillon en mode de sortie texte, JSON ou RPC.
- Les fichiers ordinaires sont limités à 10 Mio et 16 millions de pixels. Un seul worker Photon WASM peut s'exécuter à la fois par session, avec un délai de décodage de 5 secondes. Les fichiers sont ouverts en lecture seule et écartés s'ils changent en cours de traitement. Ces limites sont des garde-fous, pas un bac à sable de sécurité.
- Huit images décodées et jusqu'à 32 échecs de décodage sont mis en cache séparément selon le chemin et les métadonnées du fichier. L'analyse se limite à 32 chemins candidats et à des brouillons d'au plus 65 536 unités de code UTF-16.

```sh
npm run check
npm test
npm run demo
npm pack --dry-run --ignore-scripts
```

`npm run demo` crée des images de test dans `.demo/` et affiche le widget avec le même moteur de rendu, sans lancer Pi. Consultez le [guide de vérification](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/verification.md) et la [liste de vérifications manuelles dans le terminal](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/manual-testing.md) dans le dépôt source.

[MIT](LICENSE). L'extension utilise [Photon](https://github.com/silvia-odwyer/photon), sous licence Apache-2.0, pour décoder les images. La disposition des étiquettes repose sur les outils de calcul de largeur de l'interface terminal de Pi.
