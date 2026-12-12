"""Référence de l'article L236-1 (LEGIARTI000054724438), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre6/article_l236-1.catala_fr"


def ref(i):
    # Texte : manœuvres répétées : 2 ans et 30 000 € ; 3 ans et 45 000 € (réunion, ou une circonstance du III) ;
    # 5 ans et 75 000 € (au moins deux circonstances du III). Amende forfaitaire 800 € (minorée 640, majorée 1 600).
    delit = bool(i["manoeuvres_repetees_intentionnelles"])
    circonstances = [
        bool(i["usage_stupefiants_analyse"] or i["refus_verification_stupefiants"]),
        bool(i["seuil_alcool_du_code_atteint"] or i["refus_verification_alcool"]),
        bool(i["permis_absent_ou_annule_suspendu_retenu"]),
    ]
    nombre = sum(circonstances)
    if not delit:
        emprisonnement = 0
        amende = Fraction(0)
    elif nombre >= 2:
        emprisonnement = 5
        amende = Fraction(75000)
    elif nombre == 1 or i["en_reunion"]:
        emprisonnement = 3
        amende = Fraction(45000)
    else:
        emprisonnement = 2
        amende = Fraction(30000)
    return {
        "delit": delit,
        "emprisonnement_ans": emprisonnement,
        "amende": amende,
        "montant_forfaitaire_base": Fraction(800) if delit else Fraction(0),
        "montant_forfaitaire_minore": Fraction(640) if delit else Fraction(0),
        "montant_forfaitaire_majore": Fraction(1600) if delit else Fraction(0),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
