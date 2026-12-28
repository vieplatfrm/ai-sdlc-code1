// The order reference shape (PBI #57, REQ-06, REQ-07, TH-01): 22 base64url characters.
const SHAPE = /^[A-Za-z0-9_-]{22}$/;

function isReference(text) {
  return typeof text === "string" && SHAPE.test(text);
}

module.exports = { isReference };
