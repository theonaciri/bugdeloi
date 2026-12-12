"""Référence de l'article L330-7 (LEGIARTI000037825635), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre3/titre3/article_l330-7.catala_fr"


def ref(i):
    """L330-7 : usage d'un faux nom pour obtenir un relevé, ou obtention de données personnelles."""
    return {
        "infraction_constituée": bool(
            (i["usage_de_faux_nom_ou_fausse_qualité"] and i["relevé_concernant_un_tiers"])
            or i["donnée_personnelle_non_prévue_obtenue"]
        ),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
