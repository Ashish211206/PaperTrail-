# PaperTrail

A local order-tracking workspace for document operations. It includes an order list, stage and urgency filters, an audit history, a customer status portal and a daily priority queue.

## Run locally

Requires Node.js 20 or newer and npm. After cloning, run these three commands from the repository root.

```sh
npm ci
npm test
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The customer portal is at [http://127.0.0.1:3000/track](http://127.0.0.1:3000/track). Try reference `PT-1041` with `customer1@example.com`.

For a production bundle, run `npm run build` followed by `npm start`. The server listens on localhost. Set `PORT` to change the port.

## Data and rules

The pasted task ended at the sample-data introduction, so `data/orders.json` contains 24 **synthetic examples**. Replace it with the provided sample file when available. The first start creates `data/papertrail.sqlite` and imports the JSON. Existing databases are left intact. Set `PAPERTRAIL_DB` to use a different file or `ORDER_SEED_FILE` to select a seed file on first start.

To add orders to an existing database, stop the app and run `npx tsx server/import.ts path/to/orders.json`. The importer reports skipped rows and does not overwrite duplicate references. The expected fields are `reference`, `email`, `service`, `receivedAt`, `stage`, `stageSince`, and optional `neededBy`, `heldFrom` and `holdReason`. Held orders require both the previous stage and a reason. Dates use `YYYY-MM-DD`. The sample file shows the canonical values. References and emails are trimmed and normalized, and stage names may contain spaces.

- The comparison date defaults to Monday 11 January 2027 in `server/domain.ts`. Set `PAPERTRAIL_TODAY` to override it.
- Targets count weekdays starting after receipt. Public holidays are ignored. A due date before today is late unless delivered. A due date today through the next two working days is at risk.
- Holds do not pause the target clock. A hold remembers the previous stage and requires a reason. Resuming restores that stage. Delivered orders are terminal.
- Each action requires a typed name. The stage update and history entry are written in one SQLite transaction. History timestamps use the actual UTC clock, while stage dates use the comparison date.
- A customer's lookup returns only the service, reference, stage and target date. Internal reasons, email and audit history are omitted. A failed lookup returns the same message for an unknown reference and a mismatched email.

## Daily priority queue

The queue excludes delivered and held orders because they cannot be advanced immediately. It selects up to ten orders, placing late orders first, then at-risk orders, then on-track orders. Within each group it sorts by the earlier of the service target and the customer's need date, followed by target date and reference for a stable tie-break. This gives the lead a short, explainable starting list while protecting service targets and considering customer deadlines.

It can pick badly when a late order needs hours of work and several slightly less urgent orders could be completed quickly. I would ask the lead how long each action usually takes, which customer dates are firm commitments, and who can unblock held work before adding capacity planning.

## Tool learning

This implementation uses **sql.js**, a WebAssembly build of SQLite. The installed package's README and its examples of importing and exporting database bytes informed the storage code. The confusing part was persistence. Changes live in memory until the database is exported, so the store explicitly writes the exported bytes to a temporary file and renames it. A reopen test checks that changes survive. This is suited to a small, single-process demo. Do not run multiple writers against the same file.

## AI and verification

AI assisted with the implementation, tests and documentation. The initial native SQLite dependency failed to install because its binary download could not verify a certificate. The implementation switched to sql.js. Verification included the TypeScript production build, automated date, transition, queue, persistence and HTTP tests, plus an npm dependency audit. Review the code and the assumptions before submitting or presenting it.

## Walkthrough and remaining work

`walkthrough.mp4` is a 3 minute 12 second silent, captioned **illustrated walkthrough**. It uses real seeded application data and an excerpt of the transition code. The illustrations are generated from the app's data and are not a live screen recording. The video uses H.264 with 4:2:0 color for broad playback support. To regenerate it, run `npx tsx scripts/walkthrough-data.ts` and then `python scripts/make_walkthrough.py`. The second command requires Pillow, NumPy, OpenCV and imageio-ffmpeg. A live screen recording with your own explanation would be a useful replacement for the submission.

The demo has no authentication or authorization for the operations API. Keep it on localhost or a trusted development machine. Before deployment, add staff authentication, access control, customer lookup rate limiting, backups and a database with safe multi-process writes. The queue does not estimate effort or account for staff skills. The original sample data still needs to be supplied. No hosted deployment or GitHub remote is configured.

The task planned 5–6 hours. The automated implementation session included lengthy tool timeouts, so elapsed wall time is not a reliable measure of hands-on work. Record your own review and recording time before submission.
