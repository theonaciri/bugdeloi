def evaluate(x):
    def person(a):
        f = a.get("f")
        return mod.RevenusPersonne(
            salaires=rt.Money(100 * a["s"]),
            frais_reels=rt.Option(None if f is None else rt.Money(100 * f)),
            pensions=rt.Money(100 * a["p"]),
        )

    people = x["adultes"] + ([x["enfant"]] if "enfant" in x else [])
    args = mod.RevenuNetImposableFoyerIn(
        personnes_in=rt.Array([person(a) for a in people]),
        imposition_commune_in=rt.Bool(len(x["adultes"]) == 2),
        contribuables_ages_ou_invalides_in=rt.Integer(x["ages"]),
        rattaches_abattement_entier_in=rt.Integer(x["entier"]),
        rattaches_abattement_moitie_in=rt.Integer(x["moitie"]),
    )
    out = mod.revenu_net_imposable_foyer(args)
    return [int(value) / 100 for value in (
        out.salaires_nets, out.pensions_nettes, out.revenu_global_net,
        out.abattement_rattachement, out.abattement_157_bis, out.revenu_net_imposable,
    )]


with open("/work/input.json") as data:
    print(json.dumps([evaluate(x) for x in json.load(data)]))
