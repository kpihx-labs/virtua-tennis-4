# Contrat du lanceur PC

- `python3 scripts/pc_stream.py build` construit l'image locale à partir des dépendances Wine, DXVK et
  Selkies. L'installation du jeu reste sur l'hôte.
- `python3 scripts/pc_stream.py preflight` vérifie les fichiers locaux et lance l'inventaire Vulkan
  dans le conteneur.
- `make web` lit les deux JSON, lance l'exécutable PC et publie le client
  Selkies sur la boucle locale. Le client négocie le média et les commandes
  sur WebRTC. `Ctrl+C` termine la session.
- `python3 scripts/proof_browser.py` pilote une capture locale dans Chromium. Le jeu doit déjà
  être démarré.
- `make check` vérifie la configuration et les invariants du dépôt, sans
  dépendance au contenu local.
- Publier `main` sur GitLab puis GitHub.

Le dossier `work/runtime/` contient le préfixe Wine et sa sauvegarde. Chaque
lancement régénère `Config.txt` avec les réglages JSON. Une seule session
utilise ce préfixe à la fois. Le flux et ses preuves restent locaux.
