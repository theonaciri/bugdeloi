"""Référence de l'article R317-3 (LEGIARTI000029220521), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section1/article_r317-3.catala_fr"


def ref(i):
    # R. 317-3 : chronotachygraphe. Contrôle périodique tous les deux ans (24 mois ; dépassement = manquement).
    mois = i["mois_depuis_dernier_controle"]
    if mois < 0:
        return None
    manquement = i["vehicule_devant_appareil"] and (
        not i["chronotachygraphe_bon_etat"]
        or not i["plaquette_installation_presente"]
        or mois > 24
    )
    return {"manquement_chronotachygraphe": manquement}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
