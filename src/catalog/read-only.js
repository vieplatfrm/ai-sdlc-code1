// Express uses the GET handler for HEAD also. All other methods get 405 (TH-08).
// refuse: sends the body of the 405 answer.
function readOnly(router, path, handler, refuse) {
  router
    .route(path)
    .get(handler)
    .all((req, res) => {
      res.set("Allow", "GET, HEAD");
      refuse(res.status(405));
    });
}

module.exports = { readOnly };
