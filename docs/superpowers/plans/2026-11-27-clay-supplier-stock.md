# Clay supplier stock implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement task-by-task. Steps use checkbox syntax for tracking.

**Goal:** QA implementing the approved supplier-grouped raw clay inventory, supplier lifecycle and opening allocation.

**Architecture:** Extend the existing raw-clay document ledger with supplier identities and ordered merge events. Keep historical count checkpoints in their original streams before merge boundaries. Supplier UI consumes the same versioned state/actions as the ledger.

**Tech Stack:** Node 26, TypeScript, Express/PostgreSQL 18, Next.js/React, Docker Compose.

**Spec:** [Approved design](../specs/2026-11-26-clay-supplier-stock-design.md), Q1–Q12 in [discovery](../../clay-supplier-stock-discovery.md).

## Global Constraints

- User authorized QA development 27 November 2026; production deployment requires separate review/authorization.
- Fresh main backup, checksum/archive verification and separate restored QA must precede migrations/tests. Verify current_database/current_user for write targets.
- Reuse checkout on codex/clay-supplier-qa; do not alter pre-existing skill edits, main runtime or legacy native database.
- One issue per type/color/supplier. Existing clay/color/employee identities, evidence 1–3 images, 24-hour clock and document revisions remain.
- Opening total remains 66,983 kg; real seller identities/allocations stay outside Git. No fictitious receipt records or extra stock.
- Stopped supplier cannot receive new receipts, but can issue, count and correct existing records. Exact duplicates blocked; similar names require human acknowledgment.
- Only record permission may add/rename; raw_clay.suppliers.manage may stop/reopen/delete/merge. No grants to ordinary recorders.
- Do not push or deploy production as part of this QA task.

## Review Focus

- A renamed/merged seller must not evade duplicate receipt detection: API integration exercises aliases.
- An old receipt correction traversing two different seller count checkpoints and a merge must preserve count facts: replay tests assert literal balances.
- New/backdated unsourced issue cannot consume another seller's stock: validation/integration tests reject missing supplier and wrong historic stream.
- Interrupted supplier mutation must not execute twice: idempotent request handling and stale revision API tests.
- UI adding a seller during an unfinished receipt must preserve fields and prevent silent rebase of stale edits: form/state interaction tests.

## Ownership and shared contract

API implementer owns `apps/api/src/raw-clay/**`, related API tests and minimal required API imports; does not edit web/docs/runtime.
Web implementer owns `apps/web/src/components/raw-clay/**`, `apps/web/src/lib/raw-clay.ts`, related web tests and necessary scoped CSS; does not edit API/docs/runtime.
Controller owns plan/status/docs, private backup/QA compose/fixtures and integration tooling. Never stage user skill edits. Implementers must not dispatch agents, run Docker operations or access production. Run implementation tasks sequentially; communicate contract changes before editing another owner's area.

### Contract

- Existing state adds `suppliers: {id:number;name:string;accepting:boolean;mergedInto:number|null;version:number}[]`.
- `ClayData` adds `supplierId?:number`; `supplier` remains immutable name snapshot on confirmed records. `Stock` and movements add `supplierId:number|null` (null only for retained unsplit legacy records).
- GET `/raw-clay/state` accepts `supplierId` and returns supplier-aware stock/summary/doc filtering. Existing routes remain.
- POST `/raw-clay/suppliers/action`: `{requestId,revision,action:'create'|'rename'|'set-accepting'|'delete'|'merge',payload:{id?,name?,accepting?,targetId?,reason?,allowSimilar?,previewToken?}}`; success `{revision,suppliers}`. Merge requires `previewToken` from the displayed merge preview, which binds revision/source/target and the complete stock at the ordered merge boundary. Recheck under the write lock; changes from elapsed effective time require fresh review even without a revision change. Similar-name validation returns 422 with names in message; UI requires explicit `allowSimilar:true` acknowledgment. Exact duplicate always rejected.
- Existing POST `/raw-clay/action` must require valid supplier identity for confirmed new documents; preserve opening allocations and historic snapshot metadata on corrections.
- POST `/raw-clay/preview` accepts `{revision,id,data}` for an existing confirmed correction. Requires read+correct (+adjust for counts), rejects stale/invalid input and returns `{revision,before:Stock[],after:Stock[],movements:Movement[]}` without writes. Piles are the affected keys; movement rows include corrected document and changed count checkpoints. UI binds preview to exact data/revision before final correction submit.
- Export `allocateOpening(db:Db,documentId:number,allocations:{supplierId:number;countedKg:string}[],sourceHash:string,actor:string):Promise<void>` from `apps/api/src/raw-clay/suppliers.ts` (or re-export there). QA/controller invokes inside transaction after verifying target. It attaches split to RA, preserves snapshot/revision, and is idempotent for identical allocation.
- All writes share raw_clay_state lock/revision and transactional request idempotency. All ledger reads include merge events consistently, including detail and summaries.

### Task 1: Restore QA and baseline (controller)

- [x] Back up main using docs/docker.md; verify checksum and pg_restore archive.
- [x] Create role/database `lthai_clay_supplier_qa`, restore backup with that role owning restored objects, verify target before writes.
- [x] Save baseline row hashes outside Git and private connection env for localhost5434/Docker pg5432. Use QA services `supplier-api`/`supplier-web`, ports4180/3180, unique aliases.
- [x] Baseline `npm run check`, web79/legacy14 tests, and API159 pass9 skipped with explicit QA URL. Old QC fixture guard corrected after baseline RED; prototype flag enabled only in private test env. No test writes to main; baseline51 table hashes unchanged.

### Task 2: API supplier ledger and lifecycle

**Files:** Modify raw-clay model/schema/store/routes; create suppliers.ts and focused tests; update affected API tests to specify supplier identities.

**Consumes:** existing Db transaction/auth/revision ledger and restored isolated QA URL.
**Produces:** contract above, supplier-aware replay and allocation helper.

- [x] Write tests before implementation. A100/B80, issue A30 => A70/B80; overdraw A71 rejects. Same type/seller trade names combine, distinct colors do not.
- [x] Run new tests and observe expected RED due to missing supplier grouping/management.
- [x] Implement normalized unique suppliers, history, read/record/admin permission checks, revision/idempotency transactions, status/lifecycle, similar warning and alias-aware duplicates.
- [x] Implement supplier checkpoints, time-ordered merges and retained original historical identities. Test A count50 at t2, B count30 at t3, merge at t4 =>80; issue10=>70. Correct pre-count receipt leaves count facts unchanged. Before-merge report stays split; later count60 remains60 on old corrections.
- [x] Implement `allocateOpening` and test original RA id/history/count retained, split totals must match, rerun unchanged succeeds, differing rerun rejects, no new receipt.
- [x] Integration tests: missing supplier/permissions/exact and similar duplicates/stopped receipt draft/continued issue and count/reopen/delete references/rename snapshot/stale revision/retry/merge preview and aliases. Update old tests for required new identity rather than allow unsourced new documents.
- [x] Run API tests against QA and `npm run typecheck --workspace=@lthai/api`; expected pass. Review code; commit only API paths.

### Task 3: Supplier-grouped UI

**Files:** Existing raw-clay panel/form/lib, new supplier manager/stock components as useful, related tests and scoped stylesheet.

**Consumes:** Task2 contract and API typed state.
**Produces:** existing module default stock view grouped by seller, dropdown-backed receipt/issue/count forms, supplier management.

- [x] Write behavior tests for supplier payload/grouping/prefill/status/permission and preview; run expected RED before implementation.
- [x] Extend typed state and payload, canonical duplicate checks, supplier filter; preserve all existing retry/reconciliation and evidence behavior.
- [x] Stock groups show seller with type/color balances, direct issue/count actions prefilled from selected group, before/after weight validation, default kg and existing tonne support. Responsive groups stack on narrow screens.
- [x] Add management create/rename/status/delete/merge with explicit human confirmation, reasons, permission controls, similar-name acknowledgment and API errors. Preserve unfinished receipt when adding supplier.
- [x] Record name snapshot vs current seller in history/details. Stopped sellers remain available for issue/count and existing receipt corrections, absent for new receipts.
- [x] Run web tests and typecheck; expected pass. Commit only web paths.

### Task 4: QA allocation, runtime, review and handoff (controller)

**Additional API subtask 2.1 discovered at UI handoff:** after Task3 web implementation commits, API implementer adds authoritative correction preview under the contract above using the same correction preparation as write path. RED→GREEN: historical reassignment and count checkpoint changes, permission/stale/invalid/split rejection, no writes or sequence consumption. Scoped API review before final integration. This fills the spec's before-confirmation impact requirement; it does not change business scope. UI implementation may consume the fixed contract first; only one product implementer writes at a time.

- [x] Store exact approved three-supplier allocation manifest only in ignored QA directory. Create suppliers through API and allocate RA through helper within verified QA transaction; total66983 and no receipts.
- [x] Build and start only supplier-api/web. Verify health and schema target; main3001 was already stopped at resume and remains untouched; no Docker compose operation may recreate main services.
- [x] Exercise live receive→issue→count→correct→stop/reopen→merge, permissions, duplicate names and retry; use separate fixture records, then remove/cancel only this QA fixture's changes, retain approved opening stock.
- [x] Run full project test command with explicit QA URL and typecheck/build; preserve logs in private workspace. Verify baseline master hashes unchanged except approved permission/audit/migration effects.
- [x] Independent task/whole-branch reviews: provide diff files, plan/spec and evidence. Fix important findings with RED→GREEN tests; verify full suite again when changes warrant.
- [x] Document QA guide URL3180 and private review-account path, update CURRENT with actual deployment and next action. Keep QA for user acceptance; do not promote or remove QA before acceptance.

## Self-review and ledger

Coverage: scope→Tasks2/3; ERP master ownership→Task2; UI→Task3; legacy opening/checkpoints/merge→Task2/4; backup/preservation→Tasks1/4; each Review Focus maps to explicit tests above.
Contract consistency checked: supplierId, accepting, mergedInto, version and action paths must use these spellings in API and web. Controller keeps task progress and rulings at `.qa/clay-supplier/progress.md` so work resumes without redoing completed tasks.
