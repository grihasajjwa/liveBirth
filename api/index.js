require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const multer = require('multer');
const XLSX = require('xlsx');
const path = require('path');
const LiveBirthRecord = require('../models/LiveBirthRecord');

const app = express();
const LOCK_PASSWORD = String(process.env.LOCK_PASSWORD || '121');
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
  app.use(express.static(path.join(__dirname, '..', 'public')));
}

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

app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    res.status(500).json({ error: 'Database connection failed: ' + err.message });
  }
});

function toNum(val) {
  if (val === null || val === undefined || val === '') return 0;
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

// GET /api/filters
app.get('/api/filters', async (req, res) => {
  try {
    const subcentres = await LiveBirthRecord.distinct('subcentreName');
    const months = await LiveBirthRecord.distinct('lb1Month');
    subcentres.sort((a, b) => a.localeCompare(b));
    res.json({ subcentres, months: months.filter(Boolean) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/records
app.get('/api/records', async (req, res) => {
  try {
    const { subcentre, month } = req.query;
    const query = {};
    if (subcentre && subcentre !== 'ALL') query.subcentreName = subcentre;
    if (month && month !== 'ALL') query.lb1Month = month;

    const records = await LiveBirthRecord.find(query)
      .sort({ subcentreName: 1, rowOrder: 1 })
      .lean();
    res.json({ records });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/upload-excel — Parses 'LIVE BIRTH (2)' from LIVE BIRTH - Nimai (1).xlsx
app.post('/api/upload-excel', upload.single('file'), async (req, res) => {
  try {
    const { password, replaceExisting } = req.body;
    if (String(password) !== LOCK_PASSWORD) {
      return res.status(403).json({ error: 'Invalid password. Enter 121 to authorize upload.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select an Excel (.xlsx) file.' });
    }

    const existingCount = await LiveBirthRecord.countDocuments();
    if (existingCount > 0 && replaceExisting !== 'true') {
      return res.status(409).json({
        error: 'Data is already uploaded and locked. Check "Replace existing data" to re-upload.',
      });
    }

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames.find(
      (n) => n.trim().toLowerCase() === 'live birth (2)'
    );
    if (!sheetName) {
      return res.status(400).json({
        error: `Sheet "LIVE BIRTH (2)" not found. Found sheets: ${workbook.SheetNames.join(', ')}`,
      });
    }

    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    const docs = [];

    let currentSC = '';
    let rowOrder = 0;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const col0 = String(row[0] ?? '').trim();

      if (col0.toLowerCase().startsWith('name of the sc:')) {
        currentSC = col0.split(':').slice(1).join(':').trim();
        rowOrder = 0;
        continue;
      }

      if (!currentSC) continue;
      if (!col0 || col0.toLowerCase() === 'month') continue;
      if (col0.toLowerCase() === 'total') {
        currentSC = '';
        continue;
      }

      rowOrder += 1;
      const lb1Month = col0;
      const lb1Count = toNum(row[1]);
      const mr1Month = String(row[2] ?? '').trim();
      const mr1Count = toNum(row[3]);
      const lb2Month = String(row[4] ?? '').trim();
      const lb2Count = toNum(row[5]);
      const mr2Month = String(row[6] ?? '').trim();
      const mr2Count = toNum(row[7]);

      const gapLbMr1 = row[9] !== '' ? toNum(row[9]) : lb1Count - mr1Count;
      const gapLbMr2 = row[10] !== '' ? toNum(row[10]) : lb2Count - mr2Count;
      const gapMr1Mr2 = row[11] !== '' ? toNum(row[11]) : mr1Count - mr2Count;

      docs.push({
        subcentreName: currentSC,
        rowOrder,
        lb1Month,
        lb1Count,
        mr1Month,
        mr1Count,
        lb2Month,
        lb2Count,
        mr2Month,
        mr2Count,
        gapLbMr1,
        gapLbMr2,
        gapMr1Mr2,
        remarks: '',
        status: 'Pending',
        isLocked: false,
        verifiedAt: null,
        updatedByClient: false,
        originalSnapshot: {
          lb1Count,
          mr1Count,
          lb2Count,
          mr2Count,
          gapLbMr1,
          gapLbMr2,
          gapMr1Mr2,
        },
      });
    }

    if (docs.length === 0) {
      return res.status(400).json({ error: 'No valid Sub-Centre rows found inside "LIVE BIRTH (2)".' });
    }

    if (existingCount > 0 && replaceExisting === 'true') {
      await LiveBirthRecord.deleteMany({});
    }

    await LiveBirthRecord.insertMany(docs, { ordered: false });
    const scCount = new Set(docs.map((d) => d.subcentreName)).size;
    res.json({
      message: `Imported ${docs.length} monthly rows across ${scCount} Sub-Centres from "${sheetName}".`,
      count: docs.length,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/records/:id/verify
app.post('/api/records/:id/verify', async (req, res) => {
  try {
    const record = await LiveBirthRecord.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Record not found.' });
    if (record.isLocked) {
      return res.status(423).json({ error: 'This row is already verified and locked.' });
    }
    record.status = 'Verified OK';
    record.isLocked = true;
    record.verifiedAt = new Date();
    await record.save();
    res.json({ message: 'Row verified as OK and locked.', record });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/records/:id/update-verify
app.put('/api/records/:id/update-verify', async (req, res) => {
  try {
    const record = await LiveBirthRecord.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Record not found.' });
    if (record.isLocked) {
      return res.status(423).json({ error: 'Row is locked. Unlock with password 121 first.' });
    }

    const lb1Count = toNum(req.body.lb1Count);
    const mr1Count = toNum(req.body.mr1Count);
    const lb2Count = toNum(req.body.lb2Count);
    const mr2Count = toNum(req.body.mr2Count);
    const remarks = String(req.body.remarks ?? '').trim();

    record.lb1Count = lb1Count;
    record.mr1Count = mr1Count;
    record.lb2Count = lb2Count;
    record.mr2Count = mr2Count;
    record.gapLbMr1 = lb1Count - mr1Count;
    record.gapLbMr2 = lb2Count - mr2Count;
    record.gapMr1Mr2 = mr1Count - mr2Count;
    record.remarks = remarks || 'Updated & Verified';
    record.status = 'Updated & Verified';
    record.updatedByClient = true;
    record.isLocked = true;
    record.verifiedAt = new Date();

    await record.save();
    res.json({ message: 'Row updated, verified, and locked.', record });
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
    const record = await LiveBirthRecord.findById(req.params.id);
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
    const records = await LiveBirthRecord.find()
      .sort({ subcentreName: 1, rowOrder: 1 })
      .lean();

    const data = records.map((r, i) => ({
      'Sl. No.': i + 1,
      'Name of the SC': r.subcentreName,
      'LB1 Month': r.lb1Month,
      'Live Birth (MR1 Cohort)': r.lb1Count,
      'MR1 Month': r.mr1Month,
      MR1: r.mr1Count,
      'LB2 Month': r.lb2Month,
      'Live Birth (MR2 Cohort)': r.lb2Count,
      'MR2 Month': r.mr2Month,
      MR2: r.mr2Count,
      'Gap (LB & MR1)': r.gapLbMr1,
      'Gap (LB & MR2)': r.gapLbMr2,
      'Gap (MR1 & MR2)': r.gapMr1Mr2,
      Remarks: r.remarks,
      Status: r.status,
      Locked: r.isLocked ? 'Yes' : 'No',
      'Verified At': r.verifiedAt ? new Date(r.verifiedAt).toLocaleString('en-IN') : '',
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Verified_LiveBirth_MR');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', 'attachment; filename="LiveBirth_MR_Verified_Report.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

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

module.exports = app;
