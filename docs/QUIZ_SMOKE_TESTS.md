# Quiz infrastructure smoke tests

Run these checks after configuring `.env` and applying Prisma migrations:

```bash
npm run smoke:postgres
npm run smoke:cloudinary
```

`smoke:postgres` verifies the database connection and the quiz version/template
tables. `smoke:cloudinary` uploads a 1x1 image under `smoke-tests` and removes it
after verification. Neither script prints credentials.

To run both checks in order:

```bash
npm run smoke:quiz-infra
```

Code submissions and test cases remain stored, but automated Code grading is
unavailable until an execution provider is chosen and integrated. Such attempts
remain `FAILED` with an explanatory grading status rather than receiving an
incorrect zero score. No local Code execution or Code grading smoke test is
configured at this stage.
