"""Référence de l'article R211-2 (LEGIARTI000029685236), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre1/chapitre1/section1/article_r211-2.catala_fr"


def ref(i):
    """R211-2 : âge minimal (14 ans) et titre requis pour conduire un cyclomoteur ou quadricycle léger."""
    if i["age"] < 0:
        return None
    born_after = i["date_naissance"] > datetime.date(1987, 12, 31)
    contravention = bool(
        i["conduit_cyclomoteur_ou_quadricycle"]
        and (i["age"] < 14 or (born_after and not i["titre_conduite_valide"]))
    )
    return {
        "contravention_R211_2": contravention,
        "sanction_amende_2e_classe": contravention,
        "immobilisation_prescrite": bool(contravention and i["appréciation_immobilisation"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
