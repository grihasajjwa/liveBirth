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
  setTimeout(() => box.classList.add('hidden'), 5000);
}

async function initFilters() {
  try {
    const res = await fetch('/api/filters');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch filters');

    const scSelect = document.getElementById('subcentreFilter');
    scSelect.innerHTML = '<option value="ALL">All Sub-Centres</option>';
    (data.subcentres || []).forEach((sc) => {
      const opt = document.createElement('option');
      opt.value = sc;
      opt.textContent = sc;
      scSelect.appendChild(opt);
    });

    const mSelect = document.getElementById('monthFilter');
    mSelect.innerHTML = '<option value="ALL">All Months</option>';
    (data.months || []).forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      mSelect.appendChild(opt);
    });

    loadRecords();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function loadRecords() {
  try {
    const subcentre = document.getElementById('subcentreFilter').value;
    const month = document.getElementById('monthFilter').value;
    const params = new URLSearchParams({ subcentre, month });
    const res = await fetch('/api/records?' + params.toString());
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch records');
    currentRecords = data.records || [];
    renderTable(currentRecords);
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

function renderTable(records) {
  const tbody = document.getElementById('tableBody');
  const verifiedCount = records.filter((r) => r.isLocked).length;
  const pendingCount = records.length - verifiedCount;
  const totalMr1 = records.reduce((s, r) => s + (Number(r.mr1Count) || 0), 0);
  const totalMr2 = records.reduce((s, r) => s + (Number(r.mr2Count) || 0), 0);

  document.getElementById('statTotal').textContent = records.length;
  document.getElementById('statVerified').textContent = verifiedCount;
  document.getElementById('statPending').textContent = pendingCount;
  document.getElementById('statMr').textContent = `${totalMr1} / ${totalMr2}`;

  if (!records.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="15" class="px-4 py-10 text-center text-slate-500">
          No records found. Click <strong>Admin Upload Excel</strong> to upload <code>LIVE BIRTH - Nimai (1).xlsx</code> once.
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = records
    .map((r) => {
      const badge = r.isLocked
        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800"><i class="fa-solid fa-lock"></i> ${r.status}</span>`
        : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">Pending</span>`;

      const actions = r.isLocked
        ? `<button onclick="unlockRow('${r._id}')" class="px-2.5 py-1 text-xs font-semibold rounded bg-slate-700 hover:bg-slate-800 text-white"><i class="fa-solid fa-unlock mr-1"></i>Unlock</button>`
        : `<div class="flex items-center justify-center gap-1">
             <button onclick="verifyOk('${r._id}')" class="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white">OK</button>
             <button onclick="openEditModal('${r._id}')" class="px-2.5 py-1 text-xs font-semibold rounded bg-blue-600 hover:bg-blue-700 text-white">Update</button>
           </div>`;

      return `
        <tr class="${r.isLocked ? 'bg-emerald-50/30' : 'hover:bg-slate-50'}">
          <td class="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">${r.subcentreName}</td>
          <td class="px-2 py-2 whitespace-nowrap">${r.lb1Month}</td>
          <td class="px-2 py-2 text-center">${r.lb1Count}</td>
          <td class="px-2 py-2 whitespace-nowrap">${r.mr1Month}</td>
          <td class="px-2 py-2 text-center font-medium">${r.mr1Count}</td>
          <td class="px-2 py-2 whitespace-nowrap">${r.lb2Month}</td>
          <td class="px-2 py-2 text-center">${r.lb2Count}</td>
          <td class="px-2 py-2 whitespace-nowrap">${r.mr2Month}</td>
          <td class="px-2 py-2 text-center font-medium">${r.mr2Count}</td>
          <td class="px-2 py-2 text-center font-semibold bg-amber-50/50">${r.gapLbMr1}</td>
          <td class="px-2 py-2 text-center font-semibold bg-amber-50/50">${r.gapLbMr2}</td>
          <td class="px-2 py-2 text-center font-semibold bg-amber-50/50">${r.gapMr1Mr2}</td>
          <td class="px-3 py-2 text-xs text-slate-600">${r.remarks || ''}</td>
          <td class="px-3 py-2 text-center whitespace-nowrap">${badge}</td>
          <td class="px-3 py-2 text-center whitespace-nowrap">${actions}</td>
        </tr>`;
    })
    .join('');
}

async function verifyOk(id) {
  if (!confirm('Confirm that this row is correct? Once verified, it will be locked.')) return;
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

function recalcGaps() {
  const lb1 = Number(document.getElementById('editLb1').value) || 0;
  const mr1 = Number(document.getElementById('editMr1').value) || 0;
  const lb2 = Number(document.getElementById('editLb2').value) || 0;
  const mr2 = Number(document.getElementById('editMr2').value) || 0;
  document.getElementById('editGap1').textContent = lb1 - mr1;
  document.getElementById('editGap2').textContent = lb2 - mr2;
  document.getElementById('editGap3').textContent = mr1 - mr2;
}
document.querySelectorAll('.edit-num').forEach((el) => el.addEventListener('input', recalcGaps));

function openEditModal(id) {
  const r = currentRecords.find((x) => x._id === id);
  if (!r) return;
  document.getElementById('editId').value = r._id;
  document.getElementById('editMeta').textContent = `${r.subcentreName}  |  ${r.lb1Month} (MR1: ${r.mr1Month}, MR2: ${r.mr2Month})`;
  document.getElementById('editLb1').value = r.lb1Count;
  document.getElementById('editMr1').value = r.mr1Count;
  document.getElementById('editLb2').value = r.lb2Count;
  document.getElementById('editMr2').value = r.mr2Count;
  document.getElementById('editRemarks').value = r.remarks || '';
  recalcGaps();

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
    lb1Count: document.getElementById('editLb1').value,
    mr1Count: document.getElementById('editMr1').value,
    lb2Count: document.getElementById('editLb2').value,
    mr2Count: document.getElementById('editMr2').value,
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
  showAlert('Row updated, verified, and locked.');
  loadRecords();
});

initFilters();
