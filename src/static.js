// The files of src/public at /static: the style sheet and the placeholder image.
const path = require("node:path");
const express = require("express");

function staticFiles() {
  return express.static(path.join(__dirname, "public"), {
    index: false,
    redirect: false,
    // Express adds no charset to an SVG file (TH-10).
    setHeaders(res, file) {
      if (file.endsWith(".svg")) {
        res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
      }
    },
  });
}

module.exports = { staticFiles };
