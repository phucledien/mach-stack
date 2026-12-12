import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { chmodSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerMergeRequest, publishGitHubTrustedCheck, revokeGitHubTrustedCheck, mergeGitHubDisposableCandidate, observeDisposableGitHubRepository, githubTransportError } from "../../packages/mach-verify/src/wiring.ts";
import { canonicalEvidenceJson, EVIDENCE_DOMAIN, prepareTrustedEvidence } from "../../packages/mach-verify/src/domain/trusted-evidence.ts";
import { normalizeGitHubCheckPolicy, assertGitHubProtection, assertIndependentReviews, assertDisposableRepository, assertDisposableMergeSettings, TRUSTED_CHECK_NAME } from "../../packages/mach-verify/src/domain/github-checks.ts";

const sha = value => createHash("sha256").update(value).digest("hex");
const base = "a".repeat(40), head = "b".repeat(40), tree = "c".repeat(40), merge = "d".repeat(40);
const target = { repository: "acme/app", repositoryId: 123, pullNumber: 42, baseRef: "main" };
const policy = { appId: 456, reviewerIds: [789], minimumReviews: 1 };
const tokens = { readToken: "read_credential_fixture_123", checksToken: "checks_credential_fixture_456" };
const name = TRUSTED_CHECK_NAME;
const mergerAppId = 567, mergeToken = "merge_credential_fixture_567", mergedSha = "f".repeat(40);
const mergePolicy = { version: 1, mode: "disposable-one-shot", mergerAppId, requiredChecks: [{context:"existing",appId:1},{context:name,appId:456}] };
const protection = () => ({
  required_status_checks: { strict: true, contexts: ["existing",name], checks: [{ context: "existing", app_id: 1 }, { context: name, app_id: policy.appId }] },
  restrictions: { users: [], teams: [], apps: [{id:mergerAppId}] }, block_creations: { enabled: true }, lock_branch: { enabled: false },
  enforce_admins: { enabled: true }, allow_force_pushes: { enabled: false }, allow_deletions: { enabled: false },
  required_pull_request_reviews: { dismiss_stale_reviews: true, require_last_push_approval: true, required_approving_review_count: 1 },
});
const repo = { id: target.repositoryId, full_name: target.repository, owner: {type:"Organization"}, private:false, archived:false };
const pull = () => ({ number: 42, state: "open", draft: false, merged: false, mergeable: true,
  user: { id: 999 }, base: { sha: base, ref: "main", repo }, head: { sha: head, repo }, merge_commit_sha: merge });
const review = (id = 1, state = "APPROVED", commit = head, userId = 789) => ({
  id, state, commit_id: commit, user: { id: userId, type: "User" },
});
const contract = { version: 1, project: target.repository, ownershipPolicy: {
  version: 1, project: target.repository, revision: base, rules: [{ path: "specs", kind: "tree", owner: "acme/security" }],
}, policyDigest: sha("policy"), requirementsDigest: sha("req"), acceptanceDigest: sha("accept"),
capabilitiesDigest: sha("none"), image: "sha256:" + sha("image"), profile: "plain-v1",
requiredManifest: { version: 1, gates: [{ id: "test", argv: ["sh", "-c", "true"], cwd: ".", timeoutMs: 1000 }] } };

test("classic protection and independent reviews reject unsafe settings and stale decisions", () => {
  const p = normalizeGitHubCheckPolicy(policy);
  assert.doesNotThrow(() => assertGitHubProtection(protection(), p));
  const invalid = [
    x => x.required_status_checks.strict = false,
    x => x.required_status_checks.checks[1].app_id = -1,
    x => x.required_status_checks.checks.push({ context: name, app_id: 456 }),
    x => x.enforce_admins.enabled = false,
    x => x.allow_force_pushes.enabled = true,
    x => x.allow_deletions.enabled = true,
    x => x.required_pull_request_reviews.require_last_push_approval = false,
    x => x.required_pull_request_reviews.dismiss_stale_reviews = false,
    x => x.required_pull_request_reviews.bypass_pull_request_allowances = { users: ["worker"], teams: [], apps: [] },
  ];
  for (const mutate of invalid) { const x = protection(); mutate(x); assert.throws(() => assertGitHubProtection(x, p)); }
  const pr = { base, head, mergeCommit: merge, authorId: 999 };
  assert.doesNotThrow(() => assertIndependentReviews([review(), review(2, "COMMENTED")], pr, p));
  for (const reviews of [[], [review(1, "APPROVED", base)], [review(1, "APPROVED", head, 999)],
    [review(), review(2, "DISMISSED")], [review(), review(2, "CHANGES_REQUESTED")],
    Array.from({ length: 100 }, (_, i) => review(i + 1))]) {
    assert.throws(() => assertIndependentReviews(reviews, pr, p));
  }
  assert.throws(() => normalizeGitHubCheckPolicy({ ...policy, reviewerIds: new Array(1) }));
});

function fixture(t, selected = { ...tokens, mergeToken }) {
  const { readToken, checksToken, mergeToken: selectedMerger } = selected;
  const tokensForFixture = { readToken, checksToken };
  const root = mkdtempSync(join(tmpdir(), "mach-github-check-")); chmodSync(root, 0o700);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const keys = generateKeyPairSync("ed25519");
  const expected = { version: 1, project: target.repository, base, head, tree, verifierRevision: "e".repeat(40),
    requestId: randomBytes(32).toString("hex"), activeContract: contract,
    targetContract: structuredClone(contract), transitionIdentity: null, approvals: [] };
  const { payload } = prepareTrustedEvidence(expected, sha, sha(keys.publicKey.export({ type: "spki", format: "der" })));
  const evidence = { payload, signature: sign(null, Buffer.from(EVIDENCE_DOMAIN + canonicalEvidenceJson(payload)), keys.privateKey).toString("hex") };
  registerMergeRequest(root, target, expected, keys.publicKey, 120_000);
  let auth = { expected, publicKey: keys.publicKey };
  const calls = [], mutations = [];
  const data = { protection: protection(), pull: pull(), currentBase: base, reviews: [review()], mergeTree: tree, mergeParents: [base, head],
    checkApp: policy.appId, failPatch: false, paginate: false, oversized: false,
    headChecks: [], mergeChecks: [], headStatuses: [], mergeStatuses: [], lostCreate: false, rulesets: [], mergeStatus: 200, mergedTree: tree, mergedParents: [base], merged: false };
  data.settings = {data:{repository:{databaseId:target.repositoryId,nameWithOwner:target.repository,autoMergeAllowed:false,squashMergeAllowed:true}}};
  data.settingsStatus = 200;
  let created;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const u = new URL(url);
    assert.equal(u.origin, "https://api.github.com");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers["Cache-Control"], "no-cache, no-store");
    assert.equal(options.headers.Connection, "close");
    assert.ok(options.signal);
    calls.push([options.method, u.pathname]);
    const method = options.method;
    const result = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
    if (u.pathname === "/graphql") {
      assert.equal(method,"POST");
      assert.equal(options.headers.Authorization,"Bearer "+readToken);
      const body=JSON.parse(options.body);
      assert.match(body.query,/^query MachMergeSettings/);
      assert.doesNotMatch(body.query,/mutation/);
      assert.deepEqual(body.variables,{owner:"acme",name:"app"});
      return result(data.settings,data.settingsStatus);
    }
    if (method === "GET") {
      const isCheckRead = u.pathname.endsWith("/check-runs") || u.pathname.endsWith("/check-runs/1234");
      assert.equal(options.headers.Authorization, "Bearer " + (isCheckRead ? checksToken : readToken));
      if (u.pathname === "/repos/" + target.repository) return result(repo);
      if (u.pathname.endsWith("/commits/" + head + "/check-runs") || u.pathname.endsWith("/commits/" + merge + "/check-runs")) {
        assert.equal(u.searchParams.get("filter"), "all");
        assert.equal(u.searchParams.get("per_page"), "100");
        const checks = u.pathname.includes("/" + head + "/") ? data.headChecks : [...data.mergeChecks, ...(created ? [created] : [])];
        return result({ total_count: checks.length, check_runs: checks });
      }
      if (u.pathname.endsWith("/commits/" + head + "/statuses")) return result(data.headStatuses);
      if (u.pathname.endsWith("/commits/" + merge + "/statuses")) return result(data.mergeStatuses);
      if (u.pathname.endsWith("/check-runs/1234")) return result(created);
      if (u.pathname.endsWith("/rulesets")) return result(data.rulesets);
      if (u.pathname.endsWith("/git/commits/" + mergedSha)) return result({sha:mergedSha,tree:{sha:data.mergedTree},parents:data.mergedParents.map(sha=>({sha}))});
      if (u.pathname.endsWith("/protection")) return result(data.protection);
      if (u.pathname.endsWith("/pulls/42")) return result(data.merged ? {...data.pull,state:"closed",merged:true,merge_commit_sha:mergedSha} : data.pull);
      if (u.pathname.endsWith("/git/ref/heads/main")) return result({ ref: "refs/heads/main", object: { type: "commit", sha: data.currentBase } });
      if (u.pathname.endsWith("/git/commits/" + head)) return result({ sha: head, tree: { sha: tree }, parents: [{ sha: base }] });
      if (u.pathname.endsWith("/git/commits/" + merge)) return result({ sha: merge, tree: { sha: data.mergeTree }, parents: data.mergeParents.map(sha => ({ sha })) });
      if (u.pathname.endsWith("/reviews")) {
        if (data.oversized) return new Response("x".repeat(2 * 1024 * 1024 + 1));
        return result(data.reviews, 200, data.paginate ? { Link: '<https://api.github.com/next>; rel="next"' } : {});
      }
    } else {
      assert.equal(options.headers.Authorization, "Bearer " + (method === "PUT" ? selectedMerger : checksToken));
      const body = JSON.parse(options.body); mutations.push({ method, body });
      if (method === "PUT" && u.pathname.endsWith("/pulls/42/merge")) {
        assert.deepEqual(body,{sha:head,merge_method:"squash"});
        if (data.mergeStatus !== 200) return result({message:"uncertain"},data.mergeStatus);
        data.merged=true; data.currentBase=mergedSha;
        return result({merged:true,sha:mergedSha});
      }
      if (method === "POST" && u.pathname.endsWith("/check-runs")) {
        created = { ...body, id: 1234, app: { id: data.checkApp }, conclusion: null };
        data.afterCreate?.();
        if (data.lostCreate) return result({ message: "unknown" }, 503);
        return result(created, 201);
      }
      if (method === "PATCH" && u.pathname.endsWith("/check-runs/1234")) {
        if (data.failPatch) return result({ message: "unknown" }, 503);
        created = { ...created, ...body };
        return result(created);
      }
    }
    throw new Error("Unexpected endpoint " + u.pathname);
  });
  const run = (signed = evidence, overrideTokens = tokensForFixture, expectedMergeCommit) => publishGitHubTrustedCheck(root, target, policy, overrideTokens, signed, async () => auth, expectedMergeCommit);
  const revoke = (revision = merge, selectedTarget = target, expected) => revokeGitHubTrustedCheck(root, selectedTarget, revision, tokensForFixture, expected);
  const newRequest = () => {
    const next = { ...expected, requestId: randomBytes(32).toString("hex") };
    const { payload: nextPayload } = prepareTrustedEvidence(next, sha, sha(keys.publicKey.export({ type: "spki", format: "der" })));
    const nextEvidence = { payload: nextPayload, signature: sign(null, Buffer.from(EVIDENCE_DOMAIN + canonicalEvidenceJson(nextPayload)), keys.privateKey).toString("hex") };
    registerMergeRequest(root, target, next, keys.publicKey, 120_000);
    auth = { expected: next, publicKey: keys.publicKey };
    return nextEvidence;
  };
  const mergeCandidate = (p = mergePolicy, creds = {...tokensForFixture,mergeToken:selectedMerger}, signed = evidence) => mergeGitHubDisposableCandidate(root,target,policy,p,creds,signed,async()=>auth);
  return { root, expected, keys, evidence, calls, mutations, data, run, revoke, newRequest, mergeCandidate,
    clearProviderCheck: () => { created = undefined; }, changeAuthority: value => { auth = value; } };
}
const linuxTest = (name, fn) => test(name, { skip: process.platform !== "linux" ? "Linux ledger boundary" : false }, fn);
linuxTest("publish only the exact synthetic merge check with dedicated app identity and consume once", async t => {
  const f = fixture(t);
  const published = await f.run();
  assert.deepEqual(published, { status: "published-at-observation", checkId: 1234, mergeCommit: merge, requestId: f.expected.requestId });
  assert.deepEqual(f.mutations.map(x => x.method), ["POST", "PATCH"]);
  assert.equal(f.mutations[0].body.head_sha, merge);
  assert.equal(f.mutations[0].body.status, "in_progress");
  assert.equal(f.mutations[1].body.conclusion, "success");
  assert.equal("head_sha" in f.mutations[1].body, false);
  await assert.rejects(f.run(), /EEXIST/);
  assert.equal(f.mutations.length, 2);
});
linuxTest("insecure protection and stale or incomplete provider reads never consume or publish", async t => {
  const f = fixture(t);
  f.data.protection.required_status_checks.checks[1].app_id = -1;
  await assert.rejects(f.run());
  f.data.protection = protection();
  f.data.currentBase = "f".repeat(40); await assert.rejects(f.run()); f.data.currentBase = base;
  f.data.mergeTree = "f".repeat(40); await assert.rejects(f.run()); f.data.mergeTree = tree;
  f.data.mergeParents = [head, base]; await assert.rejects(f.run()); f.data.mergeParents = [base, head];
  f.data.pull.draft = true; await assert.rejects(f.run()); f.data.pull = pull();
  f.data.reviews = [review(1, "APPROVED", base)]; await assert.rejects(f.run()); f.data.reviews = [review()];
  f.data.paginate = true; await assert.rejects(f.run()); f.data.paginate = false;
  f.data.oversized = true; await assert.rejects(f.run()); f.data.oversized = false;
  await assert.rejects(f.run({ ...f.evidence, signature: "0".repeat(128) }));
  await assert.rejects(f.run(f.evidence, { readToken: tokens.readToken, checksToken: tokens.readToken }));
  assert.deepEqual(f.mutations, []);
  assert.deepEqual(readdirSync(f.root), [f.expected.requestId + ".registered.json"]);
  assert.equal((await f.run()).status, "published-at-observation");
});
linuxTest("wrong app response leaves nonpassing check and burns the request", async t => {
  const f = fixture(t); f.data.checkApp = 999;
  await assert.rejects(f.run(), /identity/);
  assert.deepEqual(f.mutations.map(x => x.method), ["POST"]);
  await assert.rejects(f.run(), /EEXIST/);
});
linuxTest("authority rotation after create never marks check success", async t => {
  const f = fixture(t);
  const other = generateKeyPairSync("ed25519");
  f.data.afterCreate = () => f.changeAuthority({ expected: f.expected, publicKey: other.publicKey });
  await assert.rejects(f.run());
  assert.deepEqual(f.mutations.map(x => x.method), ["POST"]);
});
linuxTest("revision movement after create never marks check success", async t => {
  const f = fixture(t);
  f.data.afterCreate = () => { f.data.currentBase = "f".repeat(40); };
  await assert.rejects(f.run());
  assert.deepEqual(f.mutations.map(x => x.method), ["POST"]);
});
linuxTest("uncertain success write is not retried; consumed request remains spent", async t => {
  const f = fixture(t); f.data.failPatch = true;
  await assert.rejects(f.run(), /HTTP 503/);
  assert.deepEqual(f.mutations.map(x => x.method), ["POST", "PATCH"]);
  await assert.rejects(f.run(), /EEXIST/);
  assert.equal(f.mutations.length, 2);
});
linuxTest("expiry after nonpassing create blocks success publication", async t => {
  const f = fixture(t); const now = Date.now();
  f.data.afterCreate = () => t.mock.method(Date, "now", () => now + 130_000);
  await assert.rejects(f.run(), /expired/);
  assert.deepEqual(f.mutations.map(x => x.method), ["POST"]);
});


const oldCheck = (revision, conclusion = "success", appId = policy.appId) => ({
  id: 987, name, head_sha: revision, app: { id: appId }, status: "completed", conclusion,
  external_id: "previous-attempt",
});
linuxTest("refuse any same-name HEAD check, including neutral or skipped, or legacy commit status", async t => {
  const f = fixture(t);
  f.data.headChecks = [oldCheck(head, "neutral", 999)];
  await assert.rejects(f.run(), /Existing trusted-check/);
  assert.deepEqual(f.mutations, []);
  f.data.headChecks = [];
  f.data.headStatuses = [{ context: name, state: "success" }];
  await assert.rejects(f.run(f.newRequest()), /Conflicting GitHub commit status/);
  assert.deepEqual(f.mutations, []);
  f.data.headStatuses = [];
  f.data.mergeChecks = [oldCheck(merge, "skipped")];
  await assert.rejects(f.run(f.newRequest()), /Existing trusted-check/);
  assert.deepEqual(f.mutations, []);
});
linuxTest("immutable claim prevents reuse of a synthetic merge SHA even if provider inventory disappears", async t => {
  const f = fixture(t);
  await f.run();
  f.clearProviderCheck();
  await assert.rejects(f.run(f.newRequest()), /EEXIST/);
  assert.equal(f.mutations.length, 2);
});
linuxTest("revocation uses durable claim and reobserves completed failure; repeated reconciliation is read-only", async t => {
  const f = fixture(t);
  await assert.rejects(f.revoke());
  await f.run();
  await assert.rejects(f.revoke(merge, { ...target, pullNumber: 99 }));
  const result = await f.revoke();
  assert.deepEqual(result, { status: "revoked-at-observation", checkId: 1234, mergeCommit: merge });
  assert.deepEqual(f.mutations.map(x => x.method), ["POST", "PATCH", "PATCH"]);
  assert.equal(f.mutations[2].body.conclusion, "failure");
  assert.deepEqual(await f.revoke(), result);
  assert.equal(f.mutations.length, 3);
});
linuxTest("lost create response reconciles exact App check without issuing a second success", async t => {
  const f = fixture(t);
  f.data.lostCreate = true;
  await assert.rejects(f.run(), /HTTP 503/);
  assert.equal((await f.revoke()).status, "revoked-at-observation");
  assert.deepEqual(f.mutations.map(x => x.method), ["POST", "PATCH"]);
  assert.equal(f.mutations[1].body.conclusion, "failure");
});
linuxTest("revocation refuses wrong app, duplicate inventory, and uncertain update", async t => {
  const f = fixture(t);
  f.data.checkApp = 999;
  await assert.rejects(f.run(), /identity/);
  await assert.rejects(f.revoke(), /durable claim/);
  assert.equal(f.mutations.length, 1);
});
linuxTest("revocation refuses ambiguous check inventory; uncertain update is not retried automatically", async t => {
  const f = fixture(t);
  await f.run();
  f.data.mergeChecks = [oldCheck(merge)];
  await assert.rejects(f.revoke(), /ambiguous/);
  f.data.mergeChecks = [];
  f.data.failPatch = true;
  await assert.rejects(f.revoke(), /HTTP 503/);
  assert.equal(f.mutations.length, 3);
});
linuxTest("repository lock rejects concurrent publication/revocation while authority read is outstanding", async t => {
  const f = fixture(t);
  let release;
  const pause = new Promise(resolve => { release = resolve; });
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const running = publishGitHubTrustedCheck(f.root, target, policy, tokens, f.evidence, async () => {
    entered(); await pause; return { expected: f.expected, publicKey: f.keys.publicKey };
  });
  await started;
  try {
    await assert.rejects(f.run(), /EEXIST/);
    await assert.rejects(f.revoke(), /EEXIST/);
  } finally { release(); }
  assert.equal((await running).status, "published-at-observation");
});


const ordinary = (conclusion="success", app=1, revision=head) => ({id: 888,name:"existing",head_sha:revision,app:{id:app},status:"completed",conclusion});
linuxTest("disposable merge requires consumed evidence, exact check, sole actor and confirms resulting tree", async t => {
  const f = fixture(t);
  f.data.headChecks=[ordinary()];
  await assert.rejects(f.mergeCandidate());
  await f.run();
  const result=await f.mergeCandidate();
  assert.deepEqual(result,{status:"merged-and-observed",requestId:f.expected.requestId,checkId:1234,commit:mergedSha,tree});
  assert.deepEqual(f.mutations.map(x=>x.method),["POST","PATCH","PUT"]);
  await assert.rejects(f.mergeCandidate());
  assert.equal(f.mutations.length,3);
  assert.ok(readdirSync(f.root).includes("github-123.disposable-merge-attempt.json"));
});
linuxTest("merge controller refuses unsafe restrictions, missing CI, fallback trusted check, stale reviews and authority",async t=>{
  const f=fixture(t); await f.run();
  const reject=async()=>{await assert.rejects(f.mergeCandidate()); assert.equal(f.mutations.length,2)};
  await reject(); // ordinary CI missing
  f.data.headChecks=[ordinary("neutral")]; await reject();
  f.data.headChecks=[ordinary("success",999)]; await reject();
  f.data.headChecks=[ordinary(),oldCheck(head)]; await reject();
  f.data.headChecks=[ordinary()];
  f.data.protection.restrictions.apps.push({id:999}); await reject(); f.data.protection=protection();
  f.data.protection.restrictions.users.push({id:123}); await reject(); f.data.protection=protection();
  f.data.protection.required_status_checks.checks.pop(); await reject(); f.data.protection=protection();
  f.data.rulesets=[{id:1}]; await reject(); f.data.rulesets=[];
  f.data.reviews=[]; await reject(); f.data.reviews=[review()];
  f.data.currentBase="e".repeat(40); await reject(); f.data.currentBase=base;
  const other=generateKeyPairSync("ed25519"); f.changeAuthority({expected:f.expected,publicKey:other.publicKey}); await reject();
  f.changeAuthority({expected:f.expected,publicKey:f.keys.publicKey});
  await assert.rejects(f.mergeCandidate(mergePolicy,{...tokens,mergeToken:tokens.checksToken}));
  assert.equal((await f.mergeCandidate()).status,"merged-and-observed");
});
linuxTest("revoked check cannot merge",async t=>{
  const f=fixture(t); f.data.headChecks=[ordinary()]; await f.run(); await f.revoke();
  await assert.rejects(f.mergeCandidate(),/not successful/);
  assert.ok(!f.mutations.some(x=>x.method==="PUT"));
});
linuxTest("uncertain PUT permanently consumes disposable attempt even with unchanged provider state",async t=>{
  const f=fixture(t); f.data.headChecks=[ordinary()]; await f.run();
  f.data.mergeStatus=503;
  await assert.rejects(f.mergeCandidate(),/HTTP 503/);
  f.data.mergeStatus=200;
  await assert.rejects(f.mergeCandidate(),/EEXIST/);
  assert.equal(f.mutations.filter(x=>x.method==="PUT").length,1);
});
linuxTest("postcondition mismatch is not a passing proof",async t=>{
  const f=fixture(t); f.data.headChecks=[ordinary()]; await f.run();
  f.data.mergedTree="e".repeat(40);
  await assert.rejects(f.mergeCandidate(),/parent\/tree mismatch/);
  assert.ok(readdirSync(f.root).includes("github-123.disposable-merge-attempt.json"));
});

linuxTest("expired evidence cannot be merged even when the published check still succeeds",async t=>{
  const f=fixture(t); f.data.headChecks=[ordinary()]; await f.run();
  const now=Date.now();
  t.mock.method(Date,"now",()=>now+130_000);
  await assert.rejects(f.mergeCandidate(),/expired/);
  assert.ok(!f.mutations.some(x=>x.method==="PUT"));
});

linuxTest("long stateless installation tokens work through publish, revoke and merge credential checks",async t=>{
  const modern=id=>"ghs_"+id+"_"+"a-b_c".repeat(70)+"."+"x_y-z".repeat(80)+"."+"k-l_m".repeat(100);
  const f=fixture(t,{readToken:tokens.readToken,checksToken:modern(456),mergeToken:modern(567)});
  f.data.headChecks=[ordinary()];
  for(const bad of [modern(456)+"\n",modern(456)+"\r",modern(456)+" ",modern(456)+"\0","a".repeat(8193)]){
    await assert.rejects(f.run(f.evidence,{readToken:tokens.readToken,checksToken:bad}),/Invalid GitHub credential/);
  }
  assert.equal(f.calls.length,0);
  await f.run();
  await assert.rejects(f.mergeCandidate(mergePolicy,{readToken:tokens.readToken,checksToken:modern(456),mergeToken:modern(567)+"\n"}),/Invalid GitHub credential/);
  assert.equal((await f.mergeCandidate()).status,"merged-and-observed");
  assert.deepEqual(f.mutations.map(x=>x.method),["POST","PATCH","PUT"]);
});
linuxTest("revocation accepts long stateless App token",async t=>{
  const f=fixture(t,{readToken:tokens.readToken,checksToken:"ghs_456_"+"x-y.z_".repeat(150),mergeToken});
  await f.run();
  assert.equal((await f.revoke()).status,"revoked-at-observation");
});


const graphSettings = () => ({data:{repository:{databaseId:target.repositoryId,nameWithOwner:target.repository,autoMergeAllowed:false,squashMergeAllowed:true}}});
test("read-only repository metadata may omit REST merge settings, but GraphQL settings are mandatory and identity-bound",()=>{
  const metadata={id:target.repositoryId,full_name:target.repository,owner:{type:"Organization"},private:false,archived:false};
  assert.doesNotThrow(()=>assertDisposableRepository(metadata,target));
  for(const change of [{allow_auto_merge:true},{allow_squash_merge:false},{private:true},{archived:true},{id:999}]){
    assert.throws(()=>assertDisposableRepository({...metadata,...change},target));
  }
  assert.doesNotThrow(()=>assertDisposableMergeSettings(graphSettings(),target));
  const bad=[{},null,{data:{repository:null}},{...graphSettings(),errors:[{message:"partial error"}]}];
  for(const patch of [{databaseId:999},{nameWithOwner:"acme/other"},{autoMergeAllowed:true},{squashMergeAllowed:false},{autoMergeAllowed:null},{squashMergeAllowed:undefined}]){
    const v=graphSettings();Object.assign(v.data.repository,patch);bad.push(v);
  }
  for(const input of bad)assert.throws(()=>assertDisposableMergeSettings(input,target));
});
linuxTest("read-only GraphQL preflight is shared and failed or partial responses never allow merge",async t=>{
  const f=fixture(t);f.data.headChecks=[ordinary()];await f.run();
  await observeDisposableGitHubRepository(target,tokens.readToken);
  const good=graphSettings();
  for(const settings of [{...good,errors:[{message:"denied"}]},{data:{repository:null}},{data:{repository:{...good.data.repository,autoMergeAllowed:true}}},{data:{repository:{...good.data.repository,squashMergeAllowed:undefined}}},{data:{repository:{...good.data.repository,databaseId:999}}}]){
    f.data.settings=settings;
    await assert.rejects(f.mergeCandidate());
    assert.equal(f.mutations.length,2);
  }
  f.data.settings=good;f.data.settingsStatus=403;
  await assert.rejects(f.mergeCandidate(),/HTTP 403/);
  assert.equal(f.mutations.length,2);
  f.data.settingsStatus=200;
  assert.equal((await f.mergeCandidate()).status,"merged-and-observed");
});

test("transport diagnostics redact raw causes and identify only allowed network codes",()=>{
  const err=githubTransportError("DELETE","/installation/token",new TypeError("credential-secret",{cause:Object.assign(new Error("private"),{code:"UND_ERR_SOCKET"})}));
  assert.match(err.message,/DELETE \/installation\/token transport failed \(UND_ERR_SOCKET\)/);
  assert.doesNotMatch(err.message,/credential-secret|private/);
  const other=githubTransportError("GET","/graphql",new Error("secret",{cause:{code:"secret"}}));
  assert.match(other.message,/NETWORK_ERROR/);
  assert.doesNotMatch(other.message,/secret/);
});
test("transport requests one connection per call and reports redacted network failure without retry",async t=>{
  const f=t.mock.method(globalThis,"fetch",async (_url,options)=>{
    assert.equal(options.headers.Connection,"close");
    throw new TypeError("secret",{cause:{code:"ECONNRESET"}});
  });
  await assert.rejects(observeDisposableGitHubRepository(target,tokens.readToken),/GET \/repos\/acme\/app transport failed \(ECONNRESET\)/);
  assert.equal(f.mock.callCount(),1);
});

linuxTest("explicit synthetic revision pin refuses changed merge before consumption or any check write",async t=>{
  const f=fixture(t);
  await assert.rejects(f.run(f.evidence,tokens,"9".repeat(40)),/Synthetic merge revision changed before eligibility consumption/);
  assert.deepEqual(f.mutations,[]);
  assert.deepEqual(readdirSync(f.root),[f.expected.requestId+".registered.json"]);
  assert.equal((await f.run(f.evidence,tokens,merge)).status,"published-at-observation");
});

linuxTest("reconciliation requires the exact independently selected durable claim and check ID before mutation",async t=>{
  const f=fixture(t);await f.run();
  const expected={checkId:1234,appId:policy.appId,head,externalId:f.mutations[0].body.external_id};
  for(const patch of [{checkId:999},{appId:999},{head:base},{externalId:"other"}]){
    await assert.rejects(f.revoke(merge,target,{...expected,...patch}),/Reconciliation/);
    assert.equal(f.mutations.length,2);
  }
  assert.equal((await f.revoke(merge,target,expected)).status,"revoked-at-observation");
  assert.deepEqual(f.mutations.map(x=>x.method),["POST","PATCH","PATCH"]);
  assert.equal(f.mutations[2].body.conclusion,"failure");
  assert.equal((await f.revoke(merge,target,expected)).status,"revoked-at-observation");
  assert.equal(f.mutations.length,3);
});
