// Run with node --test test.js. This suite never opens the real data folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { createApp } = require('./server');

test('CampusLoop end-to-end checks', { timeout: 20000 }, async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-test-'));
  const filename = path.join(folder, 'test.sqlite');
  const secret = randomUUID();
  const admin = { Authorization: 'Bearer ' + secret };
  let server, url;
  async function start() {
    server = createApp(filename, secret);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    url = 'http://127.0.0.1:' + server.address().port;
  }
  const stop = () => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  });
  t.after(async () => {
    if (server.listening) await stop();
    fs.rmSync(filename, { force: true });
    fs.rmdirSync(folder);
  });
  await start();

  const request = (route, headers = {}, method = 'GET', data) =>
    fetch(url + '/api/' + route, {
      method, headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data)
    });
  const list = async headers => (await (await request('events', headers)).json()).events;
  async function browser() {
    const response = await request('events');
    await response.text();
    return { cookie: response.headers.get('set-cookie').split(';')[0] };
  }
  const alice = await browser();
  const bob = await browser();
  const a = { name: 'Sample A', roll: 'CS101', email: 'student1@example.org' };
  const b = { name: 'Sample B', roll: 'CS102', email: 'student2@example.org' };
  const event = { title: 'Demo Day', category: 'Technology', venue: 'Room A',
    capacity: 2, starts: Date.now() + 86400000, description: 'Project presentations' };
  let id, route, ticket;

  await t.test('static files and protected routes', async () => {
    for (const file of ['/', '/app.js', '/art.svg', '/style.css']) {
      assert.equal((await fetch(url + file)).status, 200);
    }
    assert.equal((await fetch(url + '/data/campus.sqlite')).status, 404);
    assert.equal((await request('events/1/roster', alice)).status, 403);
    assert.equal((await request('events', alice, 'POST', event)).status, 403);
    assert.equal((await request('events', { Authorization: 'Bearer bad' })).status, 401);
    assert.equal((await request('events', admin, 'POST', { ...event, starts: 0 })).status, 400);
    assert.equal((await request('events', admin, 'POST', { ...event, capacity: -1 })).status, 400);
  });

  await t.test('an organizer creates an event and a second client gets the live signal', async () => {
    const controller = new AbortController();
    const response = await fetch(url + '/api/updates', { signal: controller.signal });
    const reader = response.body.getReader();
    try {
      assert.match(new TextDecoder().decode((await reader.read()).value), /connected/);
      assert.equal((await request('events', admin, 'POST', event)).status, 200);
      assert.match(new TextDecoder().decode((await reader.read()).value), /data: changed/);
      id = (await list(bob)).find(e => e.title === event.title).id;
      route = 'events/' + id;
    } finally {
      controller.abort();
    }
  });

  await t.test('registration, privacy, duplicate and cancellation rules', async () => {
    const register = route + '/register';
    assert.equal((await request(register, alice, 'POST', { ...a, email: 'wrong' })).status, 400);
    assert.equal((await request(register, alice, 'POST', a)).status, 200);
    assert.equal((await request(register, alice, 'POST', b)).status, 409);
    assert.equal((await request(register, bob, 'POST', { ...b, roll: 'cs101' })).status, 409);
    assert.equal((await request(register, bob, 'POST', { ...b, email: a.email.toUpperCase() })).status, 409);
    const publicList = await list(bob);
    assert.ok(!JSON.stringify(publicList).includes(a.email));
    assert.equal(publicList.find(e => e.id === id).ticket, null);
    ticket = (await list(alice)).find(e => e.id === id).ticket;
    assert.ok(ticket);
    assert.equal((await request('registrations/' + ticket, bob, 'DELETE')).status, 404);
    assert.equal((await request('registrations/' + ticket, alice, 'DELETE')).status, 200);
  });

  await t.test('concurrent requests for the last seat cannot overbook', async () => {
    const edit = { ...event, capacity: 1, venue: 'Room B', version: 1 };
    assert.equal((await request(route, admin, 'PUT', edit)).status, 200);
    assert.equal((await request(route, admin, 'PUT', edit)).status, 409);
    const attempts = await Promise.all([
      request(route + '/register', alice, 'POST', a),
      request(route + '/register', bob, 'POST', b)
    ]);
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409]);
    const roster = await (await request(route + '/roster', admin)).json();
    assert.equal(roster.length, 1);
    ticket = roster[0].id;
  });

  await t.test('live registration, FIFO waitlist, attendance, and event end', async () => {
    const data = { ...event, title:'Live Lab', capacity:1, duration:60 };
    assert.equal((await request('events',admin,'POST',data)).status,200);
    const item = async headers => (await list(headers)).find(e=>e.title==='Live Lab');
    const liveRoute = 'events/'+(await item(alice)).id;
    const join = (headers,person) => request(liveRoute+'/register',headers,'POST',{...person,allowWaitlist:true});
    const charlie = await browser();
    assert.equal((await request(liveRoute+'/start',bob,'PUT')).status,403);
    assert.equal((await request(liveRoute+'/start',admin,'PUT')).status,200);
    assert.equal((await request(liveRoute+'/admission',admin,'PUT',{closed:true})).status,200);
    assert.equal((await join(alice,a)).status,409);
    assert.equal((await request(liveRoute+'/admission',admin,'PUT',{closed:false})).status,200);
    assert.equal((await join(alice,a)).status,200);
    assert.equal((await join(bob,b)).status,200);
    assert.equal((await join(charlie,{...a,email:'third@example.org',roll:'CS103'})).status,200);
    assert.equal((await item(bob)).position,1);
    assert.equal((await item(charlie)).position,2);
    const entry = 'registrations/'+(await item(bob)).ticket;
    const checkIn = headers => request(entry+'/attendance',headers,'PUT',{present:true});
    assert.equal((await checkIn(admin)).status,409);
    assert.equal((await request('registrations/'+(await item(alice)).ticket,alice,'DELETE')).status,200);
    assert.equal((await item(bob)).position,null);
    assert.equal((await item(charlie)).position,1);
    assert.equal((await checkIn(bob)).status,403);
    assert.equal((await checkIn(admin)).status,200);
    assert.ok((await item(bob)).checkedIn);
    assert.equal((await item(charlie)).attended,1);
    assert.equal((await checkIn(admin)).status,409);
    assert.equal((await request(entry,bob,'DELETE')).status,404);
    assert.equal((await request(liveRoute+'/end',admin,'PUT')).status,200);
    assert.equal((await join(alice,a)).status,409);
    assert.ok((await item(alice)).ended);
  });

  await t.test('student accounts, private QR codes, duplicate scans, logout and posters', async () => {
    const user = {name:'Student',email:'demo@example.org',password:randomUUID()};
    const getSession = async response => {
      assert.equal(response.status,200);
      return {cookie:response.headers.getSetCookie().find(c=>c.startsWith('session=')).split(';')[0]};
    };
    const owner=await getSession(await request('signup',alice,'POST',user));
    assert.equal((await request('signup',alice,'POST',user)).status,409);
    assert.equal((await request('login',bob,'POST',{...user,password:'incorrect'})).status,401);
    const image='data:image/jpeg;base64,'+Buffer.from([255,216,255,217]).toString('base64');
    assert.equal((await request('events',admin,'POST',{...event,title:'QR Lab',poster:image})).status,200);
    const lab = (await list(owner)).find(e=>e.title==='QR Lab');
    assert.equal(lab.hasPoster,1);
    assert.equal((await request('posters/'+lab.id)).status,200);
    const path = 'events/'+lab.id;
    assert.equal((await request(path+'/register',owner,'POST',{roll:'X101'})).status,200);
    const pass='tickets/'+(await list(owner)).find(e=>e.id===lab.id).ticket;
    assert.equal((await request(pass,bob)).status,404);
    const info=await (await request(pass,owner)).json();
    assert.equal(info.matrix.length,29);
    assert.equal(info.arrival,null);
    const code='CL-'+info.token;
    const scan=who=>request(path+'/scan',who,'POST',{code});
    assert.equal((await scan(admin)).status,404);
    assert.equal((await request(path+'/start',admin,'PUT')).status,200);
    assert.equal((await scan(owner)).status,403);
    assert.equal((await scan(admin)).status,200);
    assert.equal((await scan(admin)).status,409);
    assert.equal((await request('logout',owner,'POST',{})).status,200);
    assert.equal((await request(pass,owner)).status,404);
    const restored=await getSession(await request('login',bob,'POST',user));
    assert.ok((await (await request(pass,restored)).json()).arrival);
  });

  await t.test('records survive restart, organizers can release seats and close registration', async () => {
    await stop();
    await start();
    const saved = (await list(alice)).find(e => e.id === id);
    assert.equal(saved.venue, 'Room B');
    assert.equal(saved.taken, 1);
    assert.equal((await request('registrations/' + ticket, admin, 'DELETE')).status, 200);
    assert.equal((await request(route, admin, 'PUT', { ...saved, closed: true })).status, 200);
    assert.equal((await request(route + '/register', alice, 'POST', a)).status, 409);
  });
});
