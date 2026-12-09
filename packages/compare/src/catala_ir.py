"""Appel du scope compilé et recherche des bascules via ses sorties."""

import json
import math
import unicodedata
from functools import lru_cache


def first_true(predicate, upper):
    if not predicate(upper):
        return None
    lower = 0
    while lower < upper:
        middle = (lower + upper) // 2
        if predicate(middle):
            upper = middle
        else:
            lower = middle + 1
    return lower


def run(mod, rt, req):
    mapping = req["mapping"]
    catala = mapping["catala"]
    rules = mapping["thresholds"]

    def convert(kind, value):
        if kind == "Money":
            return rt.Money(value * 100)
        if kind == "count":
            return rt.Integer(len(value))
        if kind == "Int":
            return rt.Integer(int(value))
        if kind == "Decimal":
            return rt.Decimal(value)
        if kind == "Bool":
            return rt.Bool(value)
        enum = getattr(mod, kind)
        label = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
        return enum(enum.Code[label], rt.Unit())

    def evaluate(scenario):
        fields = {
            field: convert(kind, scenario[source])
            for field, (source, kind) in catala["inputs"].items()
        }
        return getattr(mod, catala["scope"])(getattr(mod, catala["inputType"])(**fields))

    def result(scenario, output):
        values = {}
        for field in mapping["outputs"]:
            value = getattr(output, field["catala"])
            if "subtract" in field:
                value -= getattr(output, field["subtract"])
            conv = field["conversion"]
            if conv == "money":
                values[field["id"]] = int(value) / 100
            elif conv == "integer":
                values[field["id"]] = int(value)
            elif conv == "bool":
                values[field["id"]] = 1.0 if bool(value) else 0.0
            else:
                values[field["id"]] = float(value)
        return {"scenario": scenario, "values": values}

    def around(anchor):
        return range(max(0, anchor - 1), anchor + 2)

    def visit(profile):
        profile_id = profile["id"].removesuffix("-0")

        def scenario(income):
            return {**profile, "id": f"{profile_id}-{income}", "revenuEuros": income}

        @lru_cache(maxsize=None)
        def output(income):
            return evaluate(scenario(income))

        incomes = set(req["witnesses"])
        for entry in rules["amounts"]:
            for amount in entry["euros"]:
                incomes.update(around(amount))
        if "brackets" in rules:
            parts_field = next((out["catala"] for out in mapping["outputs"] if out["id"] == "parts"), None)
            actual = float(getattr(output(0), parts_field)) if parts_field else 1.0
            reference = float(getattr(evaluate({**profile, "agesEnfants": []}), parts_field)) if parts_field else 1.0
            for amount in rules["brackets"]["euros"]:
                for parts in {actual, reference}:
                    incomes.update(around(math.floor(amount * parts + 0.5)))

        def condition(probe, income):
            out = output(income)
            value = int(getattr(out, probe["field"]))
            match probe["op"]:
                case "positive":
                    return value > 0
                case "zeroAfter":
                    return value == 0 and int(getattr(out, probe["other"])) > 0
                case "greaterThan":
                    return value > int(getattr(out, probe["other"]))
                case "plateau":
                    return value == int(getattr(output(rules["probeMax"]), probe["field"]))
                case _:
                    raise ValueError(f"Sonde inconnue : {probe['op']}")

        for probe in rules["probes"]:
            if probe.get("exclude") == profile["domicileFiscal"]:
                continue
            anchor = first_true(lambda income: condition(probe, income), rules["probeMax"])
            if anchor is not None:
                incomes.update(around(anchor))

        return [result(scenario(income), output(income)) for income in sorted(incomes)]

    if req["scenarios"] is not None:
        return [result(scenario, evaluate(scenario)) for scenario in req["scenarios"]]
    return [row for profile in req["profiles"] for row in visit(profile)]
