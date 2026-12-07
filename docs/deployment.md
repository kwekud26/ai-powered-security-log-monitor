# Deploy SentinelWatch

## Public demonstration

Open [SentinelWatch on Render](https://sentinelwatch-demo.onrender.com/) in a private browser window. Choose **Guided demo** from **Executive Overview**, or use the [five-minute walkthrough](../README.md#five-minute-demonstration). The public workspace requires no sign-in, installation, or API key. Use fictional notes, analyst names, and report titles.

The public service uses the same-origin Docker image and the synthetic-only profile declared in [render.yaml](../render.yaml). It requires no database, persistent disk, or application credentials. The [public health endpoint](https://sentinelwatch-demo.onrender.com/api/health) reports the running version and demo mode.

### Render Free limits

Render Free suspends the service after 15 minutes without inbound traffic. Render estimates about one minute to start it again and can display a loading page in the meantime. Open the app before a scheduled demo and wait for the dashboard. The single instance uses ephemeral storage, and a restart or spin-down clears in-memory browser sessions. Download any reports you want to keep. The workspace receives 750 free instance hours per calendar month, and bandwidth and build minutes count toward Render's usage limits. [Render Free documentation](https://render.com/docs/free)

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

## Verify a new deployment

Check the Render deploy's source branch and commit against the intended release. Open the public application in a clean, signed-out browser. Check the health endpoint for the expected version, `public_demo: true`, and `data_mode: synthetic`. Walk through the navigation and guide, generate PDF, Word, CSV, and JSON exports, and compare two private browser sessions to confirm isolation. Keep the web service on the Free plan.
