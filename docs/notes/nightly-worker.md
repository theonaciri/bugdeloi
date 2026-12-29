# Synchronisation nocturne (LEGI + balayage C0.2)

Chaque nuit à 03:30 (Europe/Paris, +0–15 min aléatoires), `bugdeloi-nightly.timer` lance
`bugdeloi-nightly.service`, qui exécute `scripts/nightly-sync.sh` depuis
`~/.local/share/bugdeloi/current` :

1. `ingest legi --incremental --reproject` (incréments DILA, puis reprojection de l'arbre daté) ;
2. `sweep run` (détecteurs déterministes par défaut), puis un passage par détecteur de texte à la demande
   (`renvoi-subdivision`, `decret-attendu`, `renvoi-temporel`). Un passage qui échoue n'empêche pas les suivants ; le service
   finit alors en échec. Un constat est compté et affiché dès sa détection, avec son étape et son indice
   (AGENTS.md §4.4, décision du 04/12/2026). Un constat `candidate` ou `reproduced` que le même détecteur, à
   la même version, ne produit plus sur une source couverte est retiré (`withdrawn`, motif `source_change`) :
   le texte en vigueur a changé. Un constat `qualified` ou `published` reste tel quel. Une montée de version
   du détecteur garde sa règle : motif `detector_fix`, et blocage si un constat protégé disparaît.

Un verrou `flock -n` (`$XDG_RUNTIME_DIR` ou `/tmp`, `bugdeloi-nightly.lock`) empêche tout chevauchement.
Aucun secret n'est journalisé ; la connexion Postgres passe par le socket Unix.

## Comparateur nocturne (C0.9, C0.10)

Chaque nuit à 05:30 (Europe/Paris, +0–15 min), l'unité **utilisateur** `bugdeloi-compare.timer`
lance `scripts/nightly-compare.sh` depuis `current`. Le script attend un éventuel déploiement, ne
compare que la révision enregistrée comme saine, place sur elle un clone persistant
(`~/.local/share/bugdeloi/compare`, créé depuis `upstream.git`), puis lance
`compare run --write` (OpenFisca) et `compare run --dgfip-m --write` (code M de la DGFiP). Les écarts
nouveaux deviennent des candidats ; un écart déjà connu n'est pas dupliqué.

Le même passage lance ensuite `sweep run --detectors catala-defauts` (CONFLIT et VIDE dans les traductions
du corpus de la révision saine, voir `sweep.md`), hors du verrou de déploiement et borné à 1 h
(`BUGDELOI_CATALA_SWEEP_TIMEOUT`). Le cache ne relance que les traductions nouvelles ou modifiées.

Le clone garde le venv OpenFisca et le binaire Mlang. La comparaison OpenFisca passe en premier ;
le binaire est ensuite reconstruit par `infra/mlang/build.sh` (90 min au plus) s'il manque ou
diffère du verrou ; en cas d'échec, seule la comparaison DGFiP est sautée. Le service système de la synchronisation LEGI est durci (`NoNewPrivileges`, `ProtectHome`) :
Podman sans privilèges n'y fonctionne pas, d'où une unité utilisateur distincte, comme le déploiement
automatique. Le service lance le script de la révision enregistrée comme saine
(`releases/<healthy-release>`), pas celui de `current`. Le verrou de déploiement est repris pour
chaque passage, borné à 20 minutes : la révision saine doit encore être celle du clone et celle
dont le corpus a été promu (`promoted-revision`), sinon le passage est reporté. Seul le
déploiement automatique (`--follow-main`) promeut le corpus et écrit ce marqueur, qu'il efface
pendant la promotion. Après un déploiement manuel de la révision de `main`, la minuterie de
déploiement promeut le corpus dans la minute ; une autre révision déployée à la main est remplacée
par `main` de la même façon. D'ici là, la comparaison est reportée. Le script de déploiement
installé (`~/.local/share/bugdeloi/automation/deploy.sh`, voir [deploy-main](deploy-main.md)) doit
être identique à `scripts/deploy.sh` de la révision déployée : sinon la comparaison est reportée, car
un ancien script ne garantit pas l'effacement du marqueur pendant la promotion. Après une fusion qui
modifie `scripts/deploy.sh`, le réinstaller.

Prérequis : le dépôt amont `~/.local/share/bugdeloi/upstream.git`, créé par le déploiement
automatique (`scripts/deploy.sh --follow-main`). Après des déploiements uniquement manuels
(`scripts/deploy.sh HEAD`), lancer une fois `scripts/deploy.sh --follow-main`, ou surcharger
`BUGDELOI_UPSTREAM` (`systemctl --user edit bugdeloi-compare.service`) vers un dépôt qui contient la
révision déployée. Le `--dry-run` signale l'absence de ce dépôt. Installation, une fois :

```bash
install -D -m 0755 scripts/deploy.sh ~/.local/share/bugdeloi/automation/deploy.sh
install -m 0644 infra/systemd/bugdeloi-compare.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now bugdeloi-compare.timer
scripts/nightly-compare.sh --dry-run          # étapes, sans rien exécuter
journalctl --user -u bugdeloi-compare -n 50   # suivi
```

Toute modification de `infra/systemd/bugdeloi-compare.service` (p. ex. `TimeoutStartSec`, aligné sur le
budget cumulé des étapes) demande de relancer, après la mise en production, la commande `install -m 0644 infra/systemd/bugdeloi-compare.{service,timer} …`
puis `systemctl --user daemon-reload`.

Avant l'ingestion, `scripts/effacer-observations.ts` efface les explications privées de plus de 12 mois
([observations](observations.md)). Son échec est signalé sans bloquer la suite.

## Essai à blanc

```bash
scripts/nightly-sync.sh --dry-run   # affiche les commandes, n'exécute rien, base intacte
```

## Suivi

```bash
systemctl list-timers bugdeloi-nightly.timer
journalctl -u bugdeloi-nightly -n 100 --no-pager
systemctl status bugdeloi-nightly.service
```

## Lancement manuel, pause, reprise

```bash
sudo systemctl start --no-block bugdeloi-nightly.service   # exécution immédiate
sudo systemctl disable --now bugdeloi-nightly.timer        # pause
sudo systemctl enable --now bugdeloi-nightly.timer         # reprise
```

`scripts/deploy.sh` installe les unités et active le timer sans lancer de synchronisation.

## `/desk`

`bugdeloi-web.service` définit `DESK_ENABLED=1` : le guichet de réservation de tâches est ouvert
(débit limité par IP, baux par transactions atomiques). Pour le couper : retirer cette ligne, puis
`sudo systemctl daemon-reload && sudo systemctl restart bugdeloi-web`.
