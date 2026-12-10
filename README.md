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

To test port 3000 from another host, set `SHOPLITE_HOST=<demo address>`.
