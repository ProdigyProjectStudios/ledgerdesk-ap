// Tests for the server-side AI conversation layer.
//
// These run without a model credential: the evidence tools are exercised directly
// against the committed sample, so the deterministic half of every answer is
// covered by CI. The model call itself is verified live by /ledgerdesk-api/probe.
import test from "node:test";
import assert from "node:assert/strict";
import { openEvidence } from "../server/dataset.mjs";
import { runTool, clientPayload, toolNames, TOOL_SPECS } from "../server/evidence.mjs";

test("the evidence index opens from the committed sample", async () => {
  const evidence = await openEvidence();
  assert.equal(evidence.mode, "sample");
  assert.ok(evidence.summary.messages > 0, "sample must contain messages");
  assert.ok(evidence.index.byId, "index must be addressable by message id");
});

test("every advertised tool has a spec and runs", async () => {
  const evidence = await openEvidence();
  const names = toolNames();
  assert.equal(names.length, TOOL_SPECS.length);
  for (const name of names) {
    const spec = TOOL_SPECS.find((s) => s.function.name === name);
    assert.ok(spec, `${name} must have a tool spec`);
    const args = {};
    if (name === "find_invoice_evidence") args.reference = "INV00394331";
    if (name === "vendor_chase_history") args.vendor = evidence.index.groups[0]?.vendor;
    if (name === "search_evidence") args.query = "final notice";
    const call = runTool(evidence.index, name, args);
    assert.equal(call.tool, name);
    assert.ok(Array.isArray(call.result.rows));
    assert.ok(call.result.title, `${name} must return a title`);
    assert.ok(call.digest.rows.length <= 6, `${name} digest must stay bounded`);
  }
});

test("tool output is passed to the browser verbatim", async () => {
  const evidence = await openEvidence();
  const call = runTool(evidence.index, "inbox_breakdown", {});
  const payload = clientPayload(call);
  assert.equal(payload.title, call.result.title);
  assert.equal(payload.body, call.result.body);
  assert.equal(payload.total, call.result.total);
  assert.equal(payload.rows.length, call.result.rows.length);
});

test("source chips only reference ids the evidence drawer accepts", async () => {
  const evidence = await openEvidence();
  for (const name of toolNames()) {
    const args = {};
    if (name === "find_invoice_evidence") args.reference = "INV00394331";
    if (name === "vendor_chase_history") args.vendor = evidence.index.groups[0]?.vendor;
    if (name === "search_evidence") args.query = "overdue";
    const call = runTool(evidence.index, name, args);
    for (const source of call.sources) {
      const known = Boolean(evidence.index.byId[source.id] || evidence.index.db.docs[source.id]);
      assert.ok(known, `${name} returned an unopenable source id: ${source.id}`);
    }
  }
});

test("an unknown tool is refused instead of guessed", async () => {
  const evidence = await openEvidence();
  assert.throws(() => runTool(evidence.index, "send_email", {}), /Unknown evidence tool/);
});
