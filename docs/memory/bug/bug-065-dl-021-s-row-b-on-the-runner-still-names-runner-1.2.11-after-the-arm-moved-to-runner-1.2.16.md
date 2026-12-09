---
id: bug-065-dl-021-s-row-b-on-the-runner-still-names-runner-1.2.11-after-the-arm-moved-to-runner-1.2.16
type: bug
title: "dl-021's row B on the runner still names runner-1.2.11 after the arm moved to runner-1.2.16"
status: approved
fixed_by: task-195-the-wingfoil-runner-arm-s-test-holds-dl-021-s-row-b-to-the-runner-pin-in-setup.sh-fixes-bug-065
tags: ["wingfoil-runner-arm","runner","v0.4"]
---

## Observed

Found by task-193's review (2026-12-09). task-193 moves the wingfoil-runner arm's pin from runner-1.2.11 to
runner-1.2.16 (`arms/wingfoil-runner/{setup.sh,arm.yaml,runner.yaml}`, digest
`sha256:8d5f579bb2c83c57770941dc4c1e6a1454ce020fbc4a690f5029b87a749dccc7`). dl-021's step table, row "B on the runner
(dl-037 B)", still reads "tag runner-1.2.11, manifest digest
`sha256:ac88e8c17923cd2588daabd47a7a84a3f2040dc546d1f1c8b79e3e8eed9318be`". The row was written to match the arm's pin
("as arms/wingfoil-runner/arm.yaml pins them", docs/notices.md), so once task-193 merges the decision-log names a pin
the arm no longer has. task-193's Design lists "only the pin and what names it" and does not list dl-021.

dl-021 is approved: an agent does not amend it, so the change is the approver's.

## Expected

dl-021's row names the arm's pin as `arm.yaml` does (runner-1.2.16 and its digest), amended when task-193 merges.

Class: a decision-log that copies a version pin goes stale whenever the pin moves. The structural fix is for the row
to cite where the pin lives (`arms/wingfoil-runner/arm.yaml`, `setup.sh` `RUNNER_TAG`) instead of copying its value,
or for the arm's test to check that dl-021's row matches `setup.sh`.

## Resolution

The row was corrected by the approver's amend of dl-021 (2026-12-09, commit `6205c866`): row "B on the runner" now
names where the pin lives (`arms/wingfoil-runner/setup.sh` and `arm.yaml`) and its value since task-193,
runner-1.2.16, `sha256:8d5f579bb2c83c57770941dc4c1e6a1454ce020fbc4a690f5029b87a749dccc7`. The bug stays approved
until task-195 adds the class's other fix (the arm's test holds the row to `setup.sh`'s pin) and is done; then
`fixed_by: task-195` and `approved → fixed`. A first submit to fixed without a task was reverted (`c03cdb2f`), since
the traceability test refuses a fixed bug with no `fixed_by` task.
