"""Référence de l'article L317-1 (LEGIARTI000039784406), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre3/titre1/chapitre7/article_l317-1.catala_fr"


def ref(i):
    # Texte : limitation de vitesse par construction : 1 an et 30 000 € ; suspension 3 ans au plus ;
    # immobilisation jusqu'à mise en conformité.
    acte = bool(i["non_respect_obligation_limitation"] or i["modification_dispositif_pour_depassement"])
    delit = bool(
        i["vehicule_soumis_limitation_construction"]
        and acte
        and (i["responsable_exploitation"] or i["prepose_fait_personnel"])
    )
    return {
        "delit": delit,
        "emprisonnement_ans": 1 if delit else 0,
        "amende": Fraction(30000) if delit else Fraction(0),
        "suspension_plafond_ans": 3 if delit else 0,
        "suspension_limitee_hors_activite_pro": bool(delit and i["limitation_suspension_hors_activite_pro"]),
        "immobilisation_jusqu_a_conformite": delit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
