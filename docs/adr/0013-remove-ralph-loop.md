# ADR 0013: Remove the RALPH loop

Supersedes [ADR 0011](0011-ralph-three-build-outcomes.md) and
[ADR 0012](0012-ralph-loop-drops-state-loss-detection.md).

The unattended RALPH loop (`loop.sh` + `.sandcastle/`) is removed, with its tests,
its npm script and the `@ai-hero/sandcastle` dependency. The maintainer is not
convinced that unattended loops are the right way to work on this repo.

## Consequences

- Nothing picks up `ready-for-agent` issues automatically. A person starts an agent
  on an issue. The label still means that the issue is fully specified.
- Nothing parses `## Blocked by`. The section stays as information for the person or
  agent that picks up the issue.
- Nothing merges a pull request or changes a triage label unattended.
- ADRs 0009, 0011 and 0012 stay as history.
