// The browser displays events. Only server.js can change the database.
const $ = id => document.getElementById(id);
const icons = {
  explore: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M16 8l-2.5 5.5L8 16l2.5-5.5Z',
  ticket: 'M3 5h18v4a3 3 0 0 0 0 6v4H3v-4a3 3 0 0 0 0-6ZM15 6v2m0 3v2m0 3v2',
  save: 'M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1Z',
  panel: 'M3 3h7v10H3zM14 3h7v6h-7zM14 13h7v8h-7zM3 17h7v4H3z',
  plus: 'M12 5v14M5 12h14',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  calendar: 'M3 7q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2ZM7 3v4m10-4v4M3 10h18',
  down: 'M6 9l6 6 6-6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  close: 'M6 6l12 12M18 6L6 18',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  pin: 'M20 10q0 5-8 12-8-7-8-12a8 8 0 0 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  people: 'M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M3 20a8 6 0 0 1 16 0M18 5q6 3 0 6M20 15q3 1 3 5',
  Technology: 'M7 6l-5 6 5 6m10-12 5 6-5 6m-3-15-4 18',
  Music: 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM21 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 18V6l12-3v12M9 10l12-3',
  Sports: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2v20M5 5q8 7 0 14M19 5q-8 7 0 14',
  Arts: 'M12 2a10 10 0 0 0 0 20q3 0 2-3t3-3q5 0 5-5 0-8-10-9ZM7 11h.4M10 7h.4M15 7h.4M18 11h.4',
  Business: 'M3 7h18v13H3zM8 7V4h8v3M3 12q9 4 18 0M12 12v3',
  Workshops: 'M3 4h5q4 0 4 3 0-3 4-3h5v15h-6l-3 2-3-2H3ZM12 7v14'
};
function icon(name) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
}
document.querySelectorAll('[data-icon]').forEach(el => {
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
});

// Escape any user-provided text before placing it into HTML.
function escapeText(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}
const headings = { explore: 'Upcoming events', tickets: 'My tickets', saved: 'Saved events', organizer: 'Organizer' };
let events = [], categories = [], category = 'All events', page = 'explore';
let saved = JSON.parse(localStorage.getItem('saved') || '[]');
let adminCode = '', view = 'grid', dialog = null, noticeTimer, sequence = 0, clockOffset = 0;
const now = () => Date.now() + clockOffset;
const findEvent = id => events.find(e => e.id === id);
const format = (ms, options) => new Date(ms).toLocaleString('en-US', { timeZone: 'Asia/Kolkata', ...options });
const dateText = ms => format(ms, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const timeText = ms => format(ms, { hour: 'numeric', minute: '2-digit', hour12: true });
const localISO = ms => new Date(ms + 19800000).toISOString().slice(0, 16);

function notify(text) {
  clearTimeout(noticeTimer);
  $('message').textContent = text;
  $('message').hidden = false;
  noticeTimer = setTimeout(() => $('message').hidden = true, 3500);
}

function showError(error) {
  if ($('modal').open) {
    $('error').textContent = error.message;
    $('error').hidden = false;
    $('error').scrollIntoView({ block: 'nearest' });
  } else {
    notify(error.message);
  }
}

async function api(path, method = 'GET', data, code = adminCode) {
  const headers = { 'Content-Type': 'application/json' };
  if (code) headers.Authorization = 'Bearer ' + code;
  const response = await fetch('/api/' + path, {
    method, headers, body: data === undefined ? undefined : JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && adminCode) {
      adminCode = '';
      $('modal').close();
      render();
    }
    throw new Error(result.error || 'Please try again.');
  }
  return result;
}

async function refresh() {
  const request = ++sequence;
  const result = await api('events');
  if (request !== sequence) return;
  const promoted = result.events.find(e => e.ticket && !e.position && findEvent(e.id)?.position);
  if (promoted) notify('Seat confirmed for '+promoted.title+'. Open My tickets.');
  syncFeatures(result);
  events = result.events;
  categories = result.categories;
  clockOffset = result.now - Date.now();
  render();
  if (dialog?.type === 'details') details(dialog.id);
  if (dialog?.type === 'roster') await roster(dialog.id);
}

function navigate() {
  const route = location.hash.slice(1);
  page = Object.hasOwn(headings, route) ? route : 'explore';
  $('modal').close();
  $('dates').value = 'all';
  $('search').value = '';
  category = 'All events';
  render();
  window.scrollTo(0, 0);
}

const endTime = e => e.ended || e.starts + (e.duration || 120) * 60000;
const live = e => e.starts <= now() && endTime(e) > now();
const ticketCode = id => 'CL-' + String(id).padStart(5,'0');
function status(e) {
  if (endTime(e) <= now()) return 'Ended';
  if (e.closed) return 'Registration closed';
  if (e.taken >= e.capacity) return 'Full';
  return '';
}

function cover(e) {
  if(e.hasPoster) return `<img class="cover" src="/api/posters/${e.id}?v=${e.version}" alt="">`;
  return `<svg class="cover" viewBox="0 0 400 180" preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"><use href="/art.svg#${e.category}"></use></svg>`;
}

function card(e) {
  const isSaved = saved.includes(e.id);
  const admin = page === 'organizer';
  const label = status(e);
  const button = (action, text, style = 'secondary') =>
    `<button class="${style}" data-action="${action}">${text}</button>`;
  return `<article data-id="${e.id}">
    <div class="poster">
      ${cover(e)}
      <span class="date"><small>${format(e.starts, { month: 'short' })}</small>${format(e.starts, { day: 'numeric' })}</span>
      ${admin ? '' : `<button class="round" data-action="save" aria-pressed="${isSaved}"
        aria-label="${isSaved ? 'Unsave' : 'Save'} ${escapeText(e.title)}">${icon('save')}</button>`}
    </div>
    <div class="body">
      <div class="chips"><span class="tag ${e.category}">${e.category}</span>
      ${live(e) ? '<span class="onair">Live now</span>' : ''}
      ${e.checkedIn ? '<span class="tag Business">Checked in</span>' : ''}
      ${e.position ? `<span class="tag Workshops">Waitlist #${e.position}</span>` : ''}</div>
      <h3><button data-action="details">${escapeText(e.title)}</button></h3>
      <div class="meta">${icon('clock')}${format(e.starts, { weekday: 'short' })}, ${timeText(e.starts)}${live(e) ? ' – '+timeText(endTime(e)) : ''}
        <span>${icon('pin')}${escapeText(e.venue)}</span>
      </div>
      ${admin ? `<div class="capacity"><progress value="${e.taken}" max="${e.capacity}"></progress>
        ${e.taken}/${e.capacity} seats · ${e.queued} waiting · ${e.attended} checked in</div>` : ''}
      <div class="actions">
        ${admin ? `${button('roster', 'Registrations (' + e.taken + ')')}${e.starts > now() ? button('edit', 'Edit') + button('start','Go live','primary') : live(e) ? button('end','End event','danger') : 'Ended'}` :
          `<span>${icon('people')}${label || (e.capacity - e.taken) + ' spots left'}</span>
          ${e.ticket ? button('details', e.position ? 'View waitlist' : 'View ticket', 'tinted') :
            label === 'Full' ? button('register','Join waitlist','tinted') : label ? button('details', 'Details') : button('register', live(e) ? 'Join now' : 'Register', 'tinted')}`}
      </div>
    </div>
  </article>`;
}

function render() {
  const explore = page === 'explore';
  const organizer = page === 'organizer';
  $('heading').textContent = headings[page];
  $('hero').hidden = !explore;
  $('tools').hidden = !explore;
  $('categories').hidden = !explore;
  $('lock').hidden = !(organizer && adminCode);
  document.querySelectorAll('nav a').forEach(a => {
    if (a.hash === '#' + page) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  $('categories').innerHTML = ['All events', ...categories].map(c =>
    `<button aria-pressed="${category === c}">${icons[c] ? icon(c) : ''}${c}</button>`).join('');
  const query = $('search').value.trim().toLowerCase();
  const days = { today: 1, week: 7, month: 30 }[$('dates').value];
  const startOfToday = Date.parse(localISO(now()).slice(0, 10) + 'T00:00+05:30');
  const active = events.filter(live);
  $('jumpLive').hidden = !explore || !active.length;
  $('jumpLive').textContent = 'Live now · ' + active.length;
  $('liveEvents').hidden = !explore || !active.length;
  $('liveEvents').innerHTML = explore && active.length ? `<h2><span class="beacon"></span> Live now (${active.length})</h2>
    <div class="grid liveGrid">${active.map(card).join('')}</div>` : '';
  $('overview').hidden = !(organizer && adminCode);
  const sum = key => events.reduce((total,e) => total + (e[key] || 0),0);
  $('overview').innerHTML = organizer && adminCode ? [
    ['Live now',active.length],['Confirmed',sum('taken')],['Waitlisted',sum('queued')],['Checked in',sum('attended')]
  ].map(([label,n])=>`<div>${label}<strong>${n}</strong></div>`).join('') : '';
  dashboard(organizer && adminCode);
  const filtered = events.filter(e => {
    if (organizer) return true;
    if (page === 'tickets') return e.ticket;
    if (page === 'saved') return saved.includes(e.id);
    return e.starts > now() && (!days || e.starts < startOfToday + days * 86400000) &&
      (category === 'All events' || category === e.category) &&
      [e.title, e.category, e.venue].some(text => text.toLowerCase().includes(query));
  });

  $('results').className = explore ? view : 'grid';
  if (explore && !filtered.length && active.length && !query && !days && category === 'All events') {
    $('results').innerHTML = '<p>No more upcoming events. See Live now above.</p>';
  } else if (organizer && !adminCode) {
    $('results').innerHTML = `<div class="empty">${icon('lock')}<h3>Manage college events</h3>
      <p>Enter the code printed in the server terminal to edit events and manage registrations.</p>
      <button class="primary" data-action="login">Unlock organizer</button></div>`;
  } else if (!filtered.length) {
    const label = { explore: 'No matching events', tickets: 'No tickets on this browser yet',
      saved: 'No saved events yet', organizer: 'No events yet' }[page];
    $('results').innerHTML = `<div class="empty">${icon('calendar')}<h3>${label}</h3>
      <button class="secondary" data-action="reset">${explore ? 'Clear filters' : 'Explore events'}</button></div>`;
  } else {
    $('results').innerHTML = filtered.map(card).join('');
  }
}

// Dialog screens: preserve any form in progress when live updates arrive.
function openDialog(type, id, title, html) {
  stopCamera();
  dialog = { type, id };
  $('message').hidden = true;
  $('content').innerHTML = `<h2 id="modalTitle">${escapeText(title)}</h2>${html}`;
  $('error').hidden = true;
  if (!$('modal').open) $('modal').showModal();
  $('modal').scrollTop = 0;
  $('content').querySelector('input, button')?.focus({ preventScroll: true });
}

function details(id) {
  const e = findEvent(id);
  const ticket = e.position ? `<div class="ticket">Waitlist #${e.position} · ${endTime(e)>now() ? 'Your ticket will appear here if a seat opens.' : 'Event ended'}</div>` : e.ticket ? `<div class="ticket">${icon('ticket')} ${e.checkedIn ? 'Checked in' : 'Your ticket'} · ${ticketCode(e.ticket)}</div>` : '';
  const action = e.ticket
    ? (endTime(e)>now() && !e.checkedIn ? `<button class="danger" data-action="cancel">${e.position ? 'Leave waitlist' : 'Cancel registration'}</button>` : '')
    : status(e)==='Full' ? '<button class="primary" data-action="register">Join waitlist</button>' :
      status(e) ? '' : `<button class="primary" data-action="register">${live(e) ? 'Join now' : 'Register for event'}</button>`;
  openDialog('details', id, e.title, `
    ${cover(e)} ${ticket}
    ${e.ticket && !e.position ? '<div id="pass">Loading QR ticket…</div>' : ''}
    ${live(e) ? `<p><span class="onair">Live now</span> Ends at ${timeText(endTime(e))} IST</p>` : ''}
    <p class="row">${icon('calendar')} ${dateText(e.starts)} · ${timeText(e.starts)} IST</p>
    <p class="row">${icon('pin')} ${escapeText(e.venue)}</p>
    <p class="row">${icon('people')} ${e.taken} of ${e.capacity} registered ${status(e) ? ' · ' + status(e) : ''}</p>
    <p class="description">${escapeText(e.description)}</p><div class="chips">${action}
    ${endTime(e)>now() ? '<button class="secondary" data-action="calendar">Add to calendar</button>' : ''}</div>`);
  if(e.ticket && !e.position) showTicket(e).catch(showError);
}

function register(id) {
  const e = findEvent(id);
  if(!student && location.protocol==='https:') return studentLogin(false,id);
  const full = status(e) === 'Full';
  openDialog('register', id, (full ? 'Join waitlist · ' : 'Register for ') + e.title, `
    <p>${dateText(e.starts)} · ${timeText(e.starts)} IST</p>
    <form>
      <label>Full name<input name="name" value="${escapeText(student?.name)}" ${student?'readonly':''} autocomplete="name" maxlength="70" required></label>
      <label>College email<input type="email" name="email" value="${escapeText(student?.email)}" ${student?'readonly':''} autocomplete="email" maxlength="120" required></label>
      <label>Roll number<input name="roll" maxlength="32" placeholder="e.g. CS24012" required></label>
      <small>${student?'Tickets follow your student account.':'Guest tickets stay on this browser. Sign in for access on other devices.'}</small>
      ${full ? '<p>Full event. If a seat opens, the first person waiting gets it automatically.</p><input name="queue" type="hidden" value="yes">' : ''}
      <button class="primary">${full ? 'Join waitlist' : 'Confirm registration'}</button>
    </form>`);
}

function login(next) {
  openDialog('login', null, 'Organizer access', `
    <p>Enter the private admin code. For a local demo, find it in the server terminal.</p>
    <form>
      <label>Organizer code<input type="password" name="code" autocomplete="off" required></label>
      <button class="primary">Unlock organizer</button>
    </form>`);
  dialog.next = next;
}

function editor(id) {
  if (!adminCode) return login('create');
  const e = findEvent(id);
  const time = e ? localISO(e.starts) : '';
  openDialog('edit', id, e ? 'Edit event' : 'Create event', `
    <form>
      <label>Event title<input name="title" maxlength="70" value="${escapeText(e?.title)}" required></label>
      <div class="pair">
        <label>Category<select name="category">${categories.map(c =>
          `<option ${e?.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label>Seats<input name="capacity" type="number" min="${e?.taken || 1}" max="10000" value="${e?.capacity || 50}" required></label>
      </div>
      <div class="pair">
        <label>Date<input type="date" min="${localISO(now()).slice(0, 10)}" name="date" value="${time.slice(0, 10)}" required></label>
        <label>Time (IST)<input type="time" name="time" value="${time.slice(11)}" required></label>
      </div>
      <label>Duration in minutes<input name="duration" type="number" min="1" max="1440" value="${e?.duration || 120}" required></label>
      <label>Venue<input name="venue" maxlength="80" value="${escapeText(e?.venue)}" required></label>
      <label>Event poster (optional)<input type="file" name="art" accept="image/jpeg,image/png,image/webp"></label>
      ${e?.hasPoster ? '<label class="row"><input type="checkbox" name="clearPoster">Remove current poster</label>' : ''}
      <label>Description<textarea name="description" maxlength="1200" rows="3" required>${escapeText(e?.description)}</textarea></label>
      <label class="row"><input name="closed" type="checkbox" ${e?.closed ? 'checked' : ''}> Close registration</label>
      <button class="primary">${e ? 'Save changes' : 'Publish event'}</button>
    </form>`);
  dialog.version = e?.version;
}

let rosterRequest = 0;
async function roster(id) {
  const request = ++rosterRequest;
  const e = findEvent(id);
  if (dialog?.type !== 'roster' || dialog.id !== id) {
    openDialog('roster', id, e.title, '<p>Loading registrations…</p>');
  }
  const people = await api('events/' + id + '/roster');
  if (request !== rosterRequest || dialog?.type !== 'roster' || dialog.id !== id) return;
  const search = document.querySelector('.lookup')?.value || '';
  const offset = $('modal').scrollTop;
  openDialog('roster', id, e.title, `
    <p>${e.taken} confirmed · ${e.queued} waiting · ${e.attended} checked in</p>
    ${live(e) ? `<p><button class="tinted" data-action="admission">${e.closed ? 'Open registration' : 'Close registration'}</button></p>` : ''}
    ${live(e) ? '<button class="primary" data-action="scan">Scan ticket</button>' : ''}
    <button class="secondary" data-action="print">Print report</button>
    ${people.length ? '<button class="secondary" data-action="export">Export CSV</button>' : 'No registrations yet.'}
    ${people.length ? '<input class="lookup" type="search" placeholder="Search ticket, roll number or name" aria-label="Find participant">' : ''}
    ${people.map(person => `<div class="person">
      <div><strong>${escapeText(person.name)}</strong><br>
      ${person.waiting ? 'Waitlisted' : ticketCode(person.id)} ${person.arrival ? ' · Checked in' : ''}<br>${escapeText(person.roll)} · ${escapeText(person.email)}</div>
      <div class="chips">
      ${live(e) && !person.waiting ? `<button class="tinted" data-action="attendance" data-ticket="${person.id}" data-present="${!person.arrival}">${person.arrival ? 'Undo check-in' : 'Check in'}</button>` : ''}
      ${endTime(e)>now() && !person.arrival ? `<button class="danger" data-action="remove" data-ticket="${person.id}">Remove</button>` : ''}</div>
    </div>`).join('')}`);
  dialog.people = people;
  const lookup = document.querySelector('.lookup');
  if (lookup) {
    lookup.oninput = () => {
      for (const row of document.querySelectorAll('.person')) {
        row.hidden = !row.textContent.toLowerCase().includes(lookup.value.trim().toLowerCase());
      }
    };
    lookup.value = search;
    lookup.oninput();
  }
  $('modal').scrollTop = offset;
}

function attendanceText(p) {
  return p.waiting ? 'Waitlisted' : p.arrival ? 'Checked in' : 'Confirmed';
}

function printReport(e, people) {
  const confirmed = people.filter(p=>!p.waiting).length;
  const total = people.filter(p=>p.arrival).length;
  $('report').innerHTML = `<h1>CampusLoop · Attendance report</h1>
    <h2>${escapeText(e.title)}</h2>
    <p>${dateText(e.starts)} · ${timeText(e.starts)} IST · ${escapeText(e.venue)}</p>
    <p>${confirmed} confirmed · ${people.length-confirmed} waiting · ${total} attended · ${confirmed ? Math.round(100*total/confirmed)+'%' : 'N/A'} attendance</p>
    <table><thead><tr><th>Ticket</th><th>Participant</th><th>Roll number</th><th>Status</th><th>Time (IST)</th></tr></thead>
    <tbody>${people.map(p=>`<tr><td>${p.waiting ? '—' : ticketCode(p.id)}</td><td>${escapeText(p.name)}</td>
    <td>${escapeText(p.roll)}</td><td>${attendanceText(p)}</td><td>${p.arrival ? timeText(p.arrival) : '—'}</td></tr>`).join('')}</tbody></table>
    <p>Generated ${localISO(now()).replace('T',' ')} IST</p>`;
  window.print();
}
window.addEventListener('afterprint', ()=>$('report').replaceChildren());

function downloadCalendar(e) {
  const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
  const clean = s => s.replace(/\\/g,'\\\\').replace(/\r?\n|\r/g,'\\n').replace(/[,;]/g,'\\$&');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CampusLoop//College Events//EN',
    'BEGIN:VEVENT','UID:campusloop-'+e.id+'@localhost','DTSTAMP:'+stamp(now()),
    'DTSTART:'+stamp(e.starts),'DTEND:'+stamp(endTime(e)),'SUMMARY:'+clean(e.title),
    'LOCATION:'+clean(e.venue),'SEQUENCE:'+e.version,'END:VEVENT','END:VCALENDAR',''];
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar'}));
  link.download = 'campus-event-'+e.id+'.ics';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

function exportCSV() {
  const rows = [['Ticket', 'Name', 'Roll number', 'Email', 'Status', 'Check-in (IST)'],
    ...dialog.people.map(p => [p.waiting ? '' : ticketCode(p.id), p.name, p.roll, p.email, attendanceText(p), p.arrival ? localISO(p.arrival) : ''])];
  // Escape quotes and prevent untrusted values from becoming spreadsheet formulas.
  function cell(value) {
    const text = String(value).replaceAll('"', '""');
    return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" : '') + text + '"';
  }
  const csv = rows.map(row => row.map(cell).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'registrations-' + dialog.id + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function submit(event) {
  event.preventDefault();
  const form = event.target;
  const button = form.querySelector('button[type=submit]') || form.querySelector('button');
  const values = Object.fromEntries(new FormData(form));
  const { type, id, next, version } = dialog;
  button.disabled = true;
  $('error').hidden = true;
  try {
    if (type==='signin' || type==='signup') {
      await api(type==='signup'?'signup':'login','POST',{...values,importTickets:!!values.importTickets},'');
      $('modal').close();
      adminCode='';
      await refresh();
      localStorage.setItem('authChanged',Date.now());
      if(id) register(id);
      else location.hash='tickets';
      return;
    }
    if (type === 'login') {
      const code = values.code.trim();
      if (!code || !(await api('events', 'GET', undefined, code)).admin) throw new Error('Enter the organizer code.');
      adminCode = code;
      $('modal').close();
      if (next === 'create') editor();
      else render();
      return;
    }
    if (type === 'register') {
      values.allowWaitlist = values.queue === 'yes';
      await api(`events/${id}/register`, 'POST', values);
      await refresh();
      details(id);
    }
    if (type === 'edit') {
      if(values.art?.size) values.poster=await posterData(values.art);
      else if(values.clearPoster) values.poster=null;
      delete values.art;
      values.starts = Date.parse(`${values.date}T${values.time}:00+05:30`);
      values.version = version;
      values.closed = values.closed === 'on';
      await api(id ? 'events/' + id : 'events', id ? 'PUT' : 'POST', values);
      $('modal').close();
      location.hash = 'organizer';
      await refresh();
      notify(id ? 'Event updated' : 'Event published');
    }
  } catch (error) {
    showError(error);
  } finally {
    button.disabled = false;
  }
}

async function handleAction(event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const id = Number(button.dataset.event) || Number(button.closest('article')?.dataset.id) || dialog?.id;
  const action = button.dataset.action;
  if(action==='scan') scanScreen(id);
  if(action==='certificate') certificate(findEvent(id));
  if(action==='camera') await enableCamera(id);
  if(action==='adminLogin') login();
  if(action==='studentLogin') studentLogin(false,id);
  if(action==='signup') studentLogin(true,id);
  if(action==='logout') await signOut();
  if (action === 'calendar') downloadCalendar(findEvent(id));
  if (action === 'print') printReport(findEvent(id),dialog.people);
  if (action === 'start' || action === 'end') {
    if (!confirm(action === 'start' ? 'Start this event now and update its scheduled time?' : 'End this event and stop check-in? This cannot be undone.')) return;
    await api('events/'+id+'/'+action,'PUT',{});
    await refresh();
    notify(action==='start' ? 'Event is live' : 'Event ended');
  }
  if (action === 'admission') {
    await api('events/'+id+'/admission','PUT',{closed:!findEvent(id).closed});
    await refresh();
  }
  if (action === 'attendance') {
    await api('registrations/'+button.dataset.ticket+'/attendance','PUT',{present:button.dataset.present==='true'});
    await refresh();
  }
  if (action === 'save') {
    saved = saved.includes(id) ? saved.filter(x => x !== id) : [...saved, id];
    localStorage.setItem('saved', JSON.stringify(saved));
    render();
    notify(saved.includes(id) ? 'Event saved' : 'Removed from saved events');
  }
  if (action === 'details') details(id);
  if (action === 'register') register(id);
  if (action === 'login') login();
  if (action === 'edit') editor(id);
  if (action === 'roster') await roster(id);
  if (action === 'export') exportCSV();
  if (action === 'reset') {
    if (page === 'explore') navigate();
    else location.hash = 'explore';
  }
  if (action === 'cancel' || action === 'remove') {
    const ticket = Number(button.dataset.ticket) || findEvent(id).ticket;
    if (!confirm('Remove this entry? Any released seat goes to the next student waiting.')) return;
    await api('registrations/' + ticket, 'DELETE');
    if (action === 'cancel') $('modal').close();
    await refresh();
    notify('Registration cancelled');
  }
}

$('jumpLive').onclick = () => $('liveEvents').scrollIntoView({behavior:'smooth'});
$('close').onclick = () => $('modal').close();
$('modal').onclose = () => {
  if (!$('modal').open) {
    stopCamera();
    ticketData=null;
    dialog = null;
    $('content').replaceChildren();
    $('report').replaceChildren();
  }
};
$('modal').onsubmit = submit;
document.addEventListener('click', e => handleAction(e).catch(showError));
$('create').onclick = () => editor();
$('lock').onclick = () => {
  adminCode = '';
  render();
};
$('search').oninput = render;
$('dates').onchange = render;
$('categories').onclick = event => {
  const button = event.target.closest('button');
  if (button) {
    category = button.textContent;
    render();
  }
};
for (const mode of ['grid', 'list']) {
  $(mode).onclick = () => {
    view = mode;
    $('grid').setAttribute('aria-pressed', mode === 'grid');
    $('list').setAttribute('aria-pressed', mode === 'list');
    render();
  };
}
window.addEventListener('hashchange', navigate);
window.addEventListener('storage', event => {
  if(event.key==='authChanged') {
    $('modal').close(); adminCode=''; refresh().catch(showError);
  }
  if (event.key === 'saved') {
    saved = JSON.parse(event.newValue || '[]');
    render();
  }
});

setupFeatures();
// EventSource reconnects automatically if the server restarts.
navigate();
const stream = new EventSource('/api/updates');
stream.onmessage = async () => {
  try {
    await refresh();
    $('status').textContent = 'Connected';
    $('status').classList.add('live');
  } catch (error) {
    showError(error);
    if (!adminCode) refresh().catch(showError);
  }
};
stream.onerror = () => {
  $('status').textContent = 'Reconnecting';
  $('status').classList.remove('live');
};
// Repaint when the start time passes, without interrupting typing or keyboard focus.
let lastCheck = now();
setInterval(() => {
  const time = now();
  if (events.some(e => (e.starts > lastCheck && e.starts <= time) || (endTime(e)>lastCheck && endTime(e)<=time)) ||
      localISO(time).slice(0, 10) !== localISO(lastCheck).slice(0, 10)) {
    for (const e of events) {
      if (e.starts>lastCheck && live(e)) recordActivity(e.title+' is live at '+e.venue);
    }
    refresh().catch(showError);
    render();
    if (dialog?.type === 'details') details(dialog.id);
    if (dialog?.type === 'roster') roster(dialog.id).catch(showError);
  }
  lastCheck = time;
}, 1000);
