// A worker for the race test (PBI #55, T-09). It has its own connection.
const { parentPort, workerData } = require("node:worker_threads");
const { openDatabase } = require("../../src/db/open");
const { placeOrder } = require("../../src/checkout/orders");

const DELIVERY = {
  fullName: "Ann Lee",
  street: "1 Made-up Road",
  city: "Nowhere",
  postalCode: "00000",
  country: "Utopia",
};

const db = openDatabase(workerData.file);
const results = workerData.jobs.map((job) =>
  placeOrder(db, { ...job, delivery: DELIVERY }),
);
db.close();
parentPort.postMessage(results.map((r) => r.status));
