"""Référence de l'article L234-8 (LEGIARTI000054724456), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre4/article_l234-8.catala_fr"


def ref(i):
    # Texte : refus de vérification : 3 ans et 9 000 € ; suspension 3 ans, annulation 3 ans, interdiction 5 ans,
    # anti-démarrage 5 ans ; confiscation, TIG, stage ; moitié des points.
    delit = bool(i["refus_verification_alcool"])
    return {
        "delit": delit,
        "emprisonnement_ans": 3 if delit else 0,
        "amende": Fraction(9000) if delit else Fraction(0),
        "suspension_plafond_ans": 3 if delit else 0,
        "suspension_sans_sursis": delit,
        "annulation_permis_plafond_ans": 3 if delit else 0,
        "interdiction_vehicules_plafond_ans": 5 if delit else 0,
        "anti_demarrage_plafond_ans": 5 if delit else 0,
        "anti_demarrage_apres_peine": bool(
            delit
            and i["interdiction_anti_demarrage_prononcee"]
            and i["peine_annulation_ou_suspension_prononcee"]
        ),
        "confiscation_encourue": bool(delit and i["est_proprietaire_vehicule"]),
        "tig_jours_amende_encourus": delit,
        "stage_securite_routiere_encourue": delit,
        "reduction_points_moitie": delit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
