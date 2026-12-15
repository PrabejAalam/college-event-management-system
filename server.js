// CampusLoop: one Node process, one SQLite file. Requires Node.js 24.
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { randomBytes, randomUUID } = require('node:crypto');
const { mkdirSync, readFileSync } = require('node:fs');
const path = require('node:path');

const categories = ['Technology', 'Music', 'Sports', 'Arts', 'Business', 'Workshops'];
const files = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/features.js': ['features.js','text/javascript'],
  '/features.css': ['features.css','text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/art.svg': ['art.svg', 'image/svg+xml']
};

function openDatabase(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      venue TEXT NOT NULL,
      starts INTEGER NOT NULL,
      capacity INTEGER NOT NULL CHECK(capacity > 0),
      description TEXT NOT NULL,
      closed INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id),
      visitor TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL COLLATE NOCASE,
      roll TEXT NOT NULL COLLATE NOCASE,
      UNIQUE(event_id, email),
      UNIQUE(event_id, roll),
      UNIQUE(event_id, visitor)
    );
  `);

  // Existing installations keep all their events and bookings.
  for (const [table, column, definition] of [
    ['registrations','waiting','INTEGER NOT NULL DEFAULT 0'],
    ['registrations','arrival','INTEGER'],
    ['events','duration','INTEGER NOT NULL DEFAULT 120'],
    ['events','ended','INTEGER']
  ]) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!columns.some(c => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS queue ON registrations(event_id,waiting,id);
    CREATE TRIGGER IF NOT EXISTS release_seat AFTER DELETE ON registrations
    WHEN OLD.waiting=0 BEGIN
      UPDATE registrations SET waiting=0 WHERE id=(
        SELECT min(id) FROM registrations WHERE event_id=OLD.event_id AND waiting=1
      );
    END;
    CREATE TRIGGER IF NOT EXISTS extra_seats AFTER UPDATE OF capacity ON events
    WHEN NEW.capacity > OLD.capacity BEGIN
      UPDATE registrations SET waiting=0 WHERE id IN (
        SELECT id FROM registrations WHERE event_id=NEW.id AND waiting=1
        ORDER BY id LIMIT (NEW.capacity - OLD.capacity)
      );
    END;
  `);

  // Dates are relative to the first run. New installations have events to try.
  if (!db.prepare('SELECT id FROM events LIMIT 1').get()) {
    const samples = [
      ['Hack the Campus', 'Technology', 'Innovation Lab', 2, '09:30', 80,
        'Team up to build a tool that solves a campus problem. Bring your laptop and charger. You can find teammates at the opening session.'],
      ['Indie Night', 'Music', 'Open Air Theatre', 3, '18:00', 200,
        'An evening of original songs, acoustic covers and performances by student bands. Doors open at 5:30 PM.'],
      ['3×3 Basketball Cup', 'Sports', 'Main Court', 5, '16:30', 48,
        'Play a half-court tournament with students from across the college. Register individually and meet your team on the court.'],
      ['The Print Studio', 'Arts', 'Fine Arts Studio', 7, '14:00', 30,
        'Design a two-colour poster and pull a screen print by hand. The fine arts club provides ink, paper and screens.'],
      ['Pitch Day', 'Business', 'Seminar Hall A', 9, '10:00', 90,
        'Watch student founders pitch their ideas and take questions from alumni. Bring your questions for the panel.'],
      ['Robotics Workshop', 'Workshops', 'Electronics Lab', 12, '11:00', 36,
        'Build and program a small line-following robot with the robotics club. Kits are provided. Beginners are welcome.']
    ];
    const insert = db.prepare(`INSERT INTO events
      (title, category, venue, starts, capacity, description) VALUES (?, ?, ?, ?, ?, ?)`);
    for (const [title, category, venue, days, time, capacity, description] of samples) {
      const date = new Date(Date.now() + days * 86400000 + 19800000).toISOString().slice(0, 10);
      insert.run(title, category, venue, Date.parse(date + 'T' + time + '+05:30'), capacity, description);
    }
  }
  return db;
}

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

function field(value, label, limit) {
  const text = typeof value === 'string' ? value.trim() : '';
  check(text.length && text.length <= limit, `Enter ${label} (up to ${limit} characters).`);
  return text;
}

async function readJSON(req) {
  let body = '';
  req.setEncoding('utf8');
  for await (const part of req) {
    body += part;
    check(body.length < 740000, 'Request too large.', 413);
  }
  try {
    const value = JSON.parse(body || '{}');
    if (value && typeof value === 'object') return value;
  } catch { /* Handled below */ }
  check(false, 'Invalid form data.');
}

function createApp(filename, organizerCode, host = '') {
  const db = openDatabase(filename);
  const features = require('./services')(db,check,field,Boolean(host));
  const streams = new Set();
  const heartbeat = setInterval(() => {
    for (const client of streams) client.write(': connected\n\n');
  }, 20000);

  function broadcast() {
    // Only send a change signal. Each browser fetches its own private data.
    for (const client of streams) client.write('data: changed\n\n');
  }

  const server = http.createServer(async (req, res) => {
    const route = req.url.split('?')[0];
    const method = req.method;
    const send = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'");
    try {
      check(host ? req.headers.host === host : /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host || ''), 'Use localhost.', 403);
      if (method === 'GET' && Object.hasOwn(files, route)) {
        const [name, type] = files[route];
        const contents = readFileSync(path.join(__dirname, 'public', name));
        res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
        return res.end(contents);
      }
      if (method === 'GET' && route === '/api/updates') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Connection': 'keep-alive' });
        res.write('retry: 2000\ndata: connected\n\n');
        streams.add(res);
        res.on('close', () => streams.delete(res));
        return;
      }

      // The random cookie identifies this browser's tickets. Never accept an ID from a form.
      let visitor = /(?:^|; *)visitor=([a-f0-9-]{36})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
      if (!visitor) {
        visitor = randomUUID();
        res.setHeader('Set-Cookie', `visitor=${visitor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000${host ? '; Secure' : ''}`);
      }
      const guest = visitor;
      const user = features.current(req);
      if (user) visitor=user.key;
      const admin = Boolean(organizerCode) && req.headers.authorization === 'Bearer ' + organizerCode;
      check(!req.headers.authorization || admin, 'Incorrect or expired organizer code.', 401);

      if (method === 'GET' && route === '/api/events') {
        const events = db.prepare(`SELECT e.*, EXISTS(SELECT 1 FROM posters WHERE event_id=e.id) AS hasPoster, count(r.id)-coalesce(sum(r.waiting),0) AS taken,
          coalesce(sum(r.waiting),0) AS queued, count(r.arrival) AS attended,
          max(CASE WHEN r.visitor = ? THEN r.arrival END) AS checkedIn,
          max(CASE WHEN r.visitor = ? AND r.waiting=1 THEN
            (SELECT count(*) FROM registrations q WHERE q.event_id=e.id AND q.waiting=1 AND q.id<=r.id)
          END) AS position,
          max(CASE WHEN r.visitor = ? THEN r.id END) AS ticket
          FROM events e LEFT JOIN registrations r ON r.event_id = e.id
          GROUP BY e.id ORDER BY e.starts, e.id`).all(visitor, visitor, visitor);
        return send({ events, categories, admin, student:user ? {name:user.name,email:user.email} : null, now: Date.now() });
      }

      const ticket=route.match(/^\/api\/tickets\/(\d+)$/);
      if (method==='GET' && ticket) return send(features.ticket(Number(ticket[1]),visitor));
      const poster=route.match(/^\/api\/posters\/(\d+)$/);
      if (method==='GET' && poster) {
        const result=db.prepare('SELECT image FROM posters WHERE event_id=?').get(Number(poster[1]));
        check(result,'Poster missing.',404);
        res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=86400'});
        return res.end(result.image);
      }
      const roster = route.match(/^\/api\/events\/(\d+)\/roster$/);
      if (method === 'GET' && roster) {
        check(admin, 'Organizer access required.', 403);
        return send(db.prepare(`SELECT id, name, roll, email, waiting, arrival FROM registrations
          WHERE event_id = ? ORDER BY waiting,id`).all(Number(roster[1])));
      }

      if (method === 'GET') return send({ error: 'Page not found.' }, 404);
      check(req.headers['content-type'] === 'application/json', 'JSON required.', 415);
      if (req.headers.origin) {
        check(req.headers.origin === (host ? 'https://' : 'http://') + req.headers.host, 'Request denied.', 403);
      }
      const input = await readJSON(req);
      if(method==='POST' && ['/api/signup','/api/login','/api/logout'].includes(route)) {
        await features.account(route,req,res,input,guest);
        return send({ok:true});
      }
      const scan=route.match(/^\/api\/events\/(\d+)\/scan$/);
      if(method==='POST' && scan) {
        check(admin,'Organizer access required.',403);
        const result=features.scan(Number(scan[1]),input.code);
        broadcast();
        return send(result);
      }
      const edit = route.match(/^\/api\/events\/(\d+)$/);
      const register = route.match(/^\/api\/events\/(\d+)\/register$/);
      const cancel = route.match(/^\/api\/registrations\/(\d+)$/);

      const attendance = route.match(/^\/api\/registrations\/(\d+)\/attendance$/);
      const phase = route.match(/^\/api\/events\/(\d+)\/(start|end)$/);
      const admission = route.match(/^\/api\/events\/(\d+)\/admission$/);
      if (method === 'PUT' && admission) {
        check(admin, 'Organizer access required.', 403);
        check(typeof input.closed === 'boolean', 'Specify registration status.');
        const time = Date.now();
        const result = db.prepare(`UPDATE events SET closed=?,version=version+1
          WHERE id=? AND ended IS NULL AND starts<=? AND starts+duration*60000>?`)
          .run(Number(input.closed),Number(admission[1]),time,time);
        check(result.changes,'Only live events can use this control.',409);
      } else if (method === 'PUT' && phase) {
        check(admin, 'Organizer access required.', 403);
        const time = Date.now();
        const sql = phase[2] === 'start'
          ? 'UPDATE events SET starts=?,version=version+1 WHERE id=? AND ended IS NULL AND starts>?'
          : 'UPDATE events SET ended=?,version=version+1 WHERE id=? AND ended IS NULL AND starts<=? AND starts+duration*60000>?';
        const args = [time,Number(phase[1]),time];
        if (phase[2] === 'end') args.push(time);
        check(db.prepare(sql).run(...args).changes, 'Event status has changed.', 409);
      } else if (method === 'PUT' && attendance) {
        check(admin, 'Organizer access required.', 403);
        check(typeof input.present === 'boolean', 'Choose a check-in status.');
        const time = Date.now();
        const result = db.prepare(`UPDATE registrations SET arrival=?
          WHERE id=? AND waiting=0 AND (arrival IS NULL)=? AND event_id IN
          (SELECT id FROM events WHERE starts<=? AND ended IS NULL AND starts+duration*60000>?)`)
          .run(input.present ? time : null, Number(attendance[1]), Number(input.present),time,time);
        check(result.changes, 'Check-in requires a live event and a confirmed ticket.', 409);
      } else if ((method === 'POST' && route === '/api/events') || (method === 'PUT' && edit)) {
        check(admin, 'Organizer access required.', 403);
        const title = field(input.title, 'an event title', 70);
        const venue = field(input.venue, 'a venue', 80);
        const description = field(input.description, 'a description', 1200);
        check(categories.includes(input.category), 'Choose a category.');
        const capacity = Number(input.capacity);
        check(Number.isInteger(capacity) && capacity >= 1 && capacity <= 10000, 'Capacity must be 1 to 10,000.');
        check(Number.isSafeInteger(input.starts) && input.starts > Date.now() &&
          input.starts < Date.UTC(2100, 0), 'Select a future date and time before 2100.');
        const duration = Number(input.duration ?? 120);
        check(Number.isInteger(duration) && duration >= 1 && duration <= 1440, 'Duration must be 1 to 1440 minutes.');
        const values = [title, input.category, venue, input.starts, capacity, description, input.closed === true ? 1 : 0, duration];
        const image = input.poster===undefined ? undefined : features.poster(input.poster);
        let eventId;
        if (edit) {
          eventId=Number(edit[1]);
          const id = Number(edit[1]);
          const result = db.prepare(`UPDATE events SET title=?, category=?, venue=?, starts=?,
            capacity=?, description=?, closed=?, duration=?, version=version+1
            WHERE id=? AND version=? AND starts>? AND
            (SELECT count(*) FROM registrations WHERE event_id=? AND waiting=0) <= ?`)
            .run(...values, id, Number(input.version) || 0, Date.now(), id, capacity);
          check(result.changes, 'Check the seat count or reopen the event. It may have changed or started.', 409);
        } else {
          eventId=db.prepare(`INSERT INTO events (title,category,venue,starts,capacity,description,closed,duration)
            VALUES (?,?,?,?,?,?,?,?)`).run(...values).lastInsertRowid;
        }
        if(image===null) db.prepare('DELETE FROM posters WHERE event_id=?').run(eventId);
        if(image) db.prepare('INSERT OR REPLACE INTO posters VALUES(?,?)').run(eventId,image);
      } else if (method === 'POST' && register) {
        check(!host || user, 'Sign in to register online.',403);
        const name = field(user?.name || input.name, 'your name', 70);
        const email = field(user?.email || input.email, 'your email', 120).toLowerCase();
        const roll = field(input.roll, 'your roll number', 32).toUpperCase();
        check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email address.');
        check(/^[A-Z0-9][A-Z0-9_./-]*$/.test(roll), 'Check your roll number. Use letters, digits, _, -, / or .');
        // Check availability and take the seat in a single database statement.
        const result = db.prepare(`INSERT INTO registrations (event_id,visitor,name,email,roll,waiting)
          SELECT id,?,?,?,?,full FROM (
            SELECT id, capacity <= (SELECT count(*) FROM registrations
              WHERE event_id=events.id AND waiting=0) AS full
            FROM events WHERE id=? AND closed=0 AND ended IS NULL AND starts+duration*60000>?
          ) WHERE full=0 OR ?=1
          ON CONFLICT DO NOTHING`).run(visitor, name, email, roll, Number(register[1]), Date.now(), Number(input.allowWaitlist === true));
        check(result.changes, 'Registration unavailable. Check for a duplicate entry, a full event or closed registration.', 409);
      } else if (method === 'DELETE' && cancel) {
        const result = db.prepare(`DELETE FROM registrations WHERE id=? AND arrival IS NULL AND
          (visitor=? OR ?=1) AND event_id IN (SELECT id FROM events WHERE ended IS NULL AND starts+duration*60000>?)`)
          .run(Number(cancel[1]), visitor, Number(admin), Date.now());
        check(result.changes, 'Registration unavailable or event already started.', 404);
      } else {
        return send({ error: 'Page not found.' }, 404);
      }
      broadcast();
      send({ ok: true });
    } catch (error) {
      if (!error.status) console.error(error.message);
      send({ error: error.status ? error.message : 'Server error. Please try again.' }, error.status || 500);
    }
  });

  server.on('close', () => {
    clearInterval(heartbeat);
    db.close();
  });
  return server;
}

if (require.main === module) {
  const folder = process.env.DATA_DIR || path.join(__dirname, 'data');
  mkdirSync(folder, { recursive: true });
  const host=process.env.APP_HOST || process.env.RENDER_EXTERNAL_HOSTNAME || process.env.RAILWAY_PUBLIC_DOMAIN || '';
  if(process.env.RENDER==='true' && !host) throw Error('Set APP_HOST to your Render hostname.');
  if(host && !/^[a-z0-9.-]+$/i.test(host)) throw Error('APP_HOST must be a hostname without a protocol or path.');
  const code = process.env.ADMIN_CODE || randomBytes(5).toString('hex');
  if(host && code.length<20) throw Error('Set ADMIN_CODE to a random secret of at least 20 characters.');
  const port = Number(process.env.PORT || 3000);
  const server = createApp(path.join(folder, 'campus.sqlite'), code, host);
  server.listen(port, host ? '0.0.0.0' : '127.0.0.1', () => {
    if(host) return console.log('CampusLoop online at https://'+host);
    console.log(`CampusLoop is running at http://localhost:${port}`);
    console.log(`Organizer code for this session: ${code}`);
    console.log('Keep this terminal open. Press Ctrl+C to stop.');
  });
}

module.exports = { createApp };
