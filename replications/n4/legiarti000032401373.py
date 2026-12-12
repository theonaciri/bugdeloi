"""Référence de l'article R316-2 (LEGIARTI000032401373), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre6/article_r316-2.catala_fr"


def ref(i):
    # R. 316-2 : convoyeur pour les véhicules agricoles (≤ 40 km/h) ou de travaux publics à visibilité insuffisante.
    v = i["vitesse_maximale_km_h"]
    if v < 0:
        return None
    concerne = (i["vehicule_agricole"] and v <= 40) or i["travaux_publics"]
    obligatoire = concerne and not i["champ_visibilite_suffisant"]
    infraction = obligatoire and not i["convoyeur_precedant"]
    return {
        "convoyeur_obligatoire": obligatoire,
        "infraction_guidage": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
