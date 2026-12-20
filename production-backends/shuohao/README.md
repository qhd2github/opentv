# shuohao-skills production backend snapshot

This directory vendors the unmodified `skills/` tree, license, notice, Chinese
README, and changelog from
[eternityspring/shuohao-skills](https://github.com/eternityspring/shuohao-skills).

- Commit: `d40251d278d60b0e88c812685fb005e835334125`
- Retrieved: 2026-12-20
- License: Apache-2.0 (see `LICENSE` and `NOTICE`)

OpenTV treats this as an optional, replaceable pre-production backend. The
server adapter lives in `server/production/shuohao.ts`; settings and provenance
are owned by OpenTV and do not depend on this vendor's internal JSON schema.
Do not edit this snapshot in place. To update it, review the upstream diff,
replace the bundle, run the adapter tests, and update the pinned revision in
`server/production/shuohao.ts`, `NOTICE`, and this file.

The pinned tree's deterministic self-tests pass on Windows (Node 26):

```powershell
Get-ChildItem skills -Directory | ForEach-Object {
  node (Join-Path $_.FullName 'scripts\selftest.mjs')
}
```
