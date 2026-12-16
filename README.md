# ai-sdlc-code1

ShopLite: a small ecommerce API built through the agentic SDLC harness.

## Deploy to the demo host

The `demo` host runs Docker with Compose. The proxy uses ports 80 and 443 by default.

1. Check out the merged `develop` branch. The work tree must have no changes.
2. Optional: write host values in `~/.config/shoplite/demo.env`, for example `SITE_ADDRESS=demo.example.org`.
3. Run `sh src/deploy/deploy.sh`. It builds the images, starts 3 services and seeds an empty catalog.
4. Run `node src/deploy/smoke.js`. It must print 5 `PASS` lines and exit 0.
5. Open `https://<SITE_ADDRESS>/foundation`. If you moved the HTTPS port, add `:<HTTPS_PORT>` to the host name.

### Move the proxy ports

Do this when another service holds port 80 or 443.

1. Select 2 free ports. Do not use 3000. Do not use 80 as `HTTPS_PORT`.
2. Write them in `~/.config/shoplite/demo.env`:

   ```
   HTTP_PORT=8080
   HTTPS_PORT=8443
   ```

3. Deploy and run the smoke command as above. Both read the file.

Move the ports only with `SITE_ADDRESS=localhost`. A public host name needs 80 and 443 for a trusted certificate.
A `HTTP_PORT` or `HTTPS_PORT` value in the shell replaces the value in the file.

### End-to-end tests

Run them on the host. They deploy the checked-out commit and use the host file and its ports.

1. Install `gitleaks` to run the secret scan (TC-64).
2. Run `sudo -v`. TC-57 kills the app process with `sudo`.
3. Run `SHOPLITE_E2E=1 npm run test:deploy`.

### Port check from another host

This is part 2 of TC-56 (REQ-08). TC-56 is not a pass without it. It needs Node 22 and this repo, but no Docker, no deploy and no host file.

1. On a host that is not the `demo` host, run:

   ```
   SHOPLITE_HOST=<demo address> HTTP_PORT=<HTTP port> HTTPS_PORT=<HTTPS port> node tests/deploy/remote-ports.js
   ```

2. Always give the 2 ports, also when they are 80 and 443. The check has no default ports.
3. It must print 3 `PASS` lines and exit 0: the 2 proxy ports accept, and port 3000 is refused.

A `timeout` result often means that a firewall drops the connection. On port 3000 this is a failure too.
