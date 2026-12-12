"""Référence de l'article L317-3 (LEGIARTI000006841104), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre3/titre1/chapitre7/article_l317-3.catala_fr"


def ref(i):
    # Texte : circulation sans plaque exigée et déclaration d'une autre identité : 5 ans et 3 750 € ; confiscation ; moitié des points.
    delit = bool(i["circulation_sans_plaque_exigee"] and i["declare_identite_autre"])
    return {
        "delit": delit,
        "emprisonnement_ans": 5 if delit else 0,
        "amende": Fraction(3750) if delit else Fraction(0),
        "suspension_plafond_ans": 3 if delit else 0,
        "suspension_limitee_hors_pro": bool(delit and i["limitation_suspension_hors_pro"]),
        "confiscation_encourue": delit,
        "reduction_points_moitie": delit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
