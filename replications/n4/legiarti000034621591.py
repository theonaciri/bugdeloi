"""Référence de l'article R411-19-1 (LEGIARTI000034621591), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section3/article_r411-19-1.catala_fr"


def ref(i):
    if i["acces_non_interdictible"]:
        return {
            "contravention_4e_classe": False,
            "contravention_3e_classe": False,
            "immobilisation_possible": False,
        }
    circulation = i["circule_en_violation"] or i["circule_sans_identification"]
    stationnement = i["stationne_dans_perimetre"] and (
        i["stationne_sans_identification"] or i["acces_interdit_en_permanence"]
    )
    infraction = bool(circulation or stationnement)
    return {
        "contravention_4e_classe": bool(infraction and i["categorie_m2_m3_n2_n3"]),
        "contravention_3e_classe": bool(infraction and i["categorie_m1_n1_l"]),
        "immobilisation_possible": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
