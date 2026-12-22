"""Leave space for the header and a truncation notice within one step summary."""
import os
from pathlib import Path
from textwrap import indent

env = os.environ
report = Path(env["RUNNER_TEMP"]) / "validation-report"
run = f"{env['GITHUB_SERVER_URL']}/{env['GITHUB_REPOSITORY']}/actions/runs/{env['GITHUB_RUN_ID']}"
status = report / "status"
code = status.read_text().strip() if status.exists() else "incomplete"
print(f"## `bun run {env['COMMAND']}` in tools · exit {code}\n")
print(f"[Complete job log]({run})")
if env.get("REPORT_URL"):
    print(f" · [Download complete report]({env['REPORT_URL']})")
print()
log = report / "check.log"
if not log.exists():
    print("No report produced. Check the setup and command logs.")
else:
    # Indent as literal Markdown, even if a diagnostic contains a closing fence.
    data = indent(log.read_text(errors="replace"), "    ").encode()
    limit = 1024 * 1024 - 4096
    print(data[:limit].decode(errors="ignore"))
    if len(data) > limit:
        print("\nReport truncated. Follow the links above for the remaining diagnostics.")
