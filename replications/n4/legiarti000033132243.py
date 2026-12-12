"""Référence de l'article R431-1-2 (LEGIARTI000033132243), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre1/article_r431-1-2.catala_fr"


def ref(i):
    exemption = bool(i["equipe_portieres"] and i["ceinture_portee"] and i["receptionne_avec_ceinture"])
    manquement = bool(i["vehicule_concerne"] and not i["porte_gants_conformes"] and not exemption)
    points = 1 if (manquement and i["conducteur"] and i["conducteur_permis_points"]) else 0
    return {
        "manquement_gants": manquement,
        "contravention_troisieme_classe": manquement,
        "points_retires": points,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
