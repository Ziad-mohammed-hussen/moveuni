// server.js
// Backend بسيط باستخدام Express + Socket.IO + (اختياري) MongoDB.
// سيعمل حتى بدون MongoDB بواسطة ذاكرة داخلية.

require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const bodyParser = require('body-parser');
const { MongoClient, ObjectId } = require('mongodb');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

const PORT = process.env.PORT || 3000;

/**
 * Storage:
 * - إذا وُجد MONGO_URI يتصل بقاعدة بيانات MongoDB.
 * - خلاف ذلك يستخدم "in-memory" array (مناسب للتجربة المحلية).
 */
let db = null;
let driversCollection = null;
let useMongo = false;
const inMemoryDrivers = {}; // key: id -> driver object

async function initDB() {
  const uri = process.env.MONGO_URI;
  if (uri) {
    try {
      const client = new MongoClient(uri);
      await client.connect();
      db = client.db(process.env.MONGO_DB_NAME || 'moveuni_db');
      driversCollection = db.collection('drivers');
      useMongo = true;
      console.log('✅ متصل بقاعدة البيانات MongoDB');
    } catch (err) {
      console.error('خطأ في الاتصال بـ MongoDB:', err);
      useMongo = false;
    }
  } else {
    console.log('⚠️ لم يُحدد MONGO_URI. سيتم استخدام الذاكرة المؤقتة (in-memory).');
  }
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2,8);
}

/** API: احصل على جميع السائقين */
app.get('/api/drivers', async (req, res) => {
  try {
    if (useMongo) {
      const docs = await driversCollection.find({}).toArray();
      res.json(docs);
    } else {
      res.json(Object.values(inMemoryDrivers));
    }
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

/** API: تسجيل سائق جديد (يمكن استدعاؤه من drivers.html) */
app.post('/api/drivers', async (req, res) => {
  try {
    const { name, phone, carNumber, area, lat, lng, status } = req.body;
    const id = generateId();
    const driver = {
      _id: id,
      name,
      phone,
      carNumber,
      area,
      lat: lat ?? null,
      lng: lng ?? null,
      status: status ?? 'available',
      createdAt: new Date()
    };
    if (useMongo) {
      await driversCollection.insertOne(driver);
    } else {
      inMemoryDrivers[id] = driver;
    }
    // بعد الحفظ نرسل لكل العملاء عبر Socket.IO أن هناك سائق جديد
    io.emit('new-driver', driver);
    res.json({ success: true, driver });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

/** API: تحديث موقع السائق */
app.post('/api/drivers/:id/location', async (req, res) => {
  try {
    const id = req.params.id;
    const { lat, lng, status } = req.body;
    let updated = null;
    if (useMongo) {
      const result = await driversCollection.findOneAndUpdate(
        { _id: id },
        { $set: { lat, lng, status: status ?? 'available', updatedAt: new Date() } },
        { returnDocument: 'after' }
      );
      updated = result.value;
    } else {
      if (!inMemoryDrivers[id]) return res.status(404).json({ error: 'Not found' });
      inMemoryDrivers[id].lat = lat;
      inMemoryDrivers[id].lng = lng;
      if (status) inMemoryDrivers[id].status = status;
      inMemoryDrivers[id].updatedAt = new Date();
      updated = inMemoryDrivers[id];
    }
    // نبث التحديث لجميع المتصلين
    io.emit('update-driver', updated);
    res.json({ success: true, driver: updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

/** WebSocket: اتصال العملاء */
io.on('connection', (socket) => {
  console.log('Socket connected:', socket.id);

  // عند طلب العميل قائمة السائقين نرسلها
  socket.on('request-drivers', async () => {
    if (useMongo) {
      const docs = await driversCollection.find({}).toArray();
      socket.emit('drivers-list', docs);
    } else {
      socket.emit('drivers-list', Object.values(inMemoryDrivers));
    }
  });

  socket.on('disconnect', () => {
    // console.log('disconnected socket', socket.id);
  });
});

// تهيئة DB ثم تشغيل السيرفر
initDB().then(() => {
  server.listen(PORT, () => {
    console.log(`🚀 MoveUni server running on http://localhost:${PORT}`);
  });
});
