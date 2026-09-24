# Quiz infrastructure smoke tests

Run these checks after configuring `.env` and applying Prisma migrations:

```bash
npm run smoke:postgres
npm run smoke:cloudinary
npm run smoke:judge0
```

`smoke:postgres` verifies the database connection and the quiz version/template
tables. `smoke:cloudinary` uploads a 1x1 image under `smoke-tests` and removes it
after verification. Neither script prints credentials.

`smoke:judge0` reads the same `JUDGE0_URL` setting as LMS API. The URL must be
set in `services/lms-api/.env`, the root `.env`, or the process environment;
the API workspace environment takes precedence over the root file. Restart LMS
API after changing it. The smoke test submits and executes Python with network access disabled and
explicit CPU/RAM limits. It must run on a Linux host with a Judge0-compatible
sandbox. Judge0 CE 1.13.1 cannot execute submissions on Docker Desktop for
Windows using cgroup v2; an `/box/script.py` internal error indicates this host
limitation, not a working execution environment.

On Windows without a local Linux sandbox, Judge0 CE is available as a hosted
RapidAPI service. Subscribe to the Judge0 CE API and set these values in
`services/lms-api/.env` (keep the actual key in this ignored local file):

```env
JUDGE0_URL="https://judge0-ce.p.rapidapi.com"
JUDGE0_API_HOST="judge0-ce.p.rapidapi.com"
JUDGE0_API_KEY="your_rapidapi_key"
```

The LMS API and `smoke:judge0` both send the RapidAPI headers. Run the smoke
test before retrying a failed Code attempt. Hosted grading sends the student's
source code and test-case inputs to that service and requires network access.

If a Code attempt already failed, its answer is still stored. After the Judge0
smoke test passes, open the instructor grading view and choose **Thử chấm lại**
for that attempt. The LMS recalculates the score and gradebook when grading
finishes. Do not enter a manual score for a Code question.

To run all checks in order:

```bash
npm run smoke:quiz-infra
```

The combined command stops at the first failed dependency so deployment cannot
silently continue with an unavailable grading service.
