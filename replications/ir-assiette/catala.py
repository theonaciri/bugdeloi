# Ce pont utilise les modules de la même copie de travail, pas une réimplémentation du CGI 83.
article83 = __import__("python.Article_83", fromlist=["*"])


def variant(enum, label):
    # Catala 1.3.2 conserve le libellé d'origine (CatalaEnum.Code.label).
    code = next(c for c in enum.Code if c.label == label)
    return enum(code, rt.Unit())


def money_out(value):
    return None if value is None else int(value) / 100


def salary(a):
    # Le cohort synthétique suppose des salaires sans cotisations supplémentaires :
    # le salaire déclaré après cotisations est représenté par un brut identique,
    # et toutes les cotisations à soustraire sont nulles. Pas une fiche de paie réelle.
    f = a.get("f")
    args = article83.RevenuNetTraitementsSalaires83In(
        date_d_application_in=rt.Date((2026, 7, 1)),
        annee_des_revenus_in=rt.Integer(2025),
        revenu_brut_in=rt.Money(100 * a["s"]),
        cotisations_sociales_1_in=rt.Money(0),
        cotisations_prevoyance_1_quater_salariales_in=rt.Money(0),
        cotisations_prevoyance_1_quater_patronales_hors_sante_in=rt.Money(0),
        cotisations_prevoyance_1_quater_patronales_sante_in=rt.Money(0),
        cotisations_retraite_2_salariales_in=rt.Money(0),
        cotisations_retraite_2_patronales_in=rt.Money(0),
        versements_per_exoneres_81_18_in=rt.Money(0),
        contribution_137_11_1_admissible_in=rt.Money(0),
        contribution_chomage_2_bis_in=rt.Money(0),
        plafond_annuel_securite_sociale_in=rt.Money(4710000),
        option_frais_reels_in=rt.Bool(f is not None),
        frais_reels_justifies_in=rt.Money(0 if f is None else 100 * f),
        plafond_deduction_forfaitaire_revalorise_in=rt.Option(None),
        plancher_deduction_forfaitaire_revalorise_in=rt.Option(None),
        appreciation_lecture_borne_plancher_in=rt.Option(None),
    )
    out = article83.revenu_net_traitements_salaires83(args)
    if out.qualification_borne_plancher.code.label in ("ÀQualifier", "Inconnue"):
        return rt.Option(None)
    return out.revenu_net_imposable


def evaluate(x):
    people = x["adultes"] + ([x["enfant"]] if "enfant" in x else [])
    members = []

    def person(a, rattachement):
        return mod.RevenusPersonne(
            identifiant=rt.Integer(len(members) + 1),
            salaire_net_83=salary(a),
            pensions=rt.Money(100 * a["p"]),
            rattachement=variant(mod.RattachementFoyer196B, rattachement),
        )

    for a in people:
        members.append(person(a, "SansAbattement"))
    for _ in range(x["entier"]):
        members.append(person({"s": 0, "p": 0}, "AbattementEntier"))
    for _ in range(x["moitie"]):
        members.append(person({"s": 0, "p": 0}, "DemiAbattement"))
    args = mod.RevenuNetImposableFoyerIn(
        date_d_application_in=rt.Date((2026, 7, 1)),
        annee_des_revenus_in=rt.Integer(2025),
        personnes_in=rt.Array(members),
        imposition_commune_in=rt.Bool(len(x["adultes"]) == 2),
        contribuables_ages_ou_invalides_in=rt.Integer(x["ages"]),
        autres_composantes_globales_in=rt.Option(rt.Money(0)),
    )
    out = mod.revenu_net_imposable_foyer(args)
    return {
        "values": [
            money_out(out.salaires_nets.value),
            money_out(out.pensions_nettes.value),
            money_out(out.revenu_global_net.value),
            money_out(out.abattement_rattachement),
            money_out(out.abattement_157_bis.value),
            money_out(out.revenu_net_imposable.value),
        ],
        "salaryUnqualified": bool(out.salaires_a_qualifier),
        "pensionConflict": bool(out.plancher_pensions_depasse_plafond),
        "ageBoundaryUnqualified": bool(out.borne_157_bis_a_qualifier),
        "balance": money_out(out.solde_avant_abattements.value),
        "deficit": money_out(out.deficit_restant_a_qualifier.value),
        "exactAttachment": money_out(out.abattement_rattachement_exact),
    }


with open("/work/input.json") as data:
    print(json.dumps([evaluate(x) for x in json.load(data)]))

