#!/usr/bin/env python3
"""Calcule avec OpenFisca-France des parents seuls dont tous les enfants ouvrent droit à l'ASF.

Entrée : `{"foyers": [situation, ...]}` (`SituationFoyer` du moteur). Sortie : `{"versions", "resultats"}`, un
résultat annuel par foyer, dans le même ordre. OpenFisca ne permet pas de désigner les enfants privés d'un parent :
chez un parent seul, il les retient tous, au taux d'un seul parent.

Hypothèses, alignées sur celles du moteur : revenu stable, aides du mois de juillet 2026 × 12, prime calculée avec
les paramètres de juillet (`ppa_fictive`), sans pension alimentaire, sans complément familial ni PAJE.
"""

import contextlib
import json
import sys
from importlib import metadata

import numpy

MOIS = "2026-07"
AVANT = [f"2026-{m:02d}" for m in range(1, 7)]
MOIS_REVENUS = [f"{a}-{m:02d}" for a in (2023, 2024, 2025, 2026) for m in range(1, 13)]
STATUTS = {"Célibataire": "celibataire", "Divorcé": "divorce", "Veuf": "veuf"}


def brut_avant_abattement(net, abattement):
    """Salaire imposable annuel dont OpenFisca, après l'abattement arrondi de 10 %, retrouve exactement `net`."""
    if net <= 0:
        return 0.0
    proche = numpy.round(net * abattement.taux / (1 - abattement.taux))
    for retrait in (proche - 1, proche, proche + 1, numpy.round(abattement.min), numpy.round(abattement.max)):
        brut = net + retrait
        if numpy.round(min(max(abattement.taux * brut, abattement.min), abattement.max)) == retrait:
            return float(brut)
    return float(net + proche)


def simuler(tbs, builder, foyers, rsa_avant):
    """Une simulation vectorisée ; `rsa_avant[i]` dit si le foyer percevait le RSA les mois précédents."""
    abattement = tbs.get_parameters_at_instant("2025-01-01").impot_revenu.calcul_revenus_imposables.deductions.abatpro
    entites = {"individus": {}, "foyers_fiscaux": {}, "familles": {}, "menages": {}}
    couverts = [*AVANT, MOIS]
    for i, s in enumerate(foyers):
        p = f"f{i}:"
        parent = f"{p}a"
        nombre = s["enfantsAChargeExclusiveOuPrincipale"]
        enfants = [f"{p}e{k}" for k in range(nombre)]
        majores = s.get("enfantsOuvrantMajoration") or 0
        activite = s.get("activite")
        travaille = activite is not None
        revenu = s["revenuNetImposableEuros"]
        imposable = brut_avant_abattement(revenu, abattement) / 12
        entites["individus"][parent] = {
            "age": {m: 40 for m in MOIS_REVENUS},
            "statut_marital": {m: STATUTS[s["situationFamiliale"]] for m in MOIS_REVENUS},
            "salaire_imposable": {m: imposable for m in MOIS_REVENUS},
            "salaire_net": {m: (revenu / 12 if travaille else 0) for m in MOIS_REVENUS},
        }
        for k, nom in enumerate(enfants):
            # Aîné majoré : 16 ans ; autres majorés : 15 ; les autres : 8. Sans jumeaux aînés, qu'OpenFisca écarte.
            age = 8 if k >= majores else 16 if k == 0 else 15
            entites["individus"][nom] = {"age": {m: age for m in MOIS_REVENUS}}
        entites["foyers_fiscaux"][p] = {"declarants": [parent], "personnes_a_charge": enfants}
        famille = {
            "parents": [parent],
            "enfants": enfants,
            "prestations_familiales_base_ressources": {m: revenu for m in couverts},
            "rsa": {m: 1.0 if rsa_avant[i] else 0.0 for m in AVANT},
            "rsa_isolement_recent": {m: bool(travaille and activite.get("appreciationIsoleMajore")) for m in couverts},
        }
        for absente in ("cf", "cf_non_majore_avant_cumul", "paje_base"):
            famille[absente] = {m: 0.0 for m in couverts}
        entites["familles"][p] = famille
        menage = {"personne_de_reference": [parent], "enfants": enfants}
        logement = s.get("logement")
        if logement:
            menage["statut_occupation_logement"] = {m: "locataire_vide" for m in couverts}
            menage["zone_apl"] = {m: f"zone_{logement['zone']}" for m in couverts}
            menage["loyer"] = {m: logement["loyerMensuelEuros"] for m in couverts}
        entites["menages"][p] = menage
    simulation = builder().build_from_entities(tbs, entites)
    variables = {
        "soutienFamilial": "asf",
        "allocationsFamiliales": "af",
        "aideLogement": "aide_logement",
        "rsa": "rsa",
        "primeActivite": "ppa_fictive",
    }
    colonnes = {k: simulation.calculate(v, MOIS) for k, v in variables.items()}
    prestations = tbs.get_parameters_at_instant(f"{MOIS}-01").prestations_sociales
    minimum = prestations.solidarite_insertion.minima_sociaux.ppa.pa_m.montant_minimum_verse
    lignes = []
    for n in range(len(foyers)):
        mensuel = {k: float(c[n]) for k, c in colonnes.items()}
        if mensuel["primeActivite"] < minimum:
            mensuel["primeActivite"] = 0.0
        lignes.append({k: round(12 * round(v, 2), 2) for k, v in mensuel.items()})
    return lignes


def main():
    foyers = json.load(sys.stdin)["foyers"]
    with contextlib.redirect_stdout(sys.stderr):
        from openfisca_core.simulation_builder import SimulationBuilder
        from openfisca_france import CountryTaxBenefitSystem

        tbs = CountryTaxBenefitSystem()
        # Comme le moteur : on suppose d'abord le foyer bénéficiaire du RSA ; sinon on recalcule sans ce passé.
        travaille = [s.get("activite") is not None for s in foyers]
        avec = simuler(tbs, SimulationBuilder, foyers, travaille)
        sans = simuler(tbs, SimulationBuilder, foyers, [False] * len(foyers))
        resultats = [a if t and a["rsa"] > 0 else b for a, b, t in zip(avec, sans, travaille)]
    versions = {
        "openfisca_france": metadata.version("openfisca-france"),
        "openfisca_core": metadata.version("openfisca-core"),
        "numpy": numpy.__version__,
        "python": ".".join(map(str, sys.version_info[:3])),
    }
    json.dump({"versions": versions, "resultats": resultats}, sys.stdout, allow_nan=False)


if __name__ == "__main__":
    main()
