"""Référence de l'article L318-3 (LEGIARTI000047053619), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre3/titre1/chapitre8/article_l318-3.catala_fr"


def ref(i):
    """L318-3 : transformations polluantes, peines et amende forfaitaire."""
    delit = bool(
        i["transformation_supprime_depollution"]
        or i["transformation_degrade_performance"]
        or i["transformation_masque_dysfonctionnement"]
        or i["propagande_transformation"]
    )
    return {
        "delit": delit,
        "amende": Fraction(7500) if delit else Fraction(0),
        "interdiction_activite_plafond_mois": 12 if (delit and i["personne_physique"]) else 0,
        "peines_personne_morale": bool(delit and i["personne_morale_responsable"]),
        "amende_forfaitaire_base": Fraction(200) if delit else Fraction(0),
        "amende_forfaitaire_minoree": Fraction(150) if delit else Fraction(0),
        "amende_forfaitaire_majoree": Fraction(450) if delit else Fraction(0),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
