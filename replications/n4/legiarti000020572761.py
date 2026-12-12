"""Référence de l'article R313-26 (LEGIARTI000020572761), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-26.catala_fr"


def ref(i):
    # Doublement des feux : autorisé au-dessus de 3,5 t (véhicules à moteur) ou 0,75 t (remorques), sous arrêté.
    poids = i["poids_total_autorisé_t"]
    poids_ok = (bool(i["véhicule_moteur"]) and poids > Fraction("3.5")) or (
        bool(i["remorque"]) and poids > Fraction("0.75")
    )
    infraction = bool(i["doublement_installé"]) and not (poids_ok and bool(i["doublement_conforme_arrêté"]))
    return {
        "infraction_doublement": infraction,
        "contravention_troisième_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
