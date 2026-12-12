"""Référence de l'article L317-4-1 (LEGIARTI000006841108), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre3/titre1/chapitre7/article_l317-4-1.catala_fr"


def ref(i):
    # Texte : plaque d'un autre véhicule, dans des circonstances pouvant engager des poursuites contre un tiers :
    # 7 ans et 30 000 € ; suspension 3 ans (sans limitation), annulation 3 ans, confiscation ; moitié des points.
    delit = bool(
        i["plaque_numero_autre_vehicule"]
        and i["circulation_ou_mise_en_circulation"]
        and i["poursuites_potentielles_contre_tiers"]
    )
    return {
        "delit": delit,
        "emprisonnement_ans": 7 if delit else 0,
        "amende": Fraction(30000) if delit else Fraction(0),
        "suspension_plafond_ans": 3 if delit else 0,
        "suspension_sans_limitation_hors_pro": delit,
        "annulation_permis_plafond_ans": 3 if delit else 0,
        "confiscation_encourue": delit,
        "reduction_points_moitie": delit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
