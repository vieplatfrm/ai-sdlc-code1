# ai-sdlc-code1

ShopLite: a small ecommerce API built through the agentic SDLC harness.

## Deploy to the demo host

The `demo` host runs Docker with Compose. Ports 80 and 443 must be free.

1. Check out the merged `develop` branch. The work tree must have no changes.
2. Optional: write host values in `~/.config/shoplite/demo.env`, for example `SITE_ADDRESS=demo.example.org`.
3. Run `sh src/deploy/deploy.sh`. It builds the images, starts 3 services and seeds an empty catalog.
4. Run `node src/deploy/smoke.js`. It must print 5 `PASS` lines and exit 0.
5. Open `https://<SITE_ADDRESS>/foundation`.

Run the end-to-end tests on the host: `SHOPLITE_E2E=1 npm run test:deploy`.
They deploy the checked-out commit. Install `gitleaks` to run the secret scan (TC-64).
To test port 3000 from another host, set `SHOPLITE_HOST=<demo address>`.
