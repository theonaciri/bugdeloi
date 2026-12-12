"""Référence de l'article R434-3 (LEGIARTI000006842368), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre4/article_r434-3.catala_fr"


def ref(i):
    n = i["nombre_vehicules"]
    if n < 0:
        return None
    non_conforme = bool(
        i["un_seul_conducteur"]
        and (n > 3 or (not i["conducteur_a_pied"] and not i["conducteur_premier_vehicule"]))
    )
    return {
        "non_conforme_conducteur_unique": non_conforme,
        "contravention_deuxieme_classe": non_conforme,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
