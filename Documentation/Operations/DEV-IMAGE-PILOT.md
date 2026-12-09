# Dibs dev image pilot

Use this path to compare an ARM64 image pulled from GHCR with the existing source deployment to `dev.dibs.fit`. The dev Compose service keeps its current data bind, configuration, and networks. Production continues to use the typed confirmation in `deploy.sh`.

## Build and publish

1. With `Dibs CI` and `Dibs mock smoke` green on the `master` commit, run the **Dibs ARM64 release image** workflow on `master`. It checks both run results for the exact commit, builds on native ARM64, and starts the image with a disposable database and container networking disabled. The image must serve a healthy app and a bundle whose bytes match the image.
2. Copy the complete `ghcr.io/pierswingfield/sweatassistant-app@sha256:…` reference from the run summary. A new package can be private. If Oracle cannot pull it, arrange read-only package access for its existing Docker login before retrying. Keep registry credentials outside the repo.

## Deploy to dev

From a checkout for the release, run `./deploy-dev-image.sh --print IMAGE@sha256:DIGEST` to check the target. Run `./deploy-dev-image.sh IMAGE@sha256:DIGEST` to deploy. Use the full GHCR reference for `IMAGE@sha256:DIGEST`. Let an active `deploy.sh` dev operation finish before starting the pilot.

The command checks the running container's Compose project and SQLite mount, reports disk headroom, pulls the ARM64 image, tags the prior image, and takes a WAL-safe SQLite backup with an integrity check. It then recreates only the dev service and checks the image ID, Node version, health, served bundle, and public health status. Complete the real Chrome dev smoke and record the release in [Current operations](CURRENT.md).

## Roll back and measure

- Run `./deploy-dev-image.sh --rollback RECEIPT` using the receipt printed by the deploy to reapply the previous image. If the candidate fails verification during deployment, the command tries this image rollback immediately. A failed deploy exits nonzero even if rollback succeeds.
- Each receipt is under `~/services/sweatassistant-dev/.image-deploy/` on Oracle and includes the SQLite snapshot and the prior image's Node version. Use image rollback for the initial pilot with schema-compatible revisions. A database restore is a separate recovery action because later writes can be lost.
- Compare a source-only release and a lockfile change. Record GitHub build time, Oracle pull time, recreate time, and verification time. Compare those with the corresponding `deploy.sh` runs before expanding to other environments.
