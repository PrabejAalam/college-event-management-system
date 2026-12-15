# CampusLoop

CampusLoop is a college event management system for local demos. Students can search upcoming events, bookmark them, register, view tickets and cancel a booking. Organizers can publish and edit events, close registration, view participants, remove a booking and export a CSV.

## Student and admin demo

1. Choose **Sign in** and **Create a student account**. Use fictional details and a unique demo password. If you already registered as a guest on this browser, select the option to move matching tickets. Only bookings with the same email on this browser are moved. Sign out using your name. Student sessions expire after 12 hours or on server restart.
2. In another browser profile choose **Sign in > Admin sign in** or **Organizer** and enter the server code. Use **Lock organizer** before handing the device to someone else. Admin access lasts for this tab until locked or reloaded.
3. Create an event and optionally upload a JPG, PNG or WebP under 8 MB. Wide images work best. Select **Go live**. Watch for the notification bell in the student window. Notifications are in-app for the current tab. Use the moon icon for dark mode.
4. Register, open **My tickets** and select **Save QR code**. Keep the PNG private. A full event offers waitlisting. Only confirmed participants receive QR codes.
5. In **Organizer**, use the chart dropdown to compare occupancy, attendance and waitlists. Select a bar or open **Registrations**. During a live event use **Check in** next to a student, or choose **Scan ticket**. Scan with a compatible camera on HTTPS or localhost, a USB QR scanner, or upload the original PNG from step 4. Confirm the student's identity separately.
6. Open the checked-in ticket and select **Certificate**. Choose Save as PDF in the print dialog. This is an automatic participation record, without a university signature. The organizer can print attendance or export CSV. Undoing a check-in disables future certificate downloads but cannot recall a saved PDF.

## Run the project

Use Node.js 24. Everything runs with the modules included in Node. No npm installation, separate database server or API keys are needed.

1. Open the folder that contains `server.js` in VS Code.
2. Choose **Terminal > New Terminal**. Check that `node --version` prints `v24` or a compatible newer version.
3. Run the command below and keep the terminal open.

```sh
node server.js
```

4. Open [http://localhost:3000](http://localhost:3000). The first run creates `data/campus.sqlite` and six sample events.
5. For organizer access, select **Create event** or **Organizer** and type the code printed by the server. The code changes each time the server starts. Reloading the tab locks organizer access.
6. Press **Ctrl+C** in the terminal to stop. Run the same command to start again.

Use the Node server to view the site. Opening `public/index.html` directly or using a static live preview skips the database API. If port 3000 is occupied, set `$env:PORT=3001` in PowerShell before running the server, then open `http://localhost:3001`.

## Demonstrate live updates

1. In your normal browser window, unlock **Organizer** and create an event called **Project Expo**, with one seat and a future date.
2. Open **Registrations (0)** for Project Expo. Keep this window visible.
3. Open the same address in a private window. Select **Register** and use sample details such as `Demo Student`, `demo@example.org` and `CS101`.
4. The first window now shows the student. The second window has a ticket under **My tickets**.
5. In the first window, close the roster, choose **Edit** and change the venue. The ticket in the second window updates.
6. In the second window, cancel the registration. The seat becomes available again.

## Where the code goes

| File | Purpose |
| --- | --- |
| `services.js` | Student accounts, QR codes, scanning and poster validation |
| `public/features.js` and `public/features.css` | Account controls, analytics, certificates, notifications and theme |
| `vendor/` | Bundled QR encoder from qrcode-terminal with license notices |
| `Dockerfile` and `.dockerignore` | Hosting setup without local student records |
| `server.js` | Local HTTP server, SQLite tables, access checks, event API and live notifications |
| `public/index.html` | Page structure, navigation, search and dialogs |
| `public/style.css` | Responsive layout, colors, forms and cards |
| `public/art.svg` | Campus illustration and six event covers |
| `public/app.js` | Student and organizer screens, forms, API calls and live updates |
| `test.js` | Automated checks using a separate temporary database |
| `.gitignore` | Keeps local data, exported rosters and environment files out of Git |
| `README.md` | Setup and project documentation |

## How it works

The browser sends HTTP requests to the Node server. SQLite stores event and registration records. A single SQL statement checks the capacity and inserts a registration, so simultaneous requests cannot take the same last seat. Unique constraints prevent duplicate email addresses, roll numbers and browser tickets within one event.

The browser maintains an EventSource connection to `/api/updates`. After each change the server sends a notification, and connected browsers fetch updated records. Names, email addresses and roll numbers are only sent to the organizer roster. The event list contains counts and the current browser's ticket number.

| Method and path | Action |
| --- | --- |
| `GET /api/events` | Read the schedule, seat counts and your ticket IDs |
| `GET /api/updates` | Listen for changes through Server-Sent Events |
| `POST /api/events` | Publish an event as an organizer |
| `PUT /api/events/:id` | Edit the event or its registration status as an organizer |
| `POST /api/events/:id/register` | Register a student |
| `GET /api/events/:id/roster` | Read registrations as an organizer |
| `DELETE /api/registrations/:id` | Cancel your own booking or remove it as an organizer |

## Test

Open another terminal in the project folder.

```sh
node --test test.js
```

The tests cover access control, live event notifications, duplicate prevention, concurrent booking, cancellation, capacity limits and database persistence. They do not modify the local demo database.

## Scope

- By default the local server listens on the same computer only. Use the same hostname for each demo window. Times are shown in India Standard Time.
- Guest tickets belong to the browser cookie. Signed-in students can retrieve their tickets from another browser using the same login. Saved bookmarks use local storage. Clearing cookies or closing a private session removes access to guest tickets. An organizer can remove the booking if needed.
- Use fictional student details. This teaching project does not verify email addresses or provide college single sign-on. Before a campus launch, plan for real accounts, permissions, HTTPS, data retention and a hosted database.
- GitHub can store this repository. Running the live application requires a Node server with persistent storage. A static host such as GitHub Pages cannot run `server.js`.
- Keep `data/`, CSV exports, credentials and terminal screenshots containing the organizer code out of the repository.

## Live event presentation

Use two windows on the same laptop. Choose a regular window for the organizer and a private window for the waiting student. Both should use http://localhost:3000.

1. Create **Innovation Showcase** for a future time, set one seat, a 30-minute duration and a venue. Leave registration open.
2. In Organizer, click **Go live**. The event starts immediately. Students see **Live now** on Explore, including the venue, end time and **Join now**. Without a manual start, the scheduled time triggers this automatically.
3. In the regular window, open Explore and join as Demo A. In the private window, join the waitlist as Demo B using a different roll number and email. Leave the waitlist open.
4. Cancel Demo A's ticket in the regular window. Demo B's waitlist position becomes a confirmed ticket without refreshing. Only confirmed bookings consume seats. A capacity increase before the start also promotes waiting students in order.
5. Return to Organizer and open **Registrations**. Search for Demo B by ticket number or roll number. Verify their identity, click **Check in**, then show the updated ticket and dashboard. You can undo a check-in while the event is live. A checked-in ticket cannot be cancelled.
6. Select **Print report** and choose Save as PDF, or use **Export CSV**. Keep participant records private.
7. Use **End event** when finished. This stops registration and check-in and removes the event from Live now. The roster stays available. Ending is permanent.

Existing events default to 120 minutes. The live section is visible only while an event is running. Connected refers to the browser's connection to the server. The calendar download is a one-time .ics file. Download a fresh copy after schedule changes. Ticket IDs are for roster lookup and do not verify identity.

## Hosting the demo

Use a single Node 24 service behind HTTPS with a persistent volume. The included Dockerfile runs the web server and keeps records under /data.

1. Push the current commit to GitHub. Connect the repository to a Docker hosting service such as Railway and select the main branch.
2. Attach persistent storage at /data before collecting registrations. Keep one replica. A fresh database starts with sample events. Never upload your local student database.
3. Set ADMIN_CODE in the service's secret settings to a unique random value at least 20 characters long. Keep it out of Git. Set APP_HOST to your exact public hostname without a protocol, path or trailing slash. If Railway supplies RAILWAY_PUBLIC_DOMAIN automatically, that value is used when APP_HOST is omitted.
4. Deploy and open the HTTPS URL. Test a sample student login and ticket from another device. Verify records survive a restart before inviting others. Hosted registration requires a student account.

This is a demo with self-registered email addresses and a shared admin secret. Verify college identities and implement account recovery, individual admin roles, backups, retention and rate limits at the hosting edge before handling real student data. Hosting and storage may incur charges.

## Render demo

From the Render dashboard choose New > Blueprint, connect this GitHub repository and select main. Review render.yaml before deploying. The free configuration uses Docker and generates a private ADMIN_CODE for organizer access. Retrieve it privately from the service's Environment settings. The server reads RENDER_EXTERNAL_HOSTNAME and PORT automatically. If manually creating a Web Service from the repository, select Docker and set ADMIN_CODE to a strong random value of at least 20 characters.

Free Render services lose local SQLite records when they spin down, restart or redeploy. Use fictional data. To retain records, select a paid instance and mount a persistent disk at /data before collecting registrations. See [Render storage](https://render.com/docs/disks).
