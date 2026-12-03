// The catalog rules for the HTML pages and the JSON API (ADR-03, ADR-04).
// Results hold the shown fields only (TH-07).
const { formatPrice } = require("./price");
const { parsePage, parseProductId, isSlug } = require("./input");

const PLACEHOLDER = "/static/placeholder.svg";
// A relative path under /static/. No name starts with a dot (TH-03).
const IMAGE_PATH = /^\/static(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)+$/;

function notFound(message) {
  return { status: "not_found", message };
}

function listItem(row) {
  return {
    id: row.id,
    name: row.name,
    price: formatPrice(row.price_minor, row.currency),
    image: IMAGE_PATH.test(row.image_path) ? row.image_path : PLACEHOLDER,
  };
}

function productDetails(row) {
  return {
    ...listItem(row),
    description: row.description,
    categories: row.categories.map((category) => category.name),
  };
}

// pageSize: from the configuration (REQ-01).
function createCatalogService({ repository, pageSize }) {
  return {
    // page and category are the raw query values. Leave them undefined if absent.
    listProducts({ page, category } = {}) {
      const number = parsePage(page);
      if (number === undefined) return notFound("Page not found");

      const filtered = category !== undefined;
      // A bad slug matches no category. It does not reach the repository.
      const known = !filtered || isSlug(category);
      const total = known ? repository.countProducts({ category }) : 0;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      if (number > totalPages) return notFound("Page not found");

      const rows =
        total === 0
          ? []
          : repository.listProducts({
              category,
              limit: pageSize,
              offset: (number - 1) * pageSize,
            });
      const result = {
        status: "ok",
        page: number,
        totalPages,
        products: rows.map(listItem),
      };
      if (total === 0) {
        result.message = filtered
          ? "No products in this category"
          : "No products yet";
      }
      return result;
    },

    // id: the raw path value.
    getProduct(id) {
      const number = parseProductId(id);
      const row =
        number === undefined ? undefined : repository.findProduct(number);
      if (!row) return notFound("Product not found");
      return { status: "ok", product: productDetails(row) };
    },

    listCategories() {
      return repository
        .listCategories()
        .map(({ slug, name }) => ({ slug, name }));
    },
  };
}

module.exports = { createCatalogService };
