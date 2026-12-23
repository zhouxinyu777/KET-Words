#!/usr/bin/env node
// Validate the QA plan documents:
//   - requirements-matrix.md and acceptance-test-plan.md agree on the exact case-ID set
//   - all requirements R1-R26 appear in both documents and every requirement is
//     covered by at least one detailed case (R1-R10 original changes; R11 global
//     English/Chinese language switch; R12 account default test mode; R13 Word
//     Garden motivation effects; R14 quiz priority selection; R15 quiz UX
//     refinements — v6, t23; R16 one-line phone quiz toolbar, FULL LIST language
//     reveal controls and library Quick Test setup page — v7, t26/t27; R17 the
//     v8 Sensory Garden effects layer — sound engine, particles, haptics and
//     device-local effect settings — t30/t31, verified without a browser; R18
//     Quick Test 30/50 + group 30 counts; R19 the single rich effects profile
//     with restored/enriched particles and sound; R20 the FULL LIST Chinese
//     POS-badge visibility; R21 female-first English voice selection; R22 the
//     shared guest account entry and hidden signed-in email — v9, t34/t35/t36/t39,
//     also verified without a browser; R23 the all-libraries topbar Start test /
//     quiz scope (migration 004) and R24 the global Progress ranking — v10,
//     t44/t45/t46, also verified without a browser; R25 the Review Words
//     follow-up phase and R26 strict MISTAKES-only mistake removal (separate
//     mistakes-only streak, migration 006) — t50 contract, verified without a
//     browser in the implementation phase)
//   - every case heading carries at least one requirement tag, e.g. "(R2, R4)"
//   - every edge case E01.. in the matrix maps to existing case IDs
//   - every harness/lib file path mentioned in the docs exists
//   - required QA files exist
//
// Usage: node qa/tools/check-plan.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QA_DIR } from '../lib/config.mjs';

const MATRIX = path.join(QA_DIR, 'traceability', 'requirements-matrix.md');
const PLAN = path.join(QA_DIR, 'traceability', 'acceptance-test-plan.md');

const REQUIRED_FILES = [
  'README.md',
  'qa.cmd',
  '.env.test.example',
  'package.json',
  'tools/qa.mjs',
  'traceability/requirements-matrix.md',
  'traceability/acceptance-test-plan.md',
  'traceability/fixtures.md',
  'tools/run-mysql-harness.mjs',
  'tools/reset-test-db.mjs',
  'tools/smoke.mjs',
  'tools/check-guards.mjs',
  'tools/check-plan.mjs',
  'e2e/run-e2e.mjs',
  'e2e/README.md',
  'lib/config.mjs',
  'lib/mysql.mjs',
  'lib/backend.mjs',
  'lib/http.mjs',
  'lib/fixtures.mjs',
  'lib/verify.mjs',
];

const PREFIXES = 'HARNESS|UI|DATA|AUTH|NAV|COUNT|ANS|COMBO|LEARN|MISTAKE|AUDIO|STREAK|SESS|PROG|API|GARDEN|FX|VOICE|GUEST|ALL|RANK|REVIEW';
const CASE_RE = new RegExp(`\\b(${PREFIXES})-(\\d{2})\\b`, 'g');
const RANGE_RE = /([A-Z]+)-(\d{2})\s*(?:…|\.\.\.)\s*(?:[A-Z]+-)?(\d{2})/g;
const REQUIREMENT_RE = /\bR(2[0-6]|1[0-9]|[1-9])\b/g;

/** Expand "UI-01…UI-08" / "AUTH-01…09" ranges into every ID they cover. */
export function expandRanges(text) {
  return text.replace(RANGE_RE, (_match, prefix, fromRaw, toRaw) => {
    const from = Number(fromRaw);
    const to = Number(toRaw);
    if (!Number.isInteger(from) || !Number.isInteger(to) || to < from || to - from > 60) return _match;
    const ids = [];
    for (let n = from; n <= to; n += 1) ids.push(`${prefix}-${String(n).padStart(2, '0')}`);
    return ids.join(', ');
  });
}

function extractCases(text) {
  return [...new Set([...text.matchAll(CASE_RE)].map((m) => m[0]))].sort();
}

function extractRequirements(text) {
  const expanded = expandRanges(text);
  return [...new Set([...expanded.matchAll(REQUIREMENT_RE)].map((m) => `R${m[1]}`))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
}

const failures = [];
const notes = [];
const fail = (msg) => failures.push(msg);

const matrixRaw = fs.readFileSync(MATRIX, 'utf8');
const planRaw = fs.readFileSync(PLAN, 'utf8');
const matrix = expandRanges(matrixRaw);

// 1. Plan case headings
const headings = [...planRaw.matchAll(/^### ([A-Z]+-\d{2}) — (.+)$/gm)].map((m) => ({ id: m[1], title: m[2], index: m.index }));
const planIds = new Set();
const reqByCase = new Map();
for (const h of headings) {
  if (planIds.has(h.id)) fail(`duplicate case heading in plan: ${h.id}`);
  planIds.add(h.id);
  const tagMatch = h.title.match(/\(([^()]*R\d[^()]*)\)\s*$/);
  if (!tagMatch) {
    fail(`plan case ${h.id} has no requirement tag "(R#...)" at the end of its heading`);
    continue;
  }
  const reqs = [...new Set([...tagMatch[1].matchAll(/R(\d+)/g)].map((m) => `R${m[1]}`))];
  if (reqs.length === 0) fail(`plan case ${h.id} tag has no valid requirement`);
  for (const r of reqs) {
    if (!/^R([1-9]|1[0-9]|2[0-6])$/.test(r)) fail(`plan case ${h.id} references unknown requirement ${r}`);
  }
  reqByCase.set(h.id, reqs);
}

// 2. Matrix case IDs
const matrixIds = extractCases(matrix);
const matrixIdSet = new Set(matrixIds);

const missingInPlan = [...matrixIdSet].filter((id) => !planIds.has(id)).sort();
const missingInMatrix = [...planIds].filter((id) => !matrixIdSet.has(id)).sort();
if (missingInPlan.length) fail(`case IDs listed in the matrix but missing from the plan: ${missingInPlan.join(', ')}`);
if (missingInMatrix.length) fail(`case IDs detailed in the plan but not referenced in the matrix: ${missingInMatrix.join(', ')}`);

// 3. Requirements R1-R26 (R1-R10 original changes, R11 language switch, R12 default
//    mode, R13 Word Garden motivation effects, R14 quiz priority selection,
//    R15 quiz UX refinements — v6, t23; R16 phone quiz toolbar / FULL LIST language
//    reveal controls / library Quick Test setup page — v7, t26/t27; R17 v8 Sensory
//    Garden sound/particle/haptic/effects-settings layer — t30/t31, no browser;
//    R18 Quick Test 30/50 + group 30; R19 single rich profile + restored sound/
//    particles; R20 FULL LIST Chinese POS badge; R21 female-first voice; R22 shared
//    guest entry + hidden signed-in email — v9, t34/t35/t36/t39, no browser;
//    R23 all-libraries topbar Start test / quiz scope + migration 004; R24 global
//    Progress ranking — v10, t44/t45/t46, no browser; R25 Review Words follow-up
//    phase and R26 strict MISTAKES-only mistake removal (separate mistakes-only
//    streak, migration 006) — t50 contract, no browser)
const expectedReqs = Array.from({ length: 26 }, (_, i) => `R${i + 1}`);
const matrixReqs = new Set(extractRequirements(matrixRaw));
const planReqs = new Set(extractRequirements(planRaw));
for (const r of expectedReqs) {
  if (!matrixReqs.has(r)) fail(`requirement ${r} is missing from the traceability matrix`);
  if (!planReqs.has(r)) fail(`requirement ${r} has no case in the acceptance test plan`);
}
for (const r of matrixReqs) if (!expectedReqs.includes(r)) fail(`matrix mentions unexpected requirement ${r}`);
for (const r of planReqs) if (!expectedReqs.includes(r)) fail(`plan mentions unexpected requirement ${r}`);

const coverage = new Map(expectedReqs.map((r) => [r, []]));
for (const [id, reqs] of reqByCase) {
  for (const r of reqs) coverage.get(r)?.push(id);
}
for (const r of expectedReqs) {
  if (coverage.get(r).length === 0) fail(`requirement ${r} is not covered by any detailed case`);
}

// 4. Edge cases in the matrix
const edgeIds = [];
for (const line of matrixRaw.split(/\r?\n/)) {
  const m = line.match(/^\|\s*\*\*(E\d{2})\*\*\s*\|/);
  if (!m) continue;
  edgeIds.push(m[1]);
  const ids = [...new Set([...line.matchAll(CASE_RE)].map((x) => x[0]))];
  if (ids.length === 0) fail(`edge case ${m[1]} has no case IDs`);
  for (const id of ids) if (!planIds.has(id)) fail(`edge case ${m[1]} references unknown case ${id}`);
}
if (edgeIds.length === 0) fail('no edge case rows (E01..) found in the matrix');
for (let i = 1; i <= edgeIds.length; i += 1) {
  const expected = `E${String(i).padStart(2, '0')}`;
  if (edgeIds[i - 1] !== expected) {
    fail(`edge case IDs should be contiguous from E01: found ${edgeIds[i - 1]} where ${expected} was expected`);
    break;
  }
}

// 5. Referenced harness/lib files exist
const referenced = new Set();
for (const text of [matrixRaw, planRaw]) {
  for (const m of text.matchAll(/qa\/(?:tools|lib)\/[A-Za-z0-9_./-]+\.mjs/g)) {
    let token = m[0];
    // strip trailing dots from sentence punctuation
    token = token.replace(/\.+$/, '');
    referenced.add(token);
  }
}
for (const ref of referenced) {
  const file = path.join(QA_DIR, '..', ref);
  if (!fs.existsSync(file)) fail(`document references missing file: ${ref}`);
}

// 6. Required QA files
for (const rel of REQUIRED_FILES) {
  if (!fs.existsSync(path.join(QA_DIR, rel))) fail(`required QA file missing: qa/${rel}`);
}

// Report
const perArea = {};
for (const id of [...planIds].sort()) {
  const area = id.split('-')[0];
  perArea[area] = (perArea[area] || 0) + 1;
}
if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  console.error(`PLAN CHECK FAIL (${failures.length} problem${failures.length === 1 ? '' : 's'})`);
  process.exitCode = 1;
} else {
  console.log(`requirements: ${expectedReqs.length}/${expectedReqs.length} present in matrix and plan`);
  console.log(`case IDs: ${planIds.size} detailed cases, matrix and plan agree`);
  for (const r of expectedReqs) console.log(`  ${r}: ${coverage.get(r).length} cases (${coverage.get(r).join(', ')})`);
  console.log(`edge cases: ${edgeIds.length} (E01-${edgeIds[edgeIds.length - 1]}) all mapped to existing cases`);
  console.log(`referenced harness/lib files exist: ${referenced.size}`);
  console.log(`areas: ${Object.entries(perArea).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  console.log('PLAN CHECK PASS');
}
for (const n of notes) console.log(`note: ${n}`);
