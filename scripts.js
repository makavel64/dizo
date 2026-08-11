// scripts.js — client-side interactions for demo site

document.addEventListener('DOMContentLoaded', () => {
  const y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear();

  const input = document.getElementById('file-input');
  const preview = document.getElementById('preview');
  const progressWrap = document.getElementById('upload-progress');
  const progressBar = document.getElementById('uploadProgress');
  const progressPercent = document.getElementById('uploadPercent');

  if (input && preview) {
    input.addEventListener('change', () => {
      preview.innerHTML = '';
      const files = Array.from(input.files).slice(0, 12);

      files.forEach(file => {
        if (!file.type.startsWith('image/')) return;
        const img = document.createElement('img');
        img.alt = file.name;
        const reader = new FileReader();
        reader.onload = e => { img.src = e.target.result };
        reader.readAsDataURL(file);
        preview.appendChild(img);
      });

      // upload with progress using XHR
      const xhr = new XMLHttpRequest();
      const form = new FormData();
      files.forEach(f => form.append('files', f));
      xhr.open('POST', '/api/uploads');
      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) return;
        const pct = Math.round((e.loaded / e.total) * 100);
        if (progressWrap) progressWrap.style.display = 'flex';
        if (progressBar) progressBar.value = pct;
        if (progressPercent) progressPercent.textContent = pct + '%';
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try { const json = JSON.parse(xhr.responseText); console.log('Uploaded', json.files); }
          catch(e){}
        } else {
          console.error('Upload failed', xhr.status);
          alert('Upload failed');
        }
        setTimeout(()=>{ if (progressWrap) progressWrap.style.display='none'; if (progressBar) progressBar.value=0; if (progressPercent) progressPercent.textContent='0%'; }, 800);
      };
      xhr.onerror = () => { alert('Upload error'); };
      xhr.send(form);
    });
  }

  // booking form -> POST to backend with simple client-side validation
  const bookingForm = document.getElementById('booking-form');
  if (bookingForm) {
    bookingForm.addEventListener('submit', async e => {
      e.preventDefault();
      const data = {
        name: bookingForm.name.value.trim(),
        email: bookingForm.email.value.trim(),
        date: bookingForm.date.value,
        message: bookingForm.message.value.trim()
      };
      if (!data.name || !data.email || !data.date) return alert('Please complete required fields');
      try {
        const res = await fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        const json = await res.json();
        if (json.success) { alert('Thanks ' + data.name + '! Booking request submitted.'); bookingForm.reset(); }
        else alert('Booking failed: ' + (json.error || 'Unknown'));
      } catch (err) { console.error(err); alert('Network error sending booking.'); }
    });
  }
});
