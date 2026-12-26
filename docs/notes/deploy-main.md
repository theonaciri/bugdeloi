# Déploiement automatique de main

Sur l’hôte de production, la minuterie utilisateur `bugdeloi-deploy-main.timer` récupère
`main` depuis le dépôt public GitHub. Elle vérifie environ une minute après chaque passage,
avec un premier passage au démarrage. Une fusion qui ne touche que `corpus/` ou `docs/` attend que la révision en service ait
30 minutes : les trains d'une même demi-heure partent ensemble. Tout autre changement part aussitôt. Le dépôt Git de déploiement est distinct des copies de travail.

Le script construit la révision fusionnée, applique les migrations, redémarre le site et
contrôle sa disponibilité sur `127.0.0.1:19069` et la révision servie par le processus systemd.
Le script conserve la dernière révision dont il a contrôlé la santé. Si l’activation automatique
échoue, il enregistre le retour arrière à effectuer, relance le site sur cette version et contrôle
sa réponse. Un retour arrière interrompu reprend au passage suivant, avant de consulter GitHub.
Le déploiement automatique écarte le commit défaillant après le retour arrière réussi, jusqu’à une nouvelle
fusion ou un nouvel essai manuel réussi. Après le contrôle, le corpus est rejoué et promu
en base. Le journal de promotion enregistre uniquement les changements de niveau.
Le script enregistre la révision promue uniquement après le succès de la promotion.
Si elle échoue, le passage suivant la relance sans reconstruire ni redémarrer le site sain.
Le verrou de déploiement sérialise les passages automatiques et manuels.
Le déploiement automatique conserve les unités système installées sur l’hôte et l’état des
minuteries. Les changements d’unités s’appliquent après un déploiement manuel explicite.
Le nettoyage des versions est différé pendant la synchronisation nocturne.

## Installation sur l’hôte

Exécuter depuis une copie de la révision retenue, sous le compte de production `ubuntu`.
Le compte utilise déjà Podman rootless et PostgreSQL par socket Unix. Le passage automatique
utilise `sudo` non interactif pour redémarrer le service web. Un premier déploiement manuel
installe les unités système.

```bash
install -D -m 0755 scripts/deploy.sh ~/.local/share/bugdeloi/automation/deploy.sh
for unit in bugdeloi-deploy-main.service bugdeloi-deploy-main.timer; do
  install -D -m 0644 "infra/systemd/$unit" "$HOME/.config/systemd/user/$unit"
done
systemctl --user daemon-reload
systemctl --user enable --now bugdeloi-deploy-main.timer
```

Le compte `ubuntu` a le mode linger actif, ce qui conserve la minuterie après la fermeture
de session. La copie du script se met à jour seule après un déploiement réussi. Renouveler les unités avec ces mêmes
commandes quand elles changent.

```bash
systemctl --user list-timers bugdeloi-deploy-main.timer
journalctl --user -u bugdeloi-deploy-main.service -n 40
cat ~/.local/share/bugdeloi/current/REVISION
cat ~/.local/share/bugdeloi/promoted-revision
```

Pour maintenir le site sur une révision antérieure, désactiver d’abord la minuterie avec
`systemctl --user disable --now bugdeloi-deploy-main.timer` et attendre
la fin d’un éventuel déploiement commencé. Déployer ensuite la révision choisie avec
`scripts/deploy.sh <ref>`. Les migrations et les promotions en base ne sont pas annulées
par le retour à une version du site.
