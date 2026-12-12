"""Référence de l'article L233-2 (LEGIARTI000039099703), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre3/article_l233-2.catala_fr"


def ref(i):
    # Texte : refus de vérification : 3 mois et 3 750 € ; suspension de 3 ans au plus ; moitié des points.
    delit = bool(i["est_conducteur"] and i["refus_verification"])
    return {
        "delit": delit,
        "emprisonnement_mois": 3 if delit else 0,
        "amende": Fraction(3750) if delit else Fraction(0),
        "suspension_permis_plafond_ans": 3 if delit else 0,
        "suspension_limitee_hors_pro": bool(delit and i["limitation_hors_activite_pro"]),
        "tig_et_jours_amende_encourus": delit,
        "reduction_points_moitie": delit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
