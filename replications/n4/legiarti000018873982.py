"""Référence de l'article L321-1 (LEGIARTI000018873982), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre3/titre2/chapitre1/article_l321-1.catala_fr"


def ref(i):
    """L321-1 : mise en vente ou incitation à l'achat de véhicules soumis à réception non conformes."""
    delit = bool(
        i["vehicule_soumis_reception_non_conforme"]
        and i["activite_commerciale_ou_incitation"]
        and not i["derogation_course_sportive_decret"]
    )
    pro = bool(i["professionnel"])
    return {
        "delit": delit,
        "emprisonnement_mois": (24 if pro else 6) if delit else 0,
        "amende": Fraction(30000 if pro else 7500) if delit else Fraction(0),
        "saisie_vehicule_possible": delit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
