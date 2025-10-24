// دالة لحساب المسافة
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return (R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2);
}

// ---------- واجهة الطلاب ----------
if (document.getElementById("map")) {
  const map = L.map("map").setView([30.0444, 31.2357], 15);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png").addTo(map);
  let userLoc = null;

  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition((pos) => {
      userLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      L.marker([userLoc.lat, userLoc.lng]).addTo(map).bindPopup("📍 موقعي الحالي").openPopup();
      map.setView([userLoc.lat, userLoc.lng], 15);
      loadDrivers();
    });
  } else loadDrivers();

  // تحميل السائقين
  async function loadDrivers() {
    try {
      const res = await axios.get("/api/drivers");
      const ul = document.getElementById("driversUl");
      ul.innerHTML = "";

      res.data.forEach((d) => {
        let distance = "";
        if (userLoc && d.location)
          distance = calculateDistance(userLoc.lat, userLoc.lng, d.location.lat, d.location.lng);

        const li = document.createElement("li");
        li.innerHTML = `
          <div class="driver-info">
            <strong>${d.name}</strong>
            <span>📍 ${d.area || "غير محددة"}</span>
            <span>📞 ${d.phone || "غير متوفر"}</span>
            <span>🚗 ${d.carNumber || "غير متوفر"}</span>
          </div>
          <div class="driver-meta">
            ${distance ? `<span class="distance">${distance} كم</span>` : ""}
          </div>
        `;
        li.onclick = () => openModal(d, distance);
        ul.appendChild(li);

        if (d.location)
          L.marker([d.location.lat, d.location.lng])
            .addTo(map)
            .bindPopup(`<b>${d.name}</b><br>📞 ${d.phone}<br>🚗 ${d.carNumber}<br>📍 ${d.area}`);
      });
    } catch (e) {
      console.error(e);
    }
  }
}

// ---------- نافذة التفاصيل ----------
const modal = document.getElementById("driverModal");
const closeModal = document.getElementById("closeModal");
if (closeModal) closeModal.onclick = () => modal.classList.add("hidden");

function openModal(driver, distance) {
  document.getElementById("modalName").textContent = `👤 ${driver.name}`;
  document.getElementById("modalPhone").textContent = `📞 ${driver.phone}`;
  document.getElementById("modalCar").textContent = `🚗 رقم السيارة: ${driver.carNumber}`;
  document.getElementById("modalArea").textContent = `📍 المنطقة: ${driver.area}`;
  document.getElementById("modalDistance").textContent = distance ? `📏 ${distance} كم` : "";
  document.getElementById("callDriver").href = `tel:${driver.phone}`;
  modal.classList.remove("hidden");
}

// ---------- واجهة السائق ----------
const driverForm = document.getElementById("driverForm");
if (driverForm) {
  driverForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = {
      name: document.getElementById("name").value,
      phone: document.getElementById("phone").value,
      carNumber: document.getElementById("carNumber").value,
      area: document.getElementById("area").value,
    };
    if (navigator.geolocation)
      navigator.geolocation.getCurrentPosition(async (pos) => {
        data.location = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        await saveDriver(data);
      });
    else await saveDriver(data);
  });
}

async function saveDriver(data) {
  try {
    await axios.post("/api/drivers", data);
    alert("✅ تم حفظ بياناتك بنجاح!");
    driverForm.reset();
  } catch (e) {
    alert("حدث خطأ أثناء حفظ البيانات.");
  }
}
