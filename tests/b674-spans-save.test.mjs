/**
 * B674. A save that omits pastFinalReport.spans after spans were stored is refused.
 * An explicit empty array clears them.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { guardPastFinalSpansSave, prepareIncomingSave } from "../lib/text-status.mjs";

describe("B674 pastFinalReport.spans save guard", () => {
  it("refuses a save that drops the spans key", () => {
    const stored = {
      draftText: "Hello",
      pastFinalReport: {
        usage: [],
        leaks: [],
        senseLine: "",
        spans: [{ start: 0, end: 5, origin: "inserted", shortForm: "Letter A", reviewId: "r", versionId: "v" }],
      },
    };
    const omitted = {
      draftText: "Hello",
      pastFinalReport: { usage: [], leaks: [], senseLine: "" },
    };
    const guard = guardPastFinalSpansSave(stored, omitted);
    assert.equal(guard.ok, false);
    assert.equal(guard.error, "spans_omitted");

    const prepared = prepareIncomingSave(stored, omitted, []);
    assert.equal(prepared.ok, false);
    assert.equal(prepared.error, "spans_omitted");
  });

  it("accepts an explicit empty array that clears spans", () => {
    const stored = {
      draftText: "Hello",
      pastFinalReport: {
        usage: [],
        leaks: [],
        senseLine: "",
        spans: [{ start: 0, end: 5, origin: "inserted", shortForm: "Letter A", reviewId: "r", versionId: "v" }],
      },
    };
    const cleared = {
      draftText: "Hello",
      pastFinalReport: { usage: [], leaks: [], senseLine: "", spans: [] },
    };
    const guard = guardPastFinalSpansSave(stored, cleared);
    assert.equal(guard.ok, true);
    const prepared = prepareIncomingSave(stored, cleared, []);
    assert.equal(prepared.ok, true);
    assert.deepEqual(prepared.state.pastFinalReport.spans, []);
  });

  it("allows the first save that introduces spans when none were stored", () => {
    const stored = {
      draftText: "Hello",
      pastFinalReport: { usage: [], leaks: [], senseLine: "" },
    };
    const incoming = {
      draftText: "Hello",
      pastFinalReport: {
        usage: [],
        leaks: [],
        senseLine: "",
        spans: [{ start: 0, end: 5, origin: "carried", shortForm: "Letter A", reviewId: "r", versionId: "v" }],
      },
    };
    assert.equal(guardPastFinalSpansSave(stored, incoming).ok, true);
    assert.equal(prepareIncomingSave(stored, incoming, []).ok, true);
  });
});
