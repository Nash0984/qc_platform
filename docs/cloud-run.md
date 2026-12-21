---
description: "A plan for running qc-platform on Google Cloud Run: what it costs, the scheduler problem, the settings to add, the order of steps, and the two steps only the owner can take. Nothing in this plan has been done."
---

# Running on Cloud Run

qc-platform does not run on Cloud Run today. This page is a plan for review. No Google Cloud project, billing account, service or DNS record exists for it yet.

{% hint style="warning" %}
Nothing here has been run. The prices and limits come from Google's own pages, read on December 12, 2026. They can change with 30 days' notice. Check each one again before you rely on it.
{% endhint %}

## Why Cloud Run

- It runs the `Dockerfile` in this repository as it is. The image built without errors on Railway on December 12, 2026, so the build is known to work. Its start was not tested with real settings.
- Google's free tier has no end date. A billing account (with a card) is still required to use it.
- The database stays on Neon. Nothing about the database changes.

## Words used on this page

- **vCPU:** one virtual processor. Cloud Run bills by the second for each one.
- **Request-based billing:** Cloud Run gives an instance its processor only while it handles a request, and shuts it down when idle. This is the default.
- **Instance-based billing:** the instance keeps its processor the whole time it runs, so timers keep working.
- **Tier 1:** Google's lowest price group for regions. The free tier is priced at Tier 1.
- **Time to live (TTL):** how long other computers keep an old DNS answer before they ask again.
- **Break-glass expiry:** the timer that ends emergency access after its set time.

## The scheduler decides the cost

The server runs its security timers inside the process. `server/background.ts` and `server/app.ts` start them when `QCP_SCHEDULER=1`. They include break-glass expiry, the inactive account watch (every 5 minutes) and scheduled extract loads. In production the server logs a warning if no server runs them.

Cloud Run's default setting, billing per request, gives the CPU to an instance only while it handles a request, and scales to zero when idle. Timers would stop. So the free request-based tier cannot run this server's scheduler.

| Option                                    | What it takes                                                                                                                             | Cost                                                                                                                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. One always-on instance                 | Instance-based billing, minimum instances 1, maximum instances 1                                                                          | About $47 a month at 1 vCPU and 1 GiB, after the free tier (see below)                                                                                                    |
| B. Scale to zero plus Cloud Scheduler     | A new endpoint that runs the timers' work when called, then a Cloud Scheduler job every 5 minutes. This is a code change and is not built | Near $0 inside the free tier. Cloud Scheduler's own free allowance is not checked                                                                                         |
| C. A small Compute Engine virtual machine | Run the same image on one `e2-micro` machine. Google's free tier names one in `us-west1`, `us-central1` or `us-east1`                     | About $3.65 a month for the IPv4 address, from a third-party read of Google's pricing. It has 1 GB of memory, which is likely too little for letter PDFs and scanned mail |

How the $47 is worked out, from the Cloud Run price list (Tier 1 regions, instance-based billing), checked again on December 12, 2026:

- A 730-hour month has 2,628,000 seconds.
- CPU: 2,628,000 seconds at $0.000018 per vCPU-second is about $47.30.
- Memory: 1 GiB for 2,628,000 seconds at $0.000002 per GiB-second is about $5.26.
- The free tier takes off $4.32 for CPU and $0.90 for memory.
- The total is about $47.34 a month.

The Google AI Ultra plan gives monthly Google Cloud credit of $40 (5x) or $100 (20x). The 5x credit would not cover option A. The 20x credit would. The credit applies only after you claim it in Google AI Studio with the plan's Gmail account. You save nothing until you claim the credit, and each grant lasts 12 months.

Recommendation: option A if you claim the 20x credit. Otherwise option B, which needs one new endpoint and its tests. See the [scheduler design](SCHEDULER_DESIGN.md). Pick one before step 1.

## What the repository needs

Nothing for option A. The image sets `HOST=0.0.0.0`, `NODE_ENV=production` and the paths for Chromium and Tesseract. Cloud Run sets `PORT`, and the server reads it.

Cloud Run has no pre-deploy step like Railway's `preDeployCommand`. Migrations run as a separate Cloud Run job (step 5).

## Settings the server reads

Names only. Never put a value in a file in this repository. Keep each value in Google Secret Manager and give the service access to it. `docs/railway.md` lists every setting the server reads. The service needs at least these:

| Name                  | Where the value comes from                                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `QCP_STATE`           | The jurisdiction folder the server runs. The same value the current host holds                                                                                                                   |
| `BASE_URL`            | `https://qc.appliedpolicysystems.com` once the address works. Until then, the Cloud Run address                                                                                                  |
| `DATABASE_URL`        | The pooled Neon address for project `qc-platform` (`holy-grass-96741258`). Its host ends in `-pooler`                                                                                            |
| `DATABASE_URL_DIRECT` | The direct Neon address for the same project, used by the migration job only                                                                                                                     |
| `QCP_DATA_KEY`        | The same key the database already uses. A new key cannot read data the old key encrypted                                                                                                         |
| `REDIRECT_HOSTS`      | The same value the current host holds                                                                                                                                                            |
| `DB_LOGIN_PASSWORD`   | Only for `npm run db:login`. Set it on the job, not the service                                                                                                                                  |
| `QCP_SCHEDULER`       | `1` on at least one running service, for options A and C. Each timer takes a short lease in the database (`server/background.ts`), so the old host and Cloud Run can both run it during the move |

## Order of steps

1. Owner only: sign in to Google Cloud with the Gmail account that holds the Google AI plan. Create a project and a billing account. Claim the monthly credit in Google AI Studio. Set a budget alert at $1. An alert warns and does not stop spending.
2. Pick the region. `us-east1` is closest to Neon's `us-east-1`. Google's pricing page lists `us-east1` as a Tier 1 region, which is what the free tier needs.
3. Store the settings in Secret Manager. Grant the service account access.
4. Deploy from the `Dockerfile` with 1 vCPU, 1 GiB, instance-based billing, minimum instances 1 and maximum instances 1. Maximum 1 limits the cost. Do not send traffic to it yet.
5. Create a Cloud Run job from the same image that runs `npm run db:migrate` with `DATABASE_URL_DIRECT`. Run it, then read its log. Back up the database first. Neon's restore history is 6 hours on the Free plan.
6. Check `/api/health` on the Cloud Run address. It answers `{"ok":true}` with no sign-in. Then sign in, open a letter PDF and upload one scanned mail file, because those two features have no health check. Check that system health shows the scheduler running.
7. Owner only: use Cloud Run domain mapping for `qc.appliedpolicysystems.com`, the same way our other services use a subdomain of `appliedpolicysystems.com`. Google verifies that you own the domain, then shows the DNS record to create, normally one `CNAME`. Google calls this feature Preview, says latency problems make it "not production-ready", and does not recommend it for production services. It works in `us-east1`. If it misbehaves, the fallbacks are Firebase Hosting in front of the service (free limits and request time limits not checked) or a global external Application Load Balancer, which Google recommends and which costs money. Do not use the load balancer without a decision. If the DNS host is Cloudflare with its CDN turned on, switch off "Always use HTTPS" in its edge certificate settings, or domain checks can fail.
8. Owner only: lower the time to live (TTL) on the current `qc` record, then change it to the record Google shows. Do not enable inbound Cloudflare Email Routing on `appliedpolicysystems.com`, because it would replace the Google Workspace MX records.
9. After the address answers from Google, set `BASE_URL` to the public address and redeploy.
10. Keep the old host for a rollback until the owner decides to remove it. To roll back, point the `qc` record at the old host again and set `BASE_URL` back.

## Not yet checked

- Whether the server's start works with real settings. Only the image build was run.
- Whether `e2-micro` memory is enough for Chromium and Tesseract, and whether fractional vCPU settings are allowed with instance-based billing.
- Cloud Build, image storage, Secret Manager and Cloud Scheduler allowances. Builds and images bill separately from the Cloud Run free tier.
- Firebase Hosting's free limits and request time limits.
- How much latency Cloud Run domain mapping adds. Google says it is a Preview feature with latency problems.
- Postgres version. The Neon project runs Postgres 17.12. `docs/DATABASE.md` says 18. The migrations ran on 17 and the tests run on 18.
- FedRAMP status of Cloud Run, Neon and the tools in between. `docs/DATABASE.md` says IRS Publication 1075 requires a FedRAMP-authorized cloud for federal tax information.

Sources, read on December 12, 2026:

- Google Cloud Free Program: `docs.cloud.google.com/free/docs/free-cloud-features`
- Cloud Run pricing: `cloud.google.com/run/pricing`
- Mapping custom domains: `docs.cloud.google.com/run/docs/mapping-custom-domains`
- Google Developer Program benefits: `developers.google.com/profile/help/benefits`
- Google AI Studio plans: `aistudio.google.com/docs/google-ai-plans`
