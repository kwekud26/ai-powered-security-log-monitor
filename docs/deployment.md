# Deploy SentinelWatch

## Local release build

Build the frontend with Node 24 and `npm ci --ignore-scripts` followed by `npm run build` from `frontend/`. Install `requirements-web.txt` with Python 3.11 or later. From the repository root, run `python -m sentinelwatch`, then visit [the local app](http://127.0.0.1:8000). Alternatively run `docker compose up --build` from the repository root.

| Variable | Usage |
| --- | --- |
| SENTINELWATCH_PUBLIC_DEMO | Set to 1 to label the web app as a public synthetic demo. The web API uses synthetic input in both modes. |
| SENTINELWATCH_SECURE_COOKIE | Set to 1 behind an HTTPS production endpoint. |
| SENTINELWATCH_HOST | Loopback by default. The container binds to all interfaces inside the container. |
| PORT | API port, 8000 by default. The hosting provider can set it. |
| SENTINELWATCH_PORT | Optional Compose host port override. |
| OPENAI_API_KEY | Optional and CLI-only. The public web process does not need it. |

## Hosting evaluation

Pricing and constraints were reviewed on December 7, 2026.

| Provider | Consideration |
| --- | --- |
| Render Free Web Service | Runs the same-origin Docker image. The free plan has 0.1 CPU and 512 MB RAM, suspends after 15 idle minutes, and provides 750 free instance hours per workspace each month. Cold starts and bandwidth limits apply. [Free plan](https://render.com/docs/free) · [Compute plans](https://render.com/docs/compute-plans) |
| Vercel Hobby | Free for personal, non-commercial projects. The React build fits static hosting, while a function-based Python deployment would need a different session-store design. [Hobby plan](https://vercel.com/docs/plans/hobby) |
| Cloudflare Pages Free | Static builds are an option for React. Pages Functions use the Workers runtime. Serving the existing FastAPI and SQLite process would require a separate service or architectural changes. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) |

Render Free is the proposed host. The Blueprint declares the free plan, HTTPS cookies, and the synthetic-only profile. It requires no database, disk, or API credential at runtime. After the feature branch is approved and merged, sign in to Render, connect only the existing GitHub repository, and create the Blueprint service from main. Confirm the instance plan is Free and leave paid options disabled. Verify the provided URL in a signed-out browser, including the health endpoint, all navigation destinations, and all four export formats, before adding a live-demo badge.

Sessions expire or reset when the host restarts or sleeps. The single-instance deployment is intended for demonstrations.
