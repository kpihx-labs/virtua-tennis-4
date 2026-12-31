# Vérification visuelle

Les [références, captures externes et décisions de conception](VISUAL_REFERENCE.md)
ont été examinées avant le premier rendu.

Après le premier essai Chromium, la vue a été reculée et redressée. Le joueur
proche ainsi que la ligne de fond restent dans le cadre. Le rendu final
conserve une marge de lecture sous le filet et place les commandes tactiles
juste sous le court.

| Capture locale dans `work/proofs/` | Vérification |
| --- | --- |
| `01-clay-desktop.png` | Lignes, filet, cadre complet, score et choix de surface visibles à 1440 × 900. |
| `02-rally-paused.png`, `03-point-score.png` | La balle, le score et la jauge restent lisibles avec les panneaux de pause et de fin de point. |
| `04-grass-desktop.png`, `05-hard-desktop.png` | Rayures du gazon et séparation de l'aire dure et de son dégagement. |
| `06-clay-mobile-fr.png` | Commandes tactiles, libellés français et HUD sans défilement horizontal. |
| `pc-chromium.png` | Le flux Selkies est décodé en 1280 × 720. La boîte d'erreur du programme PC mentionne un problème de droits. |

`make check` régénère les six captures WebGL et le rapport
`work/proofs/chromium.json`. Les preuves PC sont produites séparément sur
l'hôte équipé de Wine/DXVK et de Selkies.
