// Admin UI with JWT refresh, logout, batch delete and improved listings

async function attemptRefresh(){
  const refreshToken = localStorage.getItem('adminRefresh');
  if(!refreshToken) return false;
  try{
    const res = await fetch('/api/admin/refresh',{ method: 'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ refreshToken }) });
    if(!res.ok) return false;
    const json = await res.json();
    if(json.success && json.token){ localStorage.setItem('adminToken', json.token); return true; }
  }catch(e){}
  return false;
}

async function fetchJSON(url, opts){
  opts = opts || {};
  const headers = Object.assign({}, opts.headers || {});
  const token = localStorage.getItem('adminToken');
  if(token) headers['Authorization'] = 'Bearer ' + token;
  let res = await fetch(url, Object.assign({}, opts, { headers }));
  if(res.status === 401){
    const ok = await attemptRefresh();
    if(ok){ headers['Authorization'] = 'Bearer ' + localStorage.getItem('adminToken'); res = await fetch(url, Object.assign({}, opts, { headers })); }
  }
  if(!res.ok) throw new Error('Request failed: ' + res.status);
  return res.json();
}

function escapeHtml(s){ return (''+s).replace(/[&<>"']/g,function(c){return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":"&#39;" }[c] }) }

// Toast helper
function showToast(msg, type='success'){
  const t = document.getElementById('toast');
  if(!t) return alert(msg);
  t.className = 'toast '+(type==='error'?'error':'success');
  t.textContent = msg;
  t.style.display = 'block';
  setTimeout(()=>{ t.style.display='none' }, 4000);
}

async function loadBookings(){
  const area = document.getElementById('bookings-area');
  try{
    const q = document.getElementById('q') ? document.getElementById('q').value : '';
    const page = window.__adminPage || 1;
    const per = 10;
    const params = new URLSearchParams({ q, page, per });
    const json = await fetchJSON('/api/admin/bookings?' + params.toString());
    if(!json.success) throw new Error('Failed');
    const bookings = json.bookings;
    if(!bookings.length){ area.innerHTML='<p>No bookings</p>'; return }
    const rows = bookings.map(b=>`<tr><td><input type="checkbox" class="sel-book" value="${b.id}"></td><td>${b.id}</td><td>${escapeHtml(b.name)}</td><td>${escapeHtml(b.email)}</td><td>${escapeHtml(b.date)}</td><td>${escapeHtml(b.message)}</td><td><button data-id="${b.id}" class="del-book">Delete</button></td></tr>`).join('');
    area.innerHTML = `<table><thead><tr><th></th><th>ID</th><th>Name</th><th>Email</th><th>Date</th><th>Message</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
    area.querySelectorAll('.del-book').forEach(btn=>btn.addEventListener('click',delBooking));
    document.getElementById('pageInfo').textContent = json.page + ' / ' + Math.ceil(json.total/json.per || 1);
  }catch(err){ area.innerHTML='<p style="color:crimson">Error loading bookings (Check auth)</p>' }
}

async function delBooking(e){
  const id = e.currentTarget.dataset.id;
  if(!confirmAction('Delete booking '+id+'?')) return;
  try{
    await fetchJSON('/api/admin/bookings/'+id,{ method:'DELETE' });
    loadBookings();
  }catch(err){ showToast('Delete failed','error') }
}

async function loadUploads(){
  const area = document.getElementById('uploads-area');
  try{
    const json = await fetchJSON('/api/admin/uploads');
    if(!json.success) throw new Error('Failed');
    const files = json.files;
    if(!files.length){ area.innerHTML='<p>No uploads</p>'; return }
    const items = files.map(f=>`<div style="margin-bottom:0.5rem"><input type="checkbox" class="sel-upload" value="${escapeHtml(f.public_id)}"> <a href="${escapeHtml(f.url)}" target="_blank">${escapeHtml(f.original)}</a> <button data-file="${escapeHtml(f.public_id)}" class="del-file">Delete</button></div>`).join('');
    area.innerHTML = items;
    area.querySelectorAll('.del-file').forEach(btn=>btn.addEventListener('click',delFile));
  }catch(err){ area.innerHTML='<p style="color:crimson">Error loading uploads (Check auth)</p>' }
}

async function delFile(e){
  const file = e.currentTarget.dataset.file;
  if(!confirmAction('Delete file '+file+'?')) return;
  try{
    await fetchJSON('/api/admin/uploads/'+encodeURIComponent(file),{ method:'DELETE' });
    showToast('Deleted');
    loadUploads();
  }catch(err){ showToast('Delete failed','error') }
}

// login handling
const loginForm = document.getElementById('login-form');
if (loginForm) {
  loginForm.addEventListener('submit', async e => {
    e.preventDefault();
    const user = document.getElementById('admin-user').value;
    const pass = document.getElementById('admin-pass').value;
    try {
      const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user, pass }) });
      const json = await res.json();
      if (json.success && json.token) {
        localStorage.setItem('adminToken', json.token);
        if (json.refreshToken) localStorage.setItem('adminRefresh', json.refreshToken);
        document.getElementById('login-area').style.display = 'none';
        document.getElementById('panel').style.display = 'block';
        try { const payload = JSON.parse(atob(json.token.split('.')[1])); document.getElementById('adminUserLabel').textContent = payload.user || ''; } catch(e){}
        loadBookings();
        loadUploads();
      } else {
        document.getElementById('login-msg').textContent = 'Login failed';
      }
    } catch (err) { document.getElementById('login-msg').textContent = 'Network error' }
  });
}

// pagination/search handlers
document.getElementById('searchBtn')?.addEventListener('click', ()=>{ window.__adminPage = 1; loadBookings(); });
document.getElementById('prevPage')?.addEventListener('click', ()=>{ window.__adminPage = Math.max(1,(window.__adminPage||1)-1); loadBookings(); });
document.getElementById('nextPage')?.addEventListener('click', ()=>{ window.__adminPage = (window.__adminPage||1)+1; loadBookings(); });

// batch actions
async function batchDeleteBookings(){
  const checked = Array.from(document.querySelectorAll('.sel-book:checked')).map(i => Number(i.value));
  if (!checked.length) return showToast('No bookings selected','error');
  if (!confirmAction('Delete selected bookings?')) return;
  try{
    const res = await fetch('/api/admin/bookings/batch-delete',{ method:'POST', headers:{ 'Content-Type':'application/json', 'Authorization':'Bearer '+localStorage.getItem('adminToken') }, body: JSON.stringify({ ids: checked }) });
    const json = await res.json();
    if (json.success) { showToast('Deleted '+(json.removed||checked.length)+' booking(s)'); loadBookings(); } else showToast('Batch delete failed','error');
  }catch(e){ showToast('Batch delete error','error') }
}

async function batchDeleteUploads(){
  const checked = Array.from(document.querySelectorAll('.sel-upload:checked')).map(i => i.value);
  if (!checked.length) return showToast('No uploads selected','error');
  if (!confirmAction('Delete selected uploads?')) return;
  try{
    const res = await fetch('/api/admin/uploads/batch-delete',{ method:'POST', headers:{ 'Content-Type':'application/json', 'Authorization':'Bearer '+localStorage.getItem('adminToken') }, body: JSON.stringify({ ids: checked }) });
    const json = await res.json();
    if (json.success) { showToast('Deleted uploads'); loadUploads(); } else showToast('Batch delete failed','error');
  }catch(e){ showToast('Batch delete error','error') }
}

// refresh token
document.getElementById('refreshTokenBtn')?.addEventListener('click', async ()=>{
  const ok = await attemptRefresh();
  showToast(ok ? 'Token refreshed' : 'Refresh failed', ok ? 'success' : 'error');
});

// logout
document.getElementById('logoutBtn')?.addEventListener('click', async ()=>{
  const token = localStorage.getItem('adminToken');
  const refreshToken = localStorage.getItem('adminRefresh');
  if(!token || !refreshToken) { localStorage.removeItem('adminToken'); localStorage.removeItem('adminRefresh'); location.reload(); return; }
  try{
    await fetch('/api/admin/logout',{ method:'POST', headers:{ 'Content-Type':'application/json', 'Authorization':'Bearer '+token }, body: JSON.stringify({ refreshToken }) });
  }catch(e){}
  localStorage.removeItem('adminToken'); localStorage.removeItem('adminRefresh');
  document.getElementById('panel').style.display='none'; document.getElementById('login-area').style.display='block';
});

document.getElementById('delSelectedBookings')?.addEventListener('click', batchDeleteBookings);
document.getElementById('delSelectedUploads')?.addEventListener('click', batchDeleteUploads);

// show admin user label if logged
const adminUserLabel = document.getElementById('adminUserLabel');
if (localStorage.getItem('adminToken')) {
  try { const payload = JSON.parse(atob(localStorage.getItem('adminToken').split('.')[1])); document.getElementById('adminUserLabel').textContent = payload.user || ''; } catch(e){}
  document.getElementById('login-area').style.display='none'; document.getElementById('panel').style.display='block'; loadBookings(); loadUploads();
}
function confirmAction(message){ return confirm(message) }
