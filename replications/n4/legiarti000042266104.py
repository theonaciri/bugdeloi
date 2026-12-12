"""Référence de l'article R314-3 (LEGIARTI000042266104), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre4/article_r314-3.catala_fr"


def ref(i):
    # R. 314-3 : éléments métalliques saillants, chaînes. Cyclomoteurs et quadricycles légers exclus.
    if i["cyclomoteur_ou_quadricycle_léger"]:
        infraction = False
    else:
        infraction = (
            (i["élément_métallique_saillant"] and not i["dérogation_arrêté"])
            or (i["chaînes_utilisées"] and not i["route_enneigée"])
        )
    return {
        "infraction_surfaces_roulement": infraction,
        "contravention_quatrième_classe": infraction,
        "immobilisation_possible": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
