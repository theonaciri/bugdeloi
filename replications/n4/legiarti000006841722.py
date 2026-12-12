"""Référence de l'article R317-21 (LEGIARTI000006841722), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section5/article_r317-21.catala_fr"


def ref(i):
    # R. 317-21 : remorquage des véhicules en panne ou accidentés.
    # Hypothèse : infraction si le remorquage n'est pas conforme à l'arrêté et qu'un des deux véhicules est visé.
    infraction = not i["remorquage_conforme_arrete"] and (
        i["vehicule_panne_ou_accidente"] or i["vehicule_specialise_remorquage"]
    )
    return {"infraction_remorquage": infraction}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
