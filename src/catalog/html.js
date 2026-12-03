// The `html` template tag. It escapes every value for HTML (TH-02).
// Only the result of another `html` template goes in as markup.

const ENTITIES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

class Html {
  constructor(text) {
    this.text = text;
  }

  toString() {
    return this.text;
  }
}

// undefined, null and false give no text, so that a part can be optional.
function render(value) {
  if (value instanceof Html) return value.text;
  if (Array.isArray(value)) return value.map(render).join("");
  if (value === undefined || value === null || value === false) return "";
  return String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

// Put quotes around each attribute value in the template.
function html(strings, ...values) {
  return new Html(
    strings.reduce((out, part, i) => out + render(values[i - 1]) + part),
  );
}

module.exports = { html };
