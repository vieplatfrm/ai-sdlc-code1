// The order reference (PBI #55, REQ-07, TH-05): 128 random bits as 22 characters.
const crypto = require("node:crypto");

function newReference() {
  return crypto.randomBytes(16).toString("base64url");
}

module.exports = { newReference };
