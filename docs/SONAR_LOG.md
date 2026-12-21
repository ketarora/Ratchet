# SONAR LOG

Real findings from SonarQube Cloud scans of `ketarora/ratchet`, with the rule and the fix commit. Entries are added only after an actual scan.

## Status

No scan has run yet: the GitHub repository `ketarora/ratchet` did not exist when this was written, so the CI workflow (`.github/workflows/ci.yml`) has not executed and no SonarQube Cloud token has been applied here. Nothing is listed below until a real scan produces real findings.

## How entries are added

After the first CI run, open the SonarQube Cloud project `ketarora_ratchet` and log each real finding here:

| Date | File:line | Rule | Finding | Fix commit |
|---|---|---|---|---|
| _pending first CI scan_ | | | | |

Keep fixes small and specific (`fix(sonar): …` commit subjects). Never resolve a finding with `NOSONAR` — the Court rejects that marker in target code and the same rule applies to this repo.

## Local checks already in place (not a Sonar result)

- `npm test` enforces coverage thresholds (lines 80, functions 80, branches 70, statements 80; v8 provider, lcov written).
- `sonar-project.properties` uploads `coverage/lcov.info`, excludes `dist/**`, `coverage/**`, `runs/**`, `fixtures/**`, `.ratchet-demo/**`, and sets `sonar.qualitygate.wait=true`.
