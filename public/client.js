// client.js
// مشترك بين الصفحات. يحتوي دوال initStudentPage و initDriverPage

const socket = io();

// أدوات مساعدة
function el(id){ return document.getElementById(id); }
function createTelLink(phone){ return `tel:${phone}`; }

// ================== صفحة الطلاب ==================
function initStudentPage(){
  // عناصر
  const btn = el('requestCarBtn');
  const driversUl = el('driversUl');
  let map, markers = {}, studentMarker = null;

  // تهيئة الخريطة
  function initMap() {
    const defaultLoc = { lat: 30.0444, lng: 31.2357 }; // افتراضي: القاهرة — عدّل عند الحاجة
    map = new google.maps.Map(document.getElementById('map'), {
      center: defaultLoc,
      zoom: 16
    });

    // نحاول الحصول على موقع الطالب
    if(navigator.geolocation){
      navigator.geolocation.getCurrentPosition(pos => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        map.setCenter(p);
        studentMarker = new google.maps.Marker({ position: p, map, label: 'أنت', title: 'موقعي' });
      }, ()=>{ /* رفض الإذن أو خطأ */ });
    }
  }

  initMap();

  // عند طلب الزر عرض السائقين (تركيز على الخريطة أو فتح القائمة)
  btn.addEventListener('click', async () => {
    // طلب السائقين من السيرفر
    fetch('/api/drivers')
      .then(r => r.json())
      .then(list => {
        // تظهير القائمة وتوسيط الخريطة لآخر سائق إن وُجد
        if(list.length === 0){
          alert('لا يوجد سائقون مسجلون حالياً.');
          return;
        }
        // نقوم بعرضهم داخل القائمة والخريطة
        renderDrivers(list);
        // نوسّع الخريطة لتضم جميع العلامات
        const bounds = new google.maps.LatLngBounds();
        list.forEach(d => { if(d.lat && d.lng) bounds.extend({lat:+d.lat,lng:+d.lng}); });
        if(!bounds.isEmpty) map.fitBounds(bounds);
      })
      .catch(()=> alert('حدث خطأ في جلب السائقين'));
  });

  // الاستماع للتحديثات الفورية عبر Socket.IO
  socket.on('drivers-list', (list) => renderDrivers(list));
  socket.on('new-driver', (driver) => {
    addOrUpdateDriverMarker(driver);
    prependDriverToList(driver);
  });
  socket.on('update-driver', (driver) => {
    addOrUpdateDriverMarker(driver);
    updateDriverInList(driver);
  });

  // عند فتح الصفحة نطلب قائمة السائقين الحالية
  socket.emit('request-drivers');

  function renderDrivers(list){
    driversUl.innerHTML = '';
    list.forEach(d => {
      prependDriverToList(d);
      addOrUpdateDriverMarker(d);
    });
  }

  function prependDriverToList(d){
    const li = document.createElement('li');
    li.id = 'driver-'+d._id;
    li.innerHTML = `
      <div>
        <div class="name">${escapeHtml(d.name)}</div>
        <div class="phone">${escapeHtml(d.phone)} · <span style="color:#666">${escapeHtml(d.area||'—')}</span></div>
      </div>
      <div>
        <a class="primary" style="padding:6px 8px;font-size:0.9rem" href="${createTelLink(d.phone)}">اتصل الآن</a>
      </div>
    `;
    // إذا عنصر موجود استبدل
    const existing = el('driver-'+d._id);
    if(existing) existing.replaceWith(li);
    else driversUl.prepend(li);
  }

  function updateDriverInList(d){
    const existing = el('driver-'+d._id);
    if(existing){
      existing.querySelector('.name').textContent = d.name;
      existing.querySelector('.phone').textContent = `${d.phone} · ${d.area || '—'}`;
    }
  }

  function addOrUpdateDriverMarker(d){
    if(!d._id) return;
    if(d.lat == null || d.lng == null) return;
    const pos = { lat: +d.lat, lng: +d.lng };
    if(markers[d._id]){
      markers[d._id].setPosition(pos);
    } else {
      const marker = new google.maps.Marker({
        position: pos,
        map,
        title: d.name,
        label: { text: d.name, color: '#fff' }
      });
      const infow = new google.maps.InfoWindow({
        content: `<div><strong>${escapeHtml(d.name)}</strong><br/>${escapeHtml(d.phone)}<br/><a href="${createTelLink(d.phone)}">اتصل الآن</a></div>`
      });
      marker.addListener('click', () => infow.open(map, marker));
      markers[d._id] = marker;
    }
  }

  // Escape بسيط لمنع XSS
  function escapeHtml(s){
    if(!s) return '';
    return String(s)
      .replace(/&/g,'&amp;')
      .replace(/</g,'&lt;')
      .replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;')
      .replace(/'/g,'&#039;');
  }
}

// ================== صفحة السائق ==================
function initDriverPage(){
  const form = document.getElementById('driverForm');
  const status = document.getElementById('statusMsg');
  let driverId = null;
  let keepUpdating = false;
  let updateIntervalHandle = null;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('name').value.trim();
    const phone = document.getElementById('phone').value.trim();
    const carNumber = document.getElementById('carNumber').value.trim();
    const area = document.getElementById('area').value.trim();

    if(!name || !phone || !carNumber){ alert('من فضلك املأ الحقول المطلوبة'); return; }

    // نحاول الحصول على الموقع الحالي أولاً
    if(!navigator.geolocation){
      alert('المتصفح لا يدعم تحديد الموقع.');
      return;
    }

    status.textContent = 'جاري إرسال البيانات...';
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;

      // نرسل إلى السيرفر
      try {
        const res = await fetch('/api/drivers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, phone, carNumber, area, lat, lng, status: 'available' })
        });
        const data = await res.json();
        if(data.success){
          driverId = data.driver._id;
          status.textContent = 'تم رفع البيانات بنجاح ✅ يتم الآن مشاركة موقعك مع الطلاب.';
          // الآن نبدأ بإرسال تحديثات الموقع كل 15 ثانية
          keepUpdating = true;
          startTracking();
        } else {
          status.textContent = 'حدث خطأ أثناء الرفع.';
        }
      } catch (err) {
        console.error(err);
        status.textContent = 'خطأ في الشبكة.';
      }
    }, (err) => {
      alert('فشل الحصول على الموقع. الرجاء السماح بمشاركة الموقع.');
      status.textContent = '';
    }, { enableHighAccuracy: true });
  });

  function startTracking(){
    if(!driverId) return;
    if(updateIntervalHandle) clearInterval(updateIntervalHandle);

    async function sendLocation(){
      if(!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        // نرسل إلى endpoint لتحديث الموقع
        try {
          await fetch(`/api/drivers/${driverId}/location`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lat, lng, status: 'available' })
          });
          // نرسل أيضاً عبر Socket.IO (اختياري)
          socket.emit('update-driver-location', { _id: driverId, lat, lng });
        } catch (err) {
          console.error('Error sending location', err);
        }
      });
    }

    // إرسال أول مرة الآن ثم كل 15 ثانية
    sendLocation();
    updateIntervalHandle = setInterval(sendLocation, 15000);
  }
}
