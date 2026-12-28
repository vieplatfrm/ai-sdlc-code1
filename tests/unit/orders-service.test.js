// The order view service (PBI #57, T-03): TC-01, TC-12, TC-13 to TC-16, TC-20, TC-25.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { openDatabase } = require("../../src/db/open");
const { viewOrder, PAYMENT_STATES } = require("../../src/orders/service");

const REF = "AAAAAAAAAAAAAAAAAAAAAA";
const OTHER = "BBBBBBBBBBBBBBBBBBBBBB";

function order(state = "unpaid") {
  return {
    reference: REF,
    totalMinor: 1900,
    currency: "EUR",
    paymentState: state,
    lines: [{ name: "Mug", unitMinor: 950, quantity: 2, lineMinor: 1900 }],
  };
}

function stub(result) {
  const calls = [];
  const readOrder = (db, reference) => {
    calls.push(reference);
    if (result instanceof Error) throw result;
    return result;
  };
  return { readOrder, calls };
}

test("TC-01: an existing order gives 200 with the order", () => {
  const { readOrder } = stub(order());
  const result = viewOrder({ db: {}, readOrder }, { reference: REF });
  assert.deepEqual(result, { status: 200, order: order() });
});

test("TC-12: the total is the stored total", () => {
  const { readOrder } = stub(order());
  assert.equal(
    viewOrder({ db: {}, readOrder }, { reference: REF }).order.totalMinor,
    1900,
  );
});

for (const state of ["unpaid", "paid", "failed"]) {
  test(`TC-13..15: state ${state} gives 200`, () => {
    const { readOrder } = stub(order(state));
    const result = viewOrder({ db: {}, readOrder }, { reference: REF });
    assert.equal(result.status, 200);
    assert.equal(result.order.paymentState, state);
  });
}

test("TC-16: an unknown payment state gives 503 with no order data", () => {
  const { readOrder } = stub(order("refunded"));
  assert.deepEqual(viewOrder({ db: {}, readOrder }, { reference: REF }), {
    status: 503,
  });
});

test("TC-17: PAYMENT_STATES matches the CHECK of the schema", () => {
  const db = openDatabase(":memory:");
  const sql = db
    .prepare("SELECT sql FROM sqlite_master WHERE name = 'orders'")
    .get().sql;
  const listed = /payment_state IN \(([^)]*)\)/.exec(sql)[1];
  const fromCheck = listed.split(",").map((s) => s.trim().replace(/'/g, ""));
  assert.deepEqual([...PAYMENT_STATES].sort(), fromCheck.sort());
});

test("TC-24: no row gives 404", () => {
  const { readOrder } = stub(null);
  assert.deepEqual(viewOrder({ db: {}, readOrder }, { reference: REF }), {
    status: 404,
  });
});

test("TC-25: a bad shape gives 404 with 0 repository calls", () => {
  const { readOrder, calls } = stub(order());
  for (const reference of ["abc", "", "a".repeat(200), undefined, `${REF}\n`]) {
    assert.deepEqual(viewOrder({ db: {}, readOrder }, { reference }), {
      status: 404,
    });
  }
  assert.equal(calls.length, 0);
});

test("TC-20: two requests read the repository two times", () => {
  const { readOrder, calls } = stub(order());
  viewOrder({ db: {}, readOrder }, { reference: REF });
  viewOrder({ db: {}, readOrder }, { reference: OTHER });
  assert.equal(calls.length, 2);
});

test("TC-44: a database error gives 503 and the log has no reference", () => {
  const { readOrder } = stub(new Error(`boom ${REF}`));
  const logged = [];
  const result = viewOrder(
    { db: {}, readOrder, log: (...args) => logged.push(args.join(" ")) },
    { reference: REF },
  );
  assert.deepEqual(result, { status: 503 });
  assert.equal(logged.length, 1);
  assert.ok(!logged[0].includes(REF));
});

test("the service has no HTTP code", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../../src/orders/service.js"),
    "utf8",
  );
  assert.ok(!/express|res\.|req\./.test(source));
});
