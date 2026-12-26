// The check of the delivery details that the shopper gives (PBI #55, REQ-04, REQ-05).
// A result is { delivery } or { errors }. errors has one message for each bad field.

const MAX_LENGTH = 100;

const LABELS = {
  fullName: "full name",
  street: "street",
  city: "city",
  postalCode: "postal code",
  country: "country",
};

const FIELDS = Object.keys(LABELS);

// SQLite length() counts characters, so count characters and not UTF-16 units.
function checkField(field, value) {
  if (typeof value !== "string")
    return { error: `Enter your ${LABELS[field]}` };
  const text = value.trim();
  if (text === "") return { error: `Enter your ${LABELS[field]}` };
  if ([...text].length > MAX_LENGTH) {
    return {
      error: `Use ${MAX_LENGTH} characters or fewer for ${LABELS[field]}`,
    };
  }
  return { text };
}

function parseDelivery(body) {
  const source =
    body !== null && typeof body === "object" && !Array.isArray(body)
      ? body
      : {};
  const delivery = {};
  const errors = {};
  for (const field of FIELDS) {
    const own = Object.hasOwn(source, field) ? source[field] : undefined;
    const { text, error } = checkField(field, own);
    if (error) errors[field] = error;
    else delivery[field] = text;
  }
  return Object.keys(errors).length > 0 ? { errors } : { delivery };
}

module.exports = { FIELDS, MAX_LENGTH, parseDelivery };
