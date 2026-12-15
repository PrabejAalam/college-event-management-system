// Account controls and live activity
let student = null, camera, cameraVersion = 0, chartMetric = 'taken';
let activity = [], unread = 0, firstSync = true, ticketData;
function setupFeatures() {
  const draw = d => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $('theme').innerHTML = draw(theme==='dark'
      ? 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2'
      : 'M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10Z');
    localStorage.setItem('theme',theme);
  }
  applyTheme(localStorage.getItem('theme') || 'light');
  $('theme').onclick=()=>applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
  $('inbox').innerHTML=draw('M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3ZM10 20q2 3 4 0');
  $('inbox').onclick=()=>{
    unread=0;
    $('inbox').classList.remove('unread');
    openDialog('inbox',null,'Notifications',activity.length ? activity.map(a=>
      `<div class="update"><small>${timeText(a.time)} IST</small><p>${escapeText(a.label)}</p></div>`).join('') :
      '<p>New events, live sessions and ticket changes will appear here while this tab is open.</p>');
  };
  $('account').onclick=()=>{
    if(!student) return studentLogin(false);
    openDialog('profile',null,student.name,`<p>${escapeText(student.email)}</p>
      <p>${events.filter(e=>e.ticket && !e.position).length} confirmed tickets · ${events.filter(e=>e.checkedIn).length} attended</p>
      <button class="secondary" data-action="logout">Sign out</button>`);
  };
  $('analytics').onchange=event=>{chartMetric=event.target.value; dashboard(true)};
}

function syncFeatures(result) {
  const changed = result.student?.email!==student?.email;
  if (changed) { activity=[]; unread=0; $('inbox').classList.remove('unread'); }
  student=result.student;
  $('account').textContent=student ? student.name.split(/\s+/)[0] : 'Sign in';
  const notes=[];
  for(const e of result.events) {
    const old=findEvent(e.id);
    if (!old) {
      if (live(e)) notes.push(e.title+' is live at '+e.venue);
      else if (!firstSync) notes.push('New event · '+e.title);
      continue;
    }
    if (!changed && old.position && e.ticket && !e.position) notes.push('Your seat is confirmed · '+e.title);
    if (!changed && !old.checkedIn && e.checkedIn) notes.push('Attendance recorded · '+e.title);
    if (!changed && old.ticket && !e.ticket) notes.push('Booking removed · '+e.title);
    if (e.version!==old.version && live(e) && old.starts!==e.starts) notes.push(e.title+' is live at '+e.venue);
    else if (e.version!==old.version && e.ended) notes.push(e.title+' has ended');
    else if (e.version!==old.version) notes.push('Event updated · '+e.title);
    if (adminCode && e.taken>old.taken) notes.push('New booking · '+e.title);
  }
  firstSync=false;
  for (const text of notes) recordActivity(text);
}
function recordActivity(label) {
  activity.unshift({label,time:now()});
  activity.length=Math.min(activity.length,30);
  unread++;
  $('inbox').classList.add('unread');
  if (!$('modal').open && page!=='explore') notify(label);
}
function studentLogin(create,id) {
  openDialog(create?'signup':'signin',id,create?'Create student account':'Student sign in',`
    <form>
      ${create?'<label>Full name<input name="name" maxlength="70" autocomplete="name" required></label>':''}
      <label>College email<input type="email" name="email" maxlength="120" autocomplete="username" required></label>
      <label>Password<input type="password" name="password" minlength="8" maxlength="128"
        placeholder="At least 8 characters" autocomplete="${create?'new-password':'current-password'}" required></label>
      <label class="row"><input type="checkbox" name="importTickets">Move my guest tickets with this email to my account</label>
      <button class="primary" type="submit">${create?'Create account':'Sign in'}</button>
      <button type="button" data-action="${create?'studentLogin':'signup'}">${create?'Already registered? Sign in':'Create a student account'}</button>
      <button type="button" class="secondary" data-action="adminLogin">Admin sign in</button>
    </form>`);
}
async function signOut() {
  await api('logout','POST',{},'');
  adminCode='';
  $('modal').close();
  await refresh();
  localStorage.setItem('authChanged',Date.now());
  location.hash='explore';
}

function dashboard(enabled) {
  const el=$('analytics');
  el.hidden=!enabled;
  if(!enabled) { el.replaceChildren(); return; }
  const modes=[['taken','Seat occupancy'],['attended','Attendance'],['queued','Waitlist']];
  const maxWait=Math.max(1,...events.map(e=>e.queued));
  el.innerHTML=`<div class="chartHeader"><h3>Event analytics</h3>
    <select aria-label="Chart metric">${modes.map(([key,label])=>
      `<option value="${key}" ${key===chartMetric?'selected':''}>${label}</option>`).join('')}</select></div>
    <div class="bars">${events.slice().sort((a,b)=>b[chartMetric]-a[chartMetric]).map(e=>{
      const max=chartMetric==='attended'?e.taken:chartMetric==='taken'?e.capacity:maxWait;
      const n=e[chartMetric];
      return `<button data-action="roster" class="bar" data-event="${e.id}">
        <span>${escapeText(e.title)}</span><progress max="${max||1}" value="${n}"></progress>
        <span>${chartMetric==='queued' ? n+' waiting' : n+'/'+max+' · '+(max? Math.round(100*n/max)+'%':'—')}</span>
      </button>`;
    }).join('')}</div>`;
}
async function posterData(file) {
  if (file.size>8000000 || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('Select a JPG, PNG or WebP under 8 MB.');
  const image=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  canvas.width=1000; canvas.height=450;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#172441'; ctx.fillRect(0,0,1000,450);
  const scale=Math.min(1000/image.width,450/image.height);
  const w=image.width*scale,h=image.height*scale;
  ctx.drawImage(image,(1000-w)/2,(450-h)/2,w,h);
  image.close();
  return canvas.toDataURL('image/jpeg',0.86);
}

async function showTicket(e) {
  const target=$('pass');
  const pass=await api('tickets/'+e.ticket);
  if (!target?.isConnected) return;
  ticketData=pass;
  target.innerHTML=`<canvas aria-label="Ticket QR code"></canvas>
    <div><strong>${escapeText(pass.name)}</strong>
    <p>Show this code to the organizer at entry.</p>
    <button class="secondary" id="saveQR">Save QR code</button>
    ${pass.arrival?'<button class="primary" data-action="certificate">Certificate</button>':''}</div>`;
  const canvas=target.querySelector('canvas');
  const unit=10;
  canvas.width=canvas.height=(pass.matrix.length+8)*unit;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#000';
  pass.matrix.forEach((line,y)=>line.forEach((bit,x)=>{if(bit)ctx.fillRect((x+4)*unit,(y+4)*unit,unit,unit)}));
  $('saveQR').onclick=()=>{
    const a=document.createElement('a');
    a.download=ticketCode(e.ticket)+'.png';a.href=canvas.toDataURL();a.click();
  };
}
function certificate(e) {
  if (!ticketData?.arrival || ticketData.event_id!==e.id) return;
  $('report').innerHTML=`<section class="award">
    <strong>CampusLoop · Student activities</strong>
    <h1>Certificate of participation</h1>
    <p>This certifies that</p>
    <h2>${escapeText(ticketData.name)}</h2>
    <p>participated in <b>${escapeText(e.title)}</b></p>
    <p>${dateText(e.starts)} · ${escapeText(e.venue)}</p>
    <small>Attendance recorded ${localISO(ticketData.arrival).replace('T',' ')} IST · ${ticketCode(e.ticket)}</small>
    </section>`;
  window.print();
}

function stopCamera() {
  cameraVersion++;
  camera?.getTracks().forEach(track=>track.stop());
  camera=null;
}
function scanScreen(id) {
  openDialog('scanner',id,'Scan attendance',`<p>${escapeText(findEvent(id).title)}</p>
    <video muted playsinline hidden></video>
    <div class="chips"><button data-action="camera" class="primary">Use camera</button>
    <button data-action="roster" class="secondary">Manual attendance</button></div>
    <label class="qrUpload">Read a saved CampusLoop QR image
      <input id="qrFile" type="file" accept="image/png"></label>
    <p id="scanFeedback" role="status"></p>
    <p>You can also use a USB QR scanner in this field and press Enter.</p>
    <input class="lookup" id="scanText" autocomplete="off" placeholder="Scan ticket code" aria-label="Scanned ticket code">`);
  $('qrFile').onchange=async event=>{
    const file=event.target.files[0];
    if(!file)return;
    try {
      const code=await readSavedQR(file);
      if(dialog?.type==='scanner' && dialog.id===id) await processScan(id,code);
    } catch(error) { showError(error); }
    event.target.value='';
  };
  $('scanText').onkeydown=async event=>{
    if(event.key==='Enter') {
      const code=event.target.value.trim();event.target.value='';
      await processScan(id,code);
    }
  };
}
async function processScan(id,code) {
  const out=$('scanFeedback');
  try {
    const result=await api('events/'+id+'/scan','POST',{code});
    out.textContent='Checked in · '+result.name;
    out.className='success';
    await refresh();
  } catch(error) { out.textContent=error.message;out.className='failure'; }
}
async function enableCamera(id) {
  stopCamera();
  const version=cameraVersion;
  if (!window.BarcodeDetector || !navigator.mediaDevices ||
      !(await BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
    throw Error('Camera scanning is unavailable here. Try Chrome on Android over HTTPS, a USB scanner or Manual attendance.');
  }
  const detector=new BarcodeDetector({formats:['qr_code']});
  const video=document.querySelector('#content video');
  if(!video || version!==cameraVersion)return;
  const feed=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});
  if(version!==cameraVersion){ feed.getTracks().forEach(t=>t.stop()); return; }
  camera=feed;
  video.hidden=false;video.srcObject=feed;
  try {
    await video.play();
    let previous='';
    while(version===cameraVersion) {
      const [found]=await detector.detect(video);
      if(version!==cameraVersion)break;
      if(found && previous!==found.rawValue)await processScan(id,found.rawValue);
      previous=found?.rawValue || '';
      await new Promise(resolve=>setTimeout(resolve,450));
    }
  } finally { if(version===cameraVersion)stopCamera(); }
}

// Offline reader for the original square PNG from Save QR code (version 3-M).
// Camera photos need a full decoder, provided by BarcodeDetector on supported devices.
async function readSavedQR(file) {
  if(file.size>4000000) throw Error('Use the original ticket PNG.');
  const image=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=370;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0,370,370);
  image.close();
  const pixels=ctx.getImageData(0,0,370,370).data;
  const masks=[
    (r,c)=>(r+c)%2, r=>r%2, (r,c)=>c%3, (r,c)=>(r+c)%3,
    (r,c)=>(Math.floor(r/2)+Math.floor(c/3))%2,
    (r,c)=>r*c%2+r*c%3, (r,c)=>(r*c%2+r*c%3)%2, (r,c)=>((r+c)%2+r*c%3)%2
  ];
  for (const mask of masks) {
    let bits='',up=true;
    for(let x=28;x>0;x-=2) {
      if(x===6)x--;
      for(let y=0;y<29;y++) {
        const r=up?28-y:y;
        for(const c of [x,x-1]) {
          if(r===6 || c===6 || (r<9 && (c<9 || c>=21)) || (c<9 && r>=21) ||
            (r>=20 && r<=24 && c>=20 && c<=24))continue;
          const index=4*((r*10+45)*370+c*10+45);
          bits+=Number((pixels[index]<128)!==(mask(r,c)===0));
        }
      }
      up=!up;
    }
    if(parseInt(bits.slice(0,4),2)!==4 || parseInt(bits.slice(4,12),2)!==35)continue;
    let text='';
    for(let i=12;i<292;i+=8)text+=String.fromCharCode(parseInt(bits.slice(i,i+8),2));
    if(/^CL-[A-F0-9]{32}$/.test(text))return text;
  }
  throw Error('Choose an unedited PNG downloaded using Save QR code.');
}
