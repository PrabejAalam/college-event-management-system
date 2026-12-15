const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const derive = require('node:util').promisify(scrypt);
const QRCode = require('./vendor/QRCode');

function services(db, check, field, secure) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
      salt TEXT NOT NULL, digest BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS passes (
      booking INTEGER PRIMARY KEY REFERENCES registrations(id) ON DELETE CASCADE,
      token TEXT UNIQUE NOT NULL
    );
    INSERT OR IGNORE INTO passes SELECT id,hex(randomblob(16)) FROM registrations;
    CREATE TRIGGER IF NOT EXISTS issue_pass AFTER INSERT ON registrations BEGIN
      INSERT INTO passes VALUES(NEW.id,hex(randomblob(16)));
    END;
    CREATE TABLE IF NOT EXISTS posters (
      event_id INTEGER PRIMARY KEY REFERENCES events(id), image BLOB NOT NULL
    );
  `);
  const sessions = new Map();
  const attempts = new Map();
  function session(req) {
    return /(?:^|; *)session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  }
  function current(req) {
    const token = session(req);
    const user = sessions.get(token);
    if (user && user.expires > Date.now()) return user;
    sessions.delete(token);
    return null;
  }
  async function account(route, req, res, input, guest) {
    const cookie = (token, age) => res.appendHeader('Set-Cookie',
      `session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`);
    if (route === '/api/logout') {
      sessions.delete(session(req));
      cookie('',0);
      return;
    }
    const email = field(input.email,'your email',120).toLowerCase();
    check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid email address.');
    check(typeof input.password==='string' && input.password.length>=8 && input.password.length<=128,
      'Use a password between 8 and 128 characters.');
    for (const [key, item] of attempts) if (item.until<Date.now()) attempts.delete(key);
    for (const [key, item] of sessions) if (item.expires<Date.now()) sessions.delete(key);
    const limit = attempts.get(email) || { count:0, until:Date.now()+60000 };
    attempts.set(email,limit);
    check(++limit.count<=8,'Too many attempts. Try again in one minute.',429);
    let user = db.prepare('SELECT * FROM students WHERE email=?').get(email);
    const salt = user?.salt || randomBytes(16).toString('hex');
    const digest = await derive(input.password,salt,64);
    if (route==='/api/signup') {
      const name=field(input.name,'your name',70);
      const result=db.prepare('INSERT OR IGNORE INTO students(name,email,salt,digest) VALUES(?,?,?,?)')
        .run(name,email,salt,digest);
      check(result.changes,'This email is already registered. Sign in instead.',409);
      user={id:result.lastInsertRowid,name,email};
    } else {
      check(user && timingSafeEqual(user.digest,digest),'Check your email and password.',401);
    }
    attempts.delete(email);
    const key = 'student:'+user.id;
    if (input.importTickets === true) {
      db.prepare('UPDATE OR IGNORE registrations SET visitor=? WHERE visitor=? AND email=?').run(key,guest,email);
    }
    sessions.delete(session(req));
    const token=randomBytes(32).toString('hex');
    sessions.set(token,{key,name:user.name,email,expires:Date.now()+43200000});
    cookie(token,43200);
  }
  function ticket(id,visitor) {
    const row=db.prepare(`SELECT p.token,r.name,r.arrival,r.event_id FROM registrations r
      JOIN passes p ON p.booking=r.id WHERE r.id=? AND r.visitor=? AND r.waiting=0`).get(id,visitor);
    check(row,'This confirmed ticket could not be found.',404);
    const qr=new QRCode(3,0);
    qr.addData('CL-'+row.token);
    qr.make();
    return { ...row, matrix:qr.modules };
  }
  function scan(eventId,value) {
    const token=field(value,'a ticket code',40).toUpperCase().replace(/^CL-/,'');
    const time=Date.now();
    const row=db.prepare(`SELECT r.id,r.name,r.arrival FROM registrations r JOIN passes p ON p.booking=r.id
      JOIN events e ON r.event_id=e.id WHERE p.token=? AND e.id=? AND r.waiting=0
      AND e.starts<=? AND e.ended IS NULL AND e.starts+e.duration*60000>?`).get(token,eventId,time,time);
    check(row,'Invalid ticket for this live event.',404);
    check(!row.arrival,'Already checked in.',409);
    db.prepare('UPDATE registrations SET arrival=? WHERE id=?').run(time,row.id);
    return {name:row.name};
  }
  function poster(value) {
    if(value===null) return null;
    check(typeof value==='string' && value.startsWith('data:image/jpeg;base64,'),'Choose an image.');
    const bytes=Buffer.from(value.slice(23),'base64');
    check(bytes.length<=500000 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255,'Use a JPEG under 500 KB.');
    return bytes;
  }
  return { current, account, ticket, scan, poster };
}
module.exports=services;
