import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { answer, createIndex, matchState } from "../dist/agent.mjs";
const sample = JSON.parse(
  fs.readFileSync(new URL("../dist/sample.json", import.meta.url)),
);
const index = createIndex(sample);
test("separates independent source evidence from a chase without a reference", () => {
  const trace = answer(index, "Trace invoice INV-1042");
  assert.match(trace.body, /420\.00/);
  assert.equal(trace.trail.length, 2);
  assert.match(
    answer(index, "What was its due date?", trace.context).body,
    /2026-09-07/,
  );
  assert.equal(matchState(index.byId.msg_demo004), "No reference");
  assert.equal(
    answer(index, "Which vendors sent final notices?").rows[0].vendor,
    "Harbour Power",
  );
});
test("aggregates first, applies vendor, stage, date and reconciled filters", () => {
  assert.equal(answer(index, "Which chases have a located invoice?").total, 2);
  assert.equal(
    answer(index, "Which chases are missing invoice evidence?").total,
    1,
  );
  assert.equal(answer(index, "Invoices before September 1").total, 1);
  assert.equal(
    answer(index, "Show payment chase history for Northline Office").total,
    2,
  );
  assert.equal(
    answer(index, "Which attachments are missing?").rows[0].id,
    "fil_demo002",
  );
  assert.equal(answer(index, "Trace invoice INV-9999").rows.length, 0);
});
test("raw source lookup follows the exact file ID", () => {
  const r = answer(index, "Open fil_demo001");
  assert.equal(r.open, "fil_demo001");
  assert.equal(r.rows[0].id, "msg_demo001");
});
const path = new URL("../dist/corpus.json.gz", import.meta.url);
test(
  "full index reconciles every source, attachment, citation and score",
  { skip: !fs.existsSync(path) },
  () => {
    const db = JSON.parse(gunzipSync(fs.readFileSync(path))),
      idx = createIndex(db);
    assert.equal(new Set(db.messages.map((m) => m.id)).size, 5705);
    assert.equal(Object.keys(db.docs).length, 9903);
    assert.equal(idx.docs.filter((d) => d.status === "missing").length, 1349);
    assert.ok(idx.docs.some((d) => d.invoices?.length > 1));
    assert.equal(db.eval.length, 60);
    assert.equal(db.fieldsEval.n, 90);
    for (const m of db.messages) {
      for (const f of m.files) assert.equal(db.docs[f].m, m.id);
      for (const x of m.matches || [])
        if (x.state === "Located") {
          assert.equal(idx.byId[x.m].vendor, m.vendor);
          if (x.f) assert.equal(db.docs[x.f].m, x.m);
        }
    }
    const a = answer(idx, "Trace invoice INV00394331");
    assert.match(a.body, /350\.00/);
    assert.ok(a.trail.length >= 2);
    assert.equal(matchState(idx.byId.msg_2qugsxjo), "No reference");
    assert.equal(
      answer(idx, "How accurate are the classifications?").kind,
      "quality",
    );
  },
);
