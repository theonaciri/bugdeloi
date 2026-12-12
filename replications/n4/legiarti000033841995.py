"""Référence de l'article R321-17 (LEGIARTI000033841995), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre1/section3/article_r321-17.catala_fr"


def ref(i):
    # R. 321-17 : réception des transports exceptionnels ; matériels de travaux publics circulant occasionnellement.
    reception = i["vehicule_moteur_ou_remorque"] and i["depassement_limites_dimensions_poids"] and i[
        "autorisation_ou_declaration_prealable"
    ]
    manquement_reception = reception and not i["reception_service_faite"]
    manquement_tp = (
        i["materiel_tp"]
        and i["depassement_limites_dimensions_poids"]
        and i["autorisation_ou_declaration_prealable"]
        and i["circulation_occasionnelle"]
        and not i["prescriptions_tp_respectees"]
    )
    return {
        "reception_requise": reception,
        "manquement_reception": manquement_reception,
        "manquement_tp": manquement_tp,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
