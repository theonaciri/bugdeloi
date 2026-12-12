"""Confrontation par table de décision, R413-14, LEGIARTI000048533039 au 01/01/2024."""
from bisect import bisect_right
from itertools import product

MUTANTS = [
    ("borne-" + str(i), "Décaler la borne " + a, a, b)
    for i, (a, b) in enumerate([
        ("dépassement_km_h > 0", "dépassement_km_h >= 0"),
        ("dépassement_km_h < 50", "dépassement_km_h <= 50"),
        ("vitesse_maximale_autorisée_km_h > 50", "vitesse_maximale_autorisée_km_h >= 50"),
        ("dépassement_km_h < 20", "dépassement_km_h <= 20"),
        *[(f"dépassement_km_h >= {n}) alors Présent contenu {p}",
           f"dépassement_km_h > {n}) alors Présent contenu {p}") for n,p in [(5,1),(20,2),(40,4)]],
    ], 1)
]


def run_differential(mod, rt):
    total = edges = errors = 0
    samples = []
    limits = (20, 30, 40, 49, 50, 51, 60, 70, 80, 90, 100, 110, 120, 130)
    for day, motor, limit, speed in product((1, 2), (False, True), limits, range(181)):
        delta = speed - limit
        # I et III. Intervalle entier, absence de retrait chiffré avant la première tranche.
        active = motor and delta in range(1, 50)
        band = bisect_right((5, 20, 30, 40), delta) if active else 0
        category = (3 if limit >= 51 and band <= 1 else 4) if active else None
        # II. Stage encouru, aucune décision de condamnation déduite.
        extra = band in (3, 4)
        years = 3 if extra else None
        expected = (delta, active, category, extra, extra, years, years, band or None)
        out = mod.route_r413_14(mod.RouteR41314In(
            date_d_application_in=rt.Date(2024, 1, day), vehicule_a_moteur_in=rt.Bool(motor),
            vitesse_relevee_km_h_in=rt.Integer(speed), vitesse_maximale_autorisee_km_h_in=rt.Integer(limit)))
        def optional(x):
            return None if x.value is None else int(x.value)
        actual = (int(out.depassement_km_h), bool(out.infraction), optional(out.classe_de_contravention),
                  bool(out.peines_complementaires_encourues), bool(out.stage_sensibilisation_obligatoire),
                  optional(out.suspension_permis_maximale_annees),
                  optional(out.interdiction_conduite_maximale_annees), optional(out.reduction_de_points))
        total += 1
        edges += any(abs(delta - b) <= 1 for b in (0, 5, 20, 30, 40, 50))
        if actual != expected:
            errors += 1
            if len(samples) < 3:
                samples.append([day, motor, limit, speed, expected, actual])
    return dict(scope="RouteR413_14", seed=20261212, totalCases=total, thresholdCasesIncluded=edges,
                thresholdsTested=["Écarts 0, 5, 20, 30, 40 et 50 ± 1 km/h", "Limite 49, 50 et 51 km/h"],
                referenceImplementation="Table Python par intervalles entiers, R413-14 I à III, LEGIARTI000048533039.",
                divergences=errors, unexplainedDivergences=errors, samples=samples,
                note="Grille synthétique, 1er et 2 janvier 2024. Un compte, pas une probabilité.")
