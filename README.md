# Ligne de fond

Court de tennis WebGL jouable dans le navigateur, en simple contre
l'ordinateur. Trois surfaces originales modifient le rebond, la vitesse de
balle et les appuis. Le navigateur propose un score en direct, une jauge de
frappe, le plein écran et des commandes clavier, manette et tactiles.

## Jouer

Node.js 22.12+ et npm sont nécessaires pour développer ou produire le site.

```sh
npm ci
make dev
```

Ouvrir l'adresse locale affichée. Les flèches déplacent et orientent le joueur,
`Z` frappe à plat, `X` lifte, `C` coupe et `V` lobe. Maintenir
`Espace` charge la frappe. `Échap` met en pause et `Entrée` continue.
À la manette, utiliser le stick gauche et les boutons de frappe. Sur écran
tactile, le pavé et les boutons apparaissent sous le court. Une touche de
frappe lance le service. Pendant un échange, se placer à portée et appuyer
juste avant le contact. Le menu Commandes affiche les affectations courantes.

`make build` produit `dist/`, dossier statique à servir via HTTP(S). Le
build inclut la géométrie procédurale, le code et six documents JSON.
Le jeu WebGL fonctionne sur un clone sans `assets/`. Les préférences de
langue, de surface et de son sont enregistrées par origine dans le navigateur.

## Configuration JSON

| Fichier | Paramètres |
| --- | --- |
| `config/core.json` | Pas fixe, graine et lien facultatif vers le flux PC |
| `config/rules.json` | Jeux et sets à gagner, avantage ou point décisif, tie-break, fautes, premier serveur, trajectoires, endurance et adversaire |
| `config/courts.json` | Court par défaut, noms, dimensions, couleurs, restitution, friction et adhérence |
| `config/controls.json` | Codes clavier, axes et boutons manette, zone morte, boutons tactiles et fenêtre de frappe |
| `config/display.json` | Caméra, format et résolution, anticrénelage, éclairage, ombres, foule, palette, HUD et volume |
| `config/i18n.json` | Libellés anglais et français, langue canonique et ordre de repli |

Les six documents portent `schemaVersion: 1`. Recharger la page pour
appliquer les changements. Sur un site déjà compilé, modifier `dist/config/`
directement. La validation détecte notamment les bornes invalides, les axes
ou codes en double et les références introuvables avant de créer le match.

## Runtime PC local facultatif

Le pack inspecté dans `assets/game-data/` contient 19 fichiers pour environ
3 Gio, dont `VT4.exe` (PE32/D3D9), les deux archives de ressources et des DLL
locales. Le manuel PC indique une activation Games for Windows LIVE. Le
contenu de `assets/` reste local et Git l'ignore. Utiliser une installation
locale dont vous avez vérifié la provenance et la licence.

| Voie | Usage et résultat sur la machine de vérification |
| --- | --- |
| WebGL | Match original livré et vérifié dans Chromium. Paramètres de jeu et rendu pilotés par JSON. Sert également sur un hébergement statique. |
| Wine/DXVK + Selkies | Pilote le programme PC fourni dans un conteneur Linux. Le prévol et le décodage WebRTC 1280 × 720 ont abouti. Le programme affiche « User does not have privileges to access this application » dans le préfixe isolé testé. Aucun match PC n'a été validé. |

L'adaptateur réutilise le lanceur générique de [Games/blur](../blur). Prévoir
Linux x86-64, Docker, Python 3.11+, `ip`, un nœud de rendu Vulkan accessible
et le projet `blur` voisin. Utiliser son image `blur-stream:local` (Wine 10.0,
Selkies 2.3.2) et placer l'archive DXVK 2.7.1 dans
`work/tools/dxvk/dxvk-2.7.1.tar.gz`. Le prévol contrôle cette archive, le
binaire épinglé, le pilote et les paramètres de transport.

```sh
python3 -B scripts/pc_stream.py --prepare
make pc-preflight
make pc-stream
```

Dans Chromium, ouvrir `https://127.0.0.1:8484/` avec l'identifiant `player`
et le mot de passe de `work/stream-password`. TLS peut utiliser les
certificats indiqués dans `config/pc-runtime.json`. En loopback, Selkies
annonce le candidat ICE UDP de l'interface active sélectionnée. Si plusieurs
interfaces physiques sont actives, renseigner `stream.ice_interface`.
`config/core.json` permet d'afficher le lien de lancement du flux dans le
menu. Les réglages du programme PC restent propres à ce programme.

Le conteneur monte la source en lecture seule et copie les fichiers dans un
préfixe Wine neuf sous `work/proofs/stream-*/`. Prévoir plusieurs Gio libres
par lancement et conserver les dossiers de session localement. Les réglages
du conteneur, de Wine, de DXVK et du stream sont dans
`config/pc-runtime.json`. Le pin exécutable et le mot de passe sont privés
dans `work/`.

## Vérifier

```sh
npx playwright install chromium
make check
```

Le contrôle couvre la validation JSON, la simulation déterministe, les
surfaces, les retours du joueur, les fautes, le score, le jeu décisif et la
livraison statique dans Chromium. Les captures et le rapport
`work/proofs/chromium.json` sont produits localement. Le contrôle manette
injecte l'état de la Gamepad API. Les sources et observations visuelles sont
consignées dans [VISUAL_REFERENCE.md](research/VISUAL_REFERENCE.md).

## Licence

Business Source License 1.1. Voir [LICENSE](LICENSE) pour les permissions et
la conversion en AGPL-3.0-only le 29 décembre 2030. Les données PC et les
dépendances gardent leurs propres licences.
