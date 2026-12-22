"""Check successful report transport. The package owns validation and suite membership."""
import json
import sys


def unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("duplicate report key")
    return obj


def require(ok, message):
    if not ok:
        raise ValueError(message)


def success(result):
    return type(result["status"]) is int and result["status"] == 0


def ids(values):
    require(isinstance(values, list) and values and all(isinstance(i, str) and i for i in values),
            "missing check IDs")
    require(len(values) == len(set(values)), "repeated check ID")
    return set(values)


def check(report, suite):
    require(report["suite"] == suite and success(report), "wrong suite or exit status")
    full = suite == "all"
    baseline = report["baseline"]
    require(success(baseline) and baseline["failures"] == [], "incomplete source report")
    selected = ids(baseline["selected"])
    sources = [item for item in baseline["inputs"] if item["role"] in ("consolidated", "overlay")]
    require(sources and all(ids(item["completed"]) == selected and item["unavailable"] == []
                            for item in sources), "incomplete source checks")
    if full:
        jobs = report["jobs"]
        require(jobs and all(success(job) and job["id"] and isinstance(job["log"], str)
                             for job in jobs), "incomplete tools logs")
        require(report["checks"]["cases"] and report["problems"] == [], "missing tools evidence")
    outputs = report["outputs"] if full else report
    require(outputs["suite"] == "outputs" and success(outputs)
            and outputs["failures"] == [] and outputs["unavailable"] == []
            and ids(outputs["selected"]) == ids(outputs["completed"]), "incomplete output checks")
    require(type(outputs["builds"]) is int and outputs["builds"] == (1 if full else 0),
            "unexpected build count")


try:
    with open(sys.argv[1]) as stream:
        check(json.load(stream, object_pairs_hook=unique), sys.argv[2])
except (OSError, ValueError, KeyError, TypeError) as error:
    sys.exit(f"Missing or invalid validation report: {error}")
