"""Référence de l'article R412-11-2 (LEGIARTI000043881344), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-11-2.catala_fr"


def ref(i):
    infraction = bool(
        i["hors_autoroute_et_accès_réglementé"]
        and i["catégorie_m2_m3_n2_n3_o1_o4"]
        and i["dispositif_aérodynamique_arrière"]
        and (not i["dispositif_replié_ou_enlevé"] or i["non_conforme_arrêté_application"])
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
