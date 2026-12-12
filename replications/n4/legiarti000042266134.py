"""Référence de l'article R313-21 (LEGIARTI000042266134), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-21.catala_fr"


def ref(i):
    # Chargement débordant de plus de 0,40 m : signalisation avant, arrière et conforme à 0,40 m.
    obligation = i["dépassement_chargement_m"] > Fraction("0.40")
    manque = not (
        bool(i["signalisation_avant_présente"])
        and bool(i["signalisation_arrière_présente"])
        and bool(i["signalisation_conforme_0_40"])
    )
    infraction = obligation and manque
    return {
        "obligation_signalisation_chargement": obligation,
        "infraction_signalisation_chargement": infraction,
        "contravention_troisième_classe": infraction,
        "immobilisation_possible": infraction and bool(i["nuit_ou_visibilité_insuffisante"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
