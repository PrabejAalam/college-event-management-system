# CampusLoop

CampusLoop is a college event management system for local demos. Students can search upcoming events, bookmark them, register, view tickets and cancel a booking. Organizers can publish and edit events, close registration, view participants, remove a booking and export a CSV.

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

- The server listens on the same computer only. Use the same hostname for each demo window. Times are shown in India Standard Time.
- A browser cookie identifies your tickets. Saved events use local storage. Clearing cookies or closing a private session removes access to its tickets. An organizer can remove the booking if needed.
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
