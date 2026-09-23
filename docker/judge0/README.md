# Judge0 CE

Judge0 executes and grades `CODE` quiz questions. The repository pins Judge0 CE
1.13.1 and exposes its API on `127.0.0.1:2358`.

## First-time setup

Create the untracked runtime configuration:

```powershell
Copy-Item docker/judge0/judge0.conf.example docker/judge0/judge0.conf
```

Replace `REDIS_PASSWORD` and `POSTGRES_PASSWORD` with two different random
values. Never commit `judge0.conf`.

Start Judge0:

```powershell
docker compose --env-file .env -f docker/docker-compose.yml up -d judge0-db judge0-redis
docker compose --env-file .env -f docker/docker-compose.yml up -d judge0-server judge0-worker
```

Verify the API and worker:

```powershell
npm run smoke:judge0
```

When the LMS API runs directly on the same host, use:

```env
JUDGE0_URL="http://localhost:2358"
```

When the LMS API is containerized in the same `lms_network`, use:

```env
JUDGE0_URL="http://judge0-server:2358"
```

Do not configure the browser or the Next.js application to call Judge0
directly. Code submissions must pass through the LMS API so authentication,
quiz limits, and hidden test cases remain server-side.

## Deployment requirements

Judge0 requires privileged Linux containers for its sandbox. Deploy it only on
a dedicated Linux host that supports this mode. The public port is loopback-only
by default; keep it private and let the LMS API communicate with it locally or
through a protected internal network.

Judge0 CE 1.13.1 recommends Ubuntu 22.04 with cgroup v1. Append
`systemd.unified_cgroup_hierarchy=0` to `GRUB_CMDLINE_LINUX` in
`/etc/default/grub`, then run `sudo update-grub` and reboot before starting the
containers.

Docker Desktop on Windows can expose the API but cannot reliably provide the
isolate sandbox required by the worker. A failed `npm run smoke:judge0` with an
`Internal Error` mentioning `/box` means Judge0 must be moved to the supported
Linux deployment host; an API-only `/languages/` check is not sufficient.
