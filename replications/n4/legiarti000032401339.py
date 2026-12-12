"""Référence de l'article R313-17 (LEGIARTI000032401339), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-17.catala_fr"


def ref(i):
    # Signal de détresse : véhicules à moteur et remorques, sauf deux-roues, quadricycles légers,
    # agricoles/TP automoteurs et TP remorqués.
    obligation = (
        bool(i["véhicule_moteur_ou_remorque"])
        and not bool(i["motocyclette_cyclo_deux_trois_roues_ou_quadricycle_léger"])
        and not bool(i["agricole_tp_automoteur"])
        and not bool(i["tp_remorqué"])
    )
    infraction = obligation and not bool(i["signal_détresse_fonctionnel"])
    return {
        "obligation_signal_détresse": obligation,
        "infraction_signal_détresse": infraction,
        "contravention_troisième_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
