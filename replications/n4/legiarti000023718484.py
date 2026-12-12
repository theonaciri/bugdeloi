"""Référence de l'article L223-6 (LEGIARTI000023718484), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre2/chapitre3/article_l223-6.catala_fr"


def ref(i):
    def ajouter_mois(d, mois):
        total = d.month - 1 + mois
        annee = d.year + total // 12
        mois_cible = total % 12 + 1
        jour = min(d.day, calendar.monthrange(annee, mois_cible)[1])
        return datetime.date(annee, mois_cible, jour)

    derniere = i["date_derniere_sanction"]
    evaluation = i["date_evaluation"]
    date_cond = i["date_condamnation_ou_paiement_contravention"]
    maximum = False
    reattribue = False
    if derniere is not None:
        # L. 223-6 al. 1 et 2 : deux ans, porté à trois ans pour délit ou contravention 4e/5e classe.
        annees = 3 if i["delit_ou_contravention_4_5"] else 2
        maximum = bool(
            not i["nouvelle_infraction_retrait_depuis"]
            and evaluation >= ajouter_mois(derniere, 12 * annees)
        )
        # L. 223-6 al. 3 : point réattribué au terme de six mois sans nouveau retrait.
        reattribue = bool(
            i["infraction_1_point_retiree"]
            and evaluation >= ajouter_mois(derniere, 6)
            and not i["nouvelle_infraction_retrait_six_mois"]
        )
    # L. 223-6 al. 4 : récupération de points après un stage, dans la limite d'une fois par an.
    recuperation = bool(
        i["infraction_avec_retrait_commise"]
        and i["stage_suivi"]
        and not i["stage_recupere_dans_annee"]
    )
    # L. 223-6 al. 5 : stage spécifique si retrait >= un quart du maximum, en période probatoire.
    stage = bool(
        i["infraction_avec_retrait_commise"]
        and i["points_retires"] >= i["points_maximum"] * Fraction(1, 4)
        and i["dans_periode_probatoire"]
    )
    # L. 223-6 al. 6 : réattribution dix ans après la condamnation ou le paiement (contraventions).
    dix_ans = bool(
        i["contravention_4_premieres_classes"]
        and date_cond is not None
        and evaluation >= ajouter_mois(date_cond, 120)
    )
    return {
        "points_maximum_reattribues": maximum,
        "point_reattribue": reattribue,
        "recuperation_points_possible": recuperation,
        "stage_specifique_obligatoire": stage,
        "points_reattribues_dix_ans": dix_ans,
        "date_derniere_sanction_manquante": derniere is None,
        "date_condamnation_manquante": bool(
            i["contravention_4_premieres_classes"] and date_cond is None
        ),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
