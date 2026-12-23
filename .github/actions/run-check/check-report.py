"""Check successful report transport. The package owns validation and suite membership."""
import json
from pathlib import Path
import re
import sys


def unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("duplicate report key")
    return obj


def require(ok, message):
    if not ok:
        raise ValueError(message)


def zero(value):
    return type(value) is int and value == 0


def ids(values):
    require(isinstance(values, list) and values and all(isinstance(i, str) and i for i in values),
            "missing check IDs")
    require(len(values) == len(set(values)), "repeated check ID")
    return set(values)


def checked_inputs(result, version):
    require(result["version"] == version and zero(result["status"]) and result["failures"] == [],
            "inconsistent version or failed suite")
    findings = result["findings"]
    require(isinstance(findings, list) and
            all(f["severity"] == "warning" and not f.get("schemaErrors") for f in findings),
            "missing findings or errors reported as success")
    inputs = result["inputs"]
    ids([item["sourceId"] for item in inputs])
    for item in inputs:
        require(item["unavailable"] == [], "unavailable input checks")
        if item["role"] != "config":
            require(re.fullmatch("[a-f0-9]{64}", item["sha256"]), "invalid input fingerprint")
    return inputs


def check_tools(report, config):
    jobs = report["jobs"]
    required = {"tools.typecheck", "tools.tests"}
    if config.get("toolsProject"):
        required.add("tools.project-typecheck")
    require(required <= ids([job["id"] for job in jobs]) and
            all(zero(job["status"]) and zero(job["exit"]) and isinstance(job["log"], str)
                and (job["id"] != "tools.tests" or job["log"].strip()) for job in jobs),
            "incomplete tools jobs or logs")
    require(report["problems"] == [] and report["replay"] == [] and report["drift"] is False,
            "unresolved tools problems")
    checks = report["checks"]
    cases = checks["cases"]
    require(isinstance(cases, list) and type(checks["seed"]) is int
            and type(checks["budget"]) is int and 0 < checks["budget"] < len(cases),
            "missing catalog or generation evidence")
    ids([case["id"] for case in cases])
    require(all(type(case["detected"]) is int and case["detected"] >= 0
                and not any(case.get(k) for k in ("missed", "unexpected", "gap", "failure"))
                for case in cases), "failed validator case")
    counts = checks["counts"]
    require(all(zero(counts[k]) for k in ("missed", "unexpected", "falsePositives", "gaps", "failures"))
            and counts["detected"] == sum(case["detected"] for case in cases)
            and counts["valid"] == sum(case["detected"] == 0 for case in cases),
            "inconsistent validator case counts")


def check(report, suite, config):
    require(report["suite"] == suite and zero(report["status"]), "wrong suite or exit status")
    version = report["version"]
    require(isinstance(version, str) and version, "missing package version")
    full = suite == "all"
    baseline = report["baseline"]
    require(baseline["suite"] == ("rules" if full else "prerequisites"), "wrong source suite")
    inputs = checked_inputs(baseline, version)
    selected = ids(baseline["selected"])
    sources = [item for item in inputs if item["role"] in ("consolidated", "overlay")]
    expected = {(s["id"], s["role"]) for s in config["sources"] if full or s["role"] == "consolidated"}
    require({(s["sourceId"], s["role"]) for s in sources} == expected
            and "schema.validate" in selected and all(ids(s["completed"]) == selected for s in sources),
            "incomplete source checks")
    if full:
        check_tools(report, config)
    outputs = report["outputs"] if full else report
    artifacts = checked_inputs(outputs, version)
    hashes = {item["role"]: item["sha256"] for item in inputs if item["role"] != "config"}
    fingerprints = outputs["fingerprints"]
    # The changelog input hashes the whole file. Its fingerprint covers only
    # the consolidated section. Artifact hashes, in contrast, must agree.
    require(fingerprints["source"] == hashes["consolidated"]
            and fingerprints["schema"] == hashes["schema"]
            and all(fingerprints[a["sourceId"]] == a["sha256"]
                    for a in artifacts if a["role"] == "artifact")
            and {"artifact", "changelog"} <= {item["role"] for item in artifacts},
            "missing or inconsistent output inputs")
    require(isinstance(outputs["pending"], list)
            and all(isinstance(outputs[k], list) and outputs[k] for k in ("pairs", "requests")),
            "missing release or export evidence")
    require(outputs["suite"] == "outputs" and outputs["unavailable"] == []
            and ids(outputs["selected"]) == ids(outputs["completed"]), "incomplete output checks")
    require(type(outputs["builds"]) is int and outputs["builds"] == (1 if full else 0),
            "unexpected build count")


try:
    with (Path(__file__).resolve().parents[3] / "tools/validation.config.json").open() as stream:
        config = json.load(stream, object_pairs_hook=unique)
    with open(sys.argv[1]) as stream:
        check(json.load(stream, object_pairs_hook=unique), sys.argv[2], config)
except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
    sys.exit(f"Missing or invalid validation report: {error}")
