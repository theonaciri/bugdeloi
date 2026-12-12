"""Référence de l'article L324-1 (LEGIARTI000025043014), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre3/titre2/chapitre4/article_l324-1.catala_fr"


def ref(i):
    # L. 324-1 : reproduit L. 211-1 et L. 211-2 du code des assurances.
    # L. 211-2 : dommages causés par chemins de fer et tramways exclus.
    couverture_exigible = bool(
        i["circule"]
        and i["vehicule_terrestre_moteur_ou_remorque"]
        and not i["dommage_chemin_fer_ou_tramway"]
    )
    manquement = bool(
        couverture_exigible
        and not (i["couvert_responsabilite_civile"] and i["assureur_agree"])
    )
    return {
        "manquement_assurance": manquement,
        "couverture_exigible": couverture_exigible,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
