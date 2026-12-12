"""Référence de l'article R312-16 (LEGIARTI000006841602), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre2/section2/article_r312-16.catala_fr"


def ref(i):
    # Hauteur max 2,50 m ; 4e classe ; 5e classe si dépassement de plus de 20 % (soit plus de 3,00 m).
    h = i["hauteur_mètres"]
    depasse = bool(i["véhicule_deux_trois_roues_quadricycle_ou_cyclomoteur"]) and h > Fraction("2.5")
    cinq = depasse and h > Fraction("3.0")
    return {
        "contravention_quatrième_classe": depasse and not cinq,
        "contravention_cinquième_classe": cinq,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
