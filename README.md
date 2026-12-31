# Virtua Tennis 4 sur Chromium

Lanceur local de la version PC de Virtua Tennis 4. Docker exécute
`assets/game-data/VT4.exe` dans Wine 10.0, traduit Direct3D 9 avec DXVK 2.7.1 et
diffuse le jeu avec Selkies 2.3.2 en WebRTC. Chromium reçoit l'image et le son
et transmet les commandes au jeu.

## Lancer le jeu

Prérequis Linux x86-64, Docker accessible depuis un compte standard, Python
3.10+, Chromium et un GPU Mesa compatible avec les exigences Vulkan de DXVK
2.7.1. Le moteur vidéo utilise H.264. La commande de construction télécharge
Wine, DXVK et Selkies depuis leurs sources de distribution.
[Exigences Vulkan de DXVK](https://github.com/doitsujin/dxvk/wiki/Driver-support)

Placez votre installation PC dans `assets/game-data/`. Le dossier doit
contenir notamment `VT4.exe`, `Launcher.exe`, `LauncherDll.dll`, `resource.bin`,
`resource.1.bin`, `vt4.dll`, `xlive.dll` et le dossier `fr/`.

```sh
python3 scripts/pc_stream.py build
python3 scripts/pc_stream.py preflight
make web
```

Ouvrez [http://127.0.0.1:18444/](http://127.0.0.1:18444/) dans Chromium. Le
premier démarrage initialise le préfixe Wine et peut prendre une minute.
Cliquez dans l'image pour donner le focus au jeu. Appuyez sur **Espace** à
l'écran titre. Si le jeu propose de créer une sauvegarde, confirmez avec **Z**.

| Clavier par défaut | Action |
| --- | --- |
| Flèches | Navigation et déplacement |
| Z | Valider, servir et frapper lifté |
| X | Retour et super coup |
| C / V | Frappe coupée / lob |
| Espace | Start, pause et reprise |
| S | Changer de caméra |

Pour une exhibition en simple, ouvrez **Match-exhibition**, sélectionnez
**Prêt**, validez la position, choisissez les deux joueurs et confirmez
**Continuer** à l'écran de présentation.

## Réglages

- [Configuration Wine et DXVK](configs/wine-dxvk.json) définit la version des
  dépendances, le chemin du jeu, la langue et le périphérique du joueur 1.
  `locale` accepte `fr`, `en`, `de`, `es` et `it`. Les valeurs de `keyboard`
  sont des codes de touches virtuelles Windows. `controller: "gamepad"` affecte
  l'entrée manette au joueur 1. Connectez la manette à la machine qui exécute
  Chromium, cliquez dans le flux et appuyez sur un bouton pour que Chromium
  l'expose à Selkies. Utilisez **START** au titre et pour la pause, **A** pour
  valider, et le stick gauche ou la croix pour naviguer.
- [Configuration du flux](configs/stream.json) définit le nœud DRM, la
  résolution du jeu et du flux, la cadence du flux, le débit et les ports TCP
  et UDP. Le conteneur publie les deux ports sur `127.0.0.1`. Activez
  `softwareEncode` si votre GPU ne fournit pas d'encodeur H.264.
- Les valeurs par défaut `https: false` et `basicAuth: false` servent le flux
  local sans connexion. `https: true` active le certificat local de Selkies.
  Pour `basicAuth: true`, créez `work/stream-password` avec des permissions
  `0600` et utilisez le compte `player`.

Relancez `make web` après un changement de réglages. Pour une configuration
locale, copiez les deux JSON sous `work/` et indiquez leur dossier avec
`make web CONFIGS=work/mon-profil`. Un changement de version de Wine ou de
DXVK demande une nouvelle construction avec ce même profil.

Wine charge la DLL Direct3D 9 32 bits de DXVK et la DLL `xlive.dll` de
l'installation locale. Wine fournit le runtime Visual C++ 2008 et XInput
utilisés par le jeu. Le runtime désactive Game Explorer dans ce préfixe
parce que l'implémentation de `IGameExplorer2::CheckAccess` dans Wine 10.0
renvoie `E_NOTIMPL`.
[Implémentation de Game Explorer dans Wine 10.0](https://github.com/wine-mirror/wine/blob/wine-10.0/dlls/gameux/gameexplorer.c)

Les fichiers du jeu sont montés en lecture seule. La configuration native
`Config.txt`, les sauvegardes et les journaux DXVK résident dans `work/runtime/`.
Les deux répertoires `assets/` et `work/` sont exclus de Git et du contexte Docker.

## Vérification

`make check` valide les JSON, le format de la configuration native, la
publication sur loopback et l'exclusion des fichiers locaux. Il est exécutable
sans GPU ni installation du jeu.

Pour refaire une capture guidée, lancez le jeu dans un terminal puis utilisez
un second terminal sur une session graphique.

```sh
uv run --no-project --with playwright python -m playwright install chromium
uv run --no-project --with playwright python3 scripts/proof_browser.py
```

Les captures sont enregistrées sous `work/proofs/pc/`. La mesure rapporte les
images décodées par Chromium et le RTT de la paire ICE sélectionnée, ainsi que
les délais de réception et de décodage. Le RTT mesure le transport réseau.
Le passage QA a aussi mesuré le délai d'apparition du menu de pause après
l'envoi d'Espace, avec l'animation du jeu et la capture vidéo dans la mesure.
Le résultat local est documenté dans [le suivi QA](TODO.md).

## Local save profile

To seed a session with a save from a compatible local installation, copy
[`configs/save-profile.example.json`](configs/save-profile.example.json) to
`work/save-profile.json`. Set `save` to the save's path relative to the profile
or to its absolute path. Set `sha256` to the lowercase digest from `sha256sum`.
Launch with:

```sh
python3 -B scripts/pc_stream.py --save-profile work/save-profile.json run
```

The launcher verifies the digest and copies the save into its Wine state.
Virtua Tennis 4 stores subsequent progress in a separate prefix for that digest.

The stream launcher tries the configured HTTPS and ICE ports and selects
a free port on conflict. Set either port to `0` for automatic selection.
Open the printed URL. Rebuild the Docker image to enable the host lifetime check.
