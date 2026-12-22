let allGps = [];
let currentRecords = [];

function showAlert(msg, type = 'success') {
  const box = document.getElementById('alertBox');
  box.textContent = msg;
  box.className = `rounded-lg px-4 py-3 text-sm font-medium ${
    type === 'error'
      ? 'bg-red-50 text-red-700 border border-red-200'
      : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
  }`;
  box.classList.remove('hidden');
  setTimeout(() => box.classList.add('hidden'), 4500);
}

async function initFilters() {
  try {
    const res = await fetch('/api/filters');
    const data = await res.json();
    allGps = data.gps || [];

    const gpSelect = document.getElementById('gpFilter');
    gpSelect.innerHTML = '<option value="ALL">All GPs</option>';
    allGps.forEach((g) => {
      const opt = document.createElement('option');
      opt.value = g.gpName;
      opt.textContent = g.gpName;
      gpSelect.appendChild(opt);
    });

    const monthSelect = document.getElementById('monthFilter');
    monthSelect.innerHTML = '<option value="ALL">All Months (Apr–Nov 2026)</option>';
    (data.months || []).forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      monthSelect.appendChild(opt);
    });

    populateSubcentres('ALL');
    loadRecords();
  } catch (err) {
    showAlert('Failed to load filters: ' + err.message, 'error');
  }
}

function populateSubcentres(gpValue) {
  const scSelect = document.getElementById('subcentreFilter');
  scSelect.innerHTML = '<option value="ALL">All Sub-Centres</option>';

  const list =
    gpValue === 'ALL'
      ? Array.from(new Set(allGps.flatMap((g) => g.subcentres))).sort()
      : (allGps.find((g) => g.gpName === gpValue)?.subcentres || []);

  list.forEach((sc) => {
    const opt = document.createElement('option');
    opt.value = sc;
    opt.textContent = sc;
    scSelect.appendChild(opt);
  });
}

document.getElementById('gpFilter').addEventListener('change', (e) => {
  populateSubcentres(e.target.value);
});

async function loadRecords() {
  const gp = document.getElementById('gpFilter').value;
  const subcentre = document.getElementById('subcentreFilter').value;
  const month = document.getElementById('monthFilter').value;

  const params = new URLSearchParams({ gp, subcentre, month });
  const res = await fetch('/api/records?' + params.toString());
  const data = await res.json();
  currentRecords = data.records || [];
  renderTable(currentRecords);
}

function renderTable(records) {
  const tbody = document.getElementById('tableBody');
  const verifiedCount = records.filter((r) => r.isLocked).length;
  const pendingCount = records.length - verifiedCount;
  const totalBirths = records.reduce((sum, r) => sum + (Number(r.totalLiveBirth) || 0), 0);

  document.getElementById('statTotal').textContent = records.length;
  document.getElementById('statVerified').textContent = verifiedCount;
  document.getElementById('statPending').textContent = pendingCount;
  document.getElementById('statBirths').textContent = totalBirths;

  if (!records.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="13" class="px-4 py-10 text-center text-slate-500">
          No records found. Click <strong>Admin Upload Excel</strong> to upload the report file once.
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = records
    .map((r) => {
      const badge = r.isLocked
        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
             <i class="fa-solid fa-lock"></i> ${r.status}
           </span>`
        : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
             Pending
           </span>`;

      const actions = r.isLocked
        ? `<button onclick="unlockRow('${r._id}')" class="px-2.5 py-1 text-xs font-semibold rounded bg-slate-700 hover:bg-slate-800 text-white">
             <i class="fa-solid fa-unlock mr-1"></i> Unlock
           </button>`
        : `<div class="flex items-center justify-center gap-1">
             <button onclick="verifyOk('${r._id}')" class="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white">
               OK
             </button>
             <button onclick="openEditModal('${r._id}')" class="px-2.5 py-1 text-xs font-semibold rounded bg-blue-600 hover:bg-blue-700 text-white">
               Update
             </button>
           </div>`;

      return `
        <tr class="${r.isLocked ? 'bg-emerald-50/30' : 'hover:bg-slate-50'}">
          <td class="px-3 py-2.5 font-medium text-slate-700 whitespace-nowrap">${r.month}</td>
          <td class="px-3 py-2.5 whitespace-nowrap">${r.gpName}</td>
          <td class="px-3 py-2.5 font-semibold text-slate-800 whitespace-nowrap">${r.subcentreName}</td>
          <td class="px-2 py-2.5 text-center">${r.govtNormal}</td>
          <td class="px-2 py-2.5 text-center">${r.govtCDelivery}</td>
          <td class="px-2 py-2.5 text-center">${r.privateNormal}</td>
          <td class="px-2 py-2.5 text-center">${r.privateCDelivery}</td>
          <td class="px-2 py-2.5 text-center">${r.trainedDai}</td>
          <td class="px-2 py-2.5 text-center">${r.untrainedDai}</td>
          <td class="px-3 py-2.5 text-center font-bold bg-emerald-50/60 text-emerald-900">${r.totalLiveBirth}</td>
          <td class="px-3 py-2.5 text-xs text-slate-600">${r.remarks || ''}</td>
          <td class="px-3 py-2.5 text-center whitespace-nowrap">${badge}</td>
          <td class="px-3 py-2.5 text-center whitespace-nowrap">${actions}</td>
        </tr>`;
    })
    .join('');
}

async function verifyOk(id) {
  if (!confirm('Confirm that this row data is correct? Once verified, it will be locked.')) return;
  const res = await fetch(`/api/records/${id}/verify`, { method: 'POST' });
  const data = await res.json();
  if (!res.ok) return showAlert(data.error || 'Error verifying row', 'error');
  showAlert('Row verified as OK and locked.');
  loadRecords();
}

async function unlockRow(id) {
  const password = prompt('Enter password to unlock this verified row:');
  if (password === null) return;
  const res = await fetch(`/api/records/${id}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json();
  if (!res.ok) return showAlert(data.error || 'Failed to unlock', 'error');
  showAlert('Row unlocked! You can now update and re-verify.');
  loadRecords();
}

// Upload Modal
function openUploadModal() {
  document.getElementById('uploadModal').classList.remove('hidden');
  document.getElementById('uploadModal').classList.add('flex');
}
function closeUploadModal() {
  document.getElementById('uploadModal').classList.add('hidden');
  document.getElementById('uploadModal').classList.remove('flex');
}

document.getElementById('uploadForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fileInput = document.getElementById('excelFile');
  if (!fileInput.files.length) return;

  const formData = new FormData();
  formData.append('file', fileInput.files[0]);
  formData.append('password', document.getElementById('uploadPassword').value);
  formData.append('replaceExisting', document.getElementById('replaceExisting').checked ? 'true' : 'false');

  const res = await fetch('/api/upload-excel', { method: 'POST', body: formData });
  const data = await res.json();
  if (!res.ok) return showAlert(data.error || 'Upload failed', 'error');
  closeUploadModal();
  showAlert(data.message);
  initFilters();
});

// Edit Modal
function recalcEditTotal() {
  const ids = [
    'editGovtNormal',
    'editGovtCDelivery',
    'editPrivateNormal',
    'editPrivateCDelivery',
    'editTrainedDai',
    'editUntrainedDai',
  ];
  const total = ids.reduce((s, id) => s + (Number(document.getElementById(id).value) || 0), 0);
  document.getElementById('editCalcTotal').textContent = total;
}

document.querySelectorAll('.edit-num').forEach((el) => el.addEventListener('input', recalcEditTotal));

function openEditModal(id) {
  const r = currentRecords.find((x) => x._id === id);
  if (!r) return;
  document.getElementById('editId').value = r._id;
  document.getElementById('editMeta').textContent = `${r.month}  |  ${r.gpName}  |  ${r.subcentreName}`;
  document.getElementById('editGovtNormal').value = r.govtNormal;
  document.getElementById('editGovtCDelivery').value = r.govtCDelivery;
  document.getElementById('editPrivateNormal').value = r.privateNormal;
  document.getElementById('editPrivateCDelivery').value = r.privateCDelivery;
  document.getElementById('editTrainedDai').value = r.trainedDai;
  document.getElementById('editUntrainedDai').value = r.untrainedDai;
  document.getElementById('editRemarks').value = r.remarks || '';
  recalcEditTotal();

  document.getElementById('editModal').classList.remove('hidden');
  document.getElementById('editModal').classList.add('flex');
}

function closeEditModal() {
  document.getElementById('editModal').classList.add('hidden');
  document.getElementById('editModal').classList.remove('flex');
}

document.getElementById('editForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('editId').value;
  const payload = {
    govtNormal: document.getElementById('editGovtNormal').value,
    govtCDelivery: document.getElementById('editGovtCDelivery').value,
    privateNormal: document.getElementById('editPrivateNormal').value,
    privateCDelivery: document.getElementById('editPrivateCDelivery').value,
    trainedDai: document.getElementById('editTrainedDai').value,
    untrainedDai: document.getElementById('editUntrainedDai').value,
    remarks: document.getElementById('editRemarks').value,
  };

  const res = await fetch(`/api/records/${id}/update-verify`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) return showAlert(data.error || 'Update failed', 'error');
  closeEditModal();
  showAlert('Record updated, verified, and locked.');
  loadRecords();
});

initFilters();
