// One error handler for the app. It logs the error and sends a generic page
// with no stack trace and no internal data (TH-07), in UTF-8 (TH-10).

function page(title) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body><h1>${title}</h1></body>
</html>
`;
}

function errorHandler(logger = console) {
  // Express finds error handlers by their 4 arguments.
  // eslint-disable-next-line no-unused-vars
  return function handleError(err, req, res, next) {
    const clientError =
      Number.isInteger(err.status) && err.status >= 400 && err.status < 500;
    const status = clientError ? err.status : 500;
    if (!clientError) {
      logger.error("Unexpected error", err);
    }
    const title = clientError ? "Bad request" : "Something went wrong";
    res.status(status).type("text/html; charset=utf-8").send(page(title));
  };
}

module.exports = { errorHandler };
