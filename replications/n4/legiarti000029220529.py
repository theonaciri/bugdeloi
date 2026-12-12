"""Référence de l'article R411-17 (LEGIARTI000029220529), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section3/article_r411-17.catala_fr"


def ref(i):
    infraction = bool(
        i["interdiction_permanente_non_respectee"]
        and i["interdiction_prise_par_autorite_police"]
    )
    sans_evitement = i["route_sans_evitement_descente_ou_tunnel"]
    return {
        "contravention_4e_classe": bool(infraction and not sans_evitement),
        "contravention_5e_classe": bool(infraction and sans_evitement),
        "suspension_permis_possible": infraction,
        "reduction_3_points_de_plein_droit": infraction,
        "immobilisation_possible": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
