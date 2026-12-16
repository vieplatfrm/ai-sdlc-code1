# ai-sdlc-code1

ShopLite: a small ecommerce API built through the agentic SDLC harness.

## Deploy to the demo host

The `demo` host runs rootless Podman 4.9 with a Compose provider. The proxy uses ports 8080 and 8443 by default.
Run each command as the deploy user, in a session of that user (`systemctl --user` must work). No command needs `sudo`.

1. Check out the merged `develop` branch. The work tree must have no changes.
2. Optional: write host values in `~/.config/shoplite/demo.env`, for example `SITE_ADDRESS=localhost`.
3. Run `sh src/deploy/deploy.sh`. It starts `podman.socket`, builds the images, starts 3 services and seeds an empty catalog.
4. Run `node src/deploy/smoke.js`. It must print 5 `PASS` lines and exit 0.
5. Open `https://localhost:8443/foundation`. Use your `SITE_ADDRESS` and `HTTPS_PORT` if you changed them.

To run `podman compose` yourself, give it an empty `DOCKER_CONFIG` as `deploy.sh` does:

```sh
DOCKER_CONFIG=$(mktemp -d) SHOPLITE_COMMIT=$(git rev-parse --short HEAD) \
  podman compose -p shoplite -f src/deploy/compose.yaml ps
```

Add `--env-file ~/.config/shoplite/demo.env` after the Compose file if the host file exists.
A reboot of the host does not start the services again. Run the deploy command again.

### Move the proxy ports

Do this when another service holds port 8080 or 8443.

1. Select 2 free ports from 1024 up. Rootless Podman cannot publish a lower port. Do not use 3000.
2. Write them in `~/.config/shoplite/demo.env`:

   ```
   HTTP_PORT=9080
   HTTPS_PORT=9443
   ```

3. Deploy and run the smoke command as above. Both read the file.

A `HTTP_PORT` or `HTTPS_PORT` value in the shell replaces the value in the file.

### Cut over from Docker

Do this one time, before the first Podman deploy, on a host that ran ShopLite on Docker (plan Q5).
Podman does not read the Docker volumes. The first Podman deploy seeds a new catalog.
Products and backups from Docker do not move.

1. Stop the Docker project. Do not add `-v`: the Docker volumes must stay for a rollback.

   ```sh
   docker stop $(docker ps -q --filter label=com.docker.compose.project=shoplite)
   ```

2. Check that `HTTP_PORT` and `HTTPS_PORT` in `~/.config/shoplite/demo.env` are free and 1024 or more.
3. Deploy and run the smoke command as above.

Before a rollback to a commit that deploys with Docker, stop the Podman project.

### End-to-end tests

Run them on the host, as the deploy user, with no `sudo`. They deploy the checked-out commit several times and use the host file and its ports.

1. Install `gitleaks` to run the secret scan (TC-64).
2. Run `SHOPLITE_E2E=1 npm run test:deploy`.
3. Deploy again after the run. The tests stop services of the `shoplite` project.

### Port check from another host

This is part 2 of TC-56 (REQ-08). TC-56 is not a pass without it. It needs Node 22 and this repo, but no Podman, no deploy and no host file.

1. On a host that is not the `demo` host, run:

   ```
   SHOPLITE_HOST=<demo address> HTTP_PORT=<HTTP port> HTTPS_PORT=<HTTPS port> node tests/deploy/remote-ports.js
   ```

2. Always give the 2 ports, also when they are 80 and 443. The check has no default ports.
3. It must print 3 `PASS` lines and exit 0: the 2 proxy ports accept, and port 3000 is refused.

A `timeout` result often means that a firewall drops the connection. On port 3000 this is a failure too.
