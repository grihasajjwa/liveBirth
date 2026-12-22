require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const multer = require('multer');
const XLSX = require('xlsx');
const path = require('path');
const DeliveryRecord = require('../models/DeliveryRecord');

const app = express();
const LOCK_PASSWORD = String(process.env.LOCK_PASSWORD || '121');
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve static files when running locally
if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
  app.use(express.static(path.join(__dirname, '..', 'public')));
}

// Cached MongoDB connection for Vercel Serverless
let cachedDb = global.mongooseConn;
if (!cachedDb) {
  cachedDb = global.mongooseConn = { conn: null, promise: null };
}

async function connectDB() {
  if (cachedDb.conn) return cachedDb.conn;
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not defined in Environment Variables.');
  }
  if (!cachedDb.promise) {
    cachedDb.promise = mongoose.connect(uri, { bufferCommands: false }).then((m) => m);
  }
  cachedDb.conn = await cachedDb.promise;
  return cachedDb.conn;
}

// Middleware to ensure DB connection on every /api request
app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    res.status(500).json({ error: 'Database connection failed: ' + err.message });
  }
});

const MONTH_SHEETS = [
  { name: 'April 2026 Report', label: 'April 2026', order: 1 },
  { name: 'May 2026 Report', label: 'May 2026', order: 2 },
  { name: 'June 2026 Report', label: 'June 2026', order: 3 },
  { name: 'July 2026 Report', label: 'July 2026', order: 4 },
  { name: 'August 2026 Report', label: 'August 2026', order: 5 },
  { name: 'Sept 2026 Report', label: 'September 2026', order: 6 },
  { name: 'October 2026 Report', label: 'October 2026', order: 7 },
  { name: 'November 2026 Report', label: 'November 2026', order: 8 },
];

function toNum(val) {
  if (val === null || val === undefined || val === '' || String(val).toLowerCase().includes('not found')) {
    return 0;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

// GET /api/filters
app.get('/api/filters', async (req, res) => {
  try {
    const records = await DeliveryRecord.find({}, 'gpName subcentreName month monthOrder').lean();
    const gpMap = {};
    const monthMap = {};

    records.forEach((r) => {
      if (!gpMap[r.gpName]) gpMap[r.gpName] = new Set();
      gpMap[r.gpName].add(r.subcentreName);
      monthMap[r.month] = r.monthOrder;
    });

    const gps = Object.keys(gpMap).sort().map((gp) => ({
      gpName: gp,
      subcentres: Array.from(gpMap[gp]).sort(),
    }));
    const months = Object.keys(monthMap).sort((a, b) => monthMap[a] - monthMap[b]);

    res.json({ gps, months, totalRecords: records.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/records
app.get('/api/records', async (req, res) => {
  try {
    const { gp, subcentre, month } = req.query;
    const query = {};
    if (gp && gp !== 'ALL') query.gpName = gp;
    if (subcentre && subcentre !== 'ALL') query.subcentreName = subcentre;
    if (month && month !== 'ALL') query.month = month;

    const records = await DeliveryRecord.find(query)
      .sort({ monthOrder: 1, gpName: 1, slNo: 1, subcentreName: 1 })
      .lean();

    res.json({ records });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/upload-excel
app.post('/api/upload-excel', upload.single('file'), async (req, res) => {
  try {
    const { password, replaceExisting } = req.body;
    if (String(password) !== LOCK_PASSWORD) {
      return res.status(403).json({ error: 'Invalid password. Enter 121 to authorize upload.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select an Excel (.xlsx) file.' });
    }

    const existingCount = await DeliveryRecord.countDocuments();
    if (existingCount > 0 && replaceExisting !== 'true') {
      return res.status(409).json({
        error: 'Data is already uploaded and locked. Check "Replace existing data" if you want to re-upload.',
      });
    }

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const docs = [];

    for (const sheetMeta of MONTH_SHEETS) {
      const sheet = workbook.Sheets[sheetMeta.name];
      if (!sheet) continue;

      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const col0 = String(row[0] ?? '').trim();
        const gpName = String(row[1] ?? '').trim();
        const subcentreName = String(row[2] ?? '').trim();

        if (!gpName || !subcentreName) continue;
        if (col0.toLowerCase().includes('subtotal') || col0.toLowerCase().includes('total')) continue;
        if (gpName.toLowerCase() === 'gp name') continue;

        const govtNormal = toNum(row[3]);
        const govtCDelivery = toNum(row[4]);
        const privateNormal = toNum(row[5]);
        const privateCDelivery = toNum(row[6]);
        const trainedDai = toNum(row[7]);
        const untrainedDai = toNum(row[8]);
        const calcTotal =
          govtNormal + govtCDelivery + privateNormal + privateCDelivery + trainedDai + untrainedDai;
        const totalLiveBirth = row[9] !== '' ? toNum(row[9]) : calcTotal;
        const remarks = String(row[10] ?? '').trim();

        docs.push({
          month: sheetMeta.label,
          monthOrder: sheetMeta.order,
          slNo: toNum(col0),
          gpName,
          subcentreName,
          govtNormal,
          govtCDelivery,
          privateNormal,
          privateCDelivery,
          trainedDai,
          untrainedDai,
          totalLiveBirth: totalLiveBirth || calcTotal,
          remarks,
          status: 'Pending',
          isLocked: false,
          verifiedAt: null,
          updatedByClient: false,
          originalSnapshot: {
            govtNormal,
            govtCDelivery,
            privateNormal,
            privateCDelivery,
            trainedDai,
            untrainedDai,
            totalLiveBirth: totalLiveBirth || calcTotal,
            remarks,
          },
        });
      }
    }

    if (docs.length === 0) {
      return res.status(400).json({ error: 'No valid monthly delivery rows found in the uploaded file.' });
    }

    if (existingCount > 0 && replaceExisting === 'true') {
      await DeliveryRecord.deleteMany({});
    }

    await DeliveryRecord.insertMany(docs, { ordered: false });
    res.json({
      message: `Successfully imported ${docs.length} subcentre monthly records across ${MONTH_SHEETS.length} months.`,
      count: docs.length,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/records/:id/verify
app.post('/api/records/:id/verify', async (req, res) => {
  try {
    const record = await DeliveryRecord.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Record not found.' });
    if (record.isLocked) {
      return res.status(423).json({ error: 'This row is already verified and locked.' });
    }
    record.status = 'Verified OK';
    record.isLocked = true;
    record.verifiedAt = new Date();
    await record.save();
    res.json({ message: 'Record verified as OK and locked.', record });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/records/:id/update-verify
app.put('/api/records/:id/update-verify', async (req, res) => {
  try {
    const record = await DeliveryRecord.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Record not found.' });
    if (record.isLocked) {
      return res.status(423).json({ error: 'Row is locked. Unlock with password 121 first.' });
    }

    const govtNormal = toNum(req.body.govtNormal);
    const govtCDelivery = toNum(req.body.govtCDelivery);
    const privateNormal = toNum(req.body.privateNormal);
    const privateCDelivery = toNum(req.body.privateCDelivery);
    const trainedDai = toNum(req.body.trainedDai);
    const untrainedDai = toNum(req.body.untrainedDai);
    const remarks = String(req.body.remarks ?? '').trim();

    record.govtNormal = govtNormal;
    record.govtCDelivery = govtCDelivery;
    record.privateNormal = privateNormal;
    record.privateCDelivery = privateCDelivery;
    record.trainedDai = trainedDai;
    record.untrainedDai = untrainedDai;
    record.totalLiveBirth =
      govtNormal + govtCDelivery + privateNormal + privateCDelivery + trainedDai + untrainedDai;
    record.remarks = remarks || 'Updated & Verified';
    record.status = 'Updated & Verified';
    record.updatedByClient = true;
    record.isLocked = true;
    record.verifiedAt = new Date();

    await record.save();
    res.json({ message: 'Record updated, verified, and locked.', record });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/records/:id/unlock
app.post('/api/records/:id/unlock', async (req, res) => {
  try {
    const { password } = req.body;
    if (String(password) !== LOCK_PASSWORD) {
      return res.status(403).json({ error: 'Incorrect password! Only password 121 can unlock.' });
    }
    const record = await DeliveryRecord.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Record not found.' });
    record.isLocked = false;
    await record.save();
    res.json({ message: 'Row unlocked. You can now edit and re-verify.', record });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/export
app.get('/api/export', async (req, res) => {
  try {
    const records = await DeliveryRecord.find()
      .sort({ monthOrder: 1, gpName: 1, slNo: 1 })
      .lean();

    const data = records.map((r, i) => ({
      'Sl. No.': i + 1,
      Month: r.month,
      'GP Name': r.gpName,
      'Name of the Subcentre': r.subcentreName,
      'Govt. Normal': r.govtNormal,
      'Govt. C-Delivery': r.govtCDelivery,
      'Private Normal': r.privateNormal,
      'Private C-Delivery': r.privateCDelivery,
      'Trained Dai': r.trainedDai,
      'Untrained Dai': r.untrainedDai,
      'Total Live Birth': r.totalLiveBirth,
      Remarks: r.remarks,
      Status: r.status,
      Locked: r.isLocked ? 'Yes' : 'No',
      'Verified At': r.verifiedAt ? new Date(r.verifiedAt).toLocaleString('en-IN') : '',
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Verified_Report');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', 'attachment; filename="SubCentre_Verified_Report_2026.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Local server mode
if (!process.env.VERCEL && require.main === module) {
  const PORT = process.env.PORT || 5000;
  connectDB()
    .then(() => {
      app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
    })
    .catch((err) => {
      console.error('MongoDB connection error:', err.message);
      process.exit(1);
    });
}

// Export Express app for Vercel Serverless
module.exports = app;
