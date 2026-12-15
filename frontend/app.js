const $ = (selector) => document.querySelector(selector);
const API_BASE = "https://foundry-api-ru12.onrender.com";
const state = { page: "overview", datasets: [], models: [], runs: [], company: null };
const api = async (path, options = {}) => {
  const response = await fetch(API_BASE + "/api" + path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail || "Something went wrong.");
  return body;
};
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const toast = (message) => { const el=$("#toast"); el.textContent=message; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2600); };
const fmtDate = (value) => value ? new Date(value).toLocaleString() : "—";
const pageTitle = {overview:"Overview",datasets:"Datasets",models:"Models",training:"Training runs",settings:"Settings"};
async function refresh() {
  const [company,datasets,models,runs,overview] = await Promise.all([
    api("/company"),api("/datasets"),api("/models"),api("/runs"),api("/overview")
  ]);
  Object.assign(state,{company,datasets,models,runs,overview});
  $("#company-name").textContent=company.name;
  $("#dataset-count").textContent=datasets.length;
  $("#model-count").textContent=models.length;
  if(state.page==="overview") renderOverview();
  if(state.page==="training") renderTraining();
  if(state.page==="models") renderModels();
  if(state.page==="datasets") renderDatasets();
}
function setPage(page) {
  state.page=page;
  document.querySelectorAll(".nav-item[data-page]").forEach(el=>el.classList.toggle("active",el.dataset.page===page));
  $("#breadcrumb-current").textContent=pageTitle[page]||page;
  if(page==="overview") renderOverview();
  if(page==="datasets") renderDatasets();
  if(page==="models") renderModels();
  if(page==="training") renderTraining();
  if(page==="settings") renderSettings();
}
function heading(title,subtitle,action="") {
  return `<div class="page-heading"><div><div class="eyebrow">FOUNDRY WORKSPACE</div><h1>${title}</h1><p class="subheading">${subtitle}</p></div>${action}</div>`;
}
function renderOverview() {
  const o=state.overview||{};
  $("#page-content").innerHTML=`
    ${heading("Overview","Your model development operation, at a glance.",'<button class="button primary" data-action="new-model">＋ New model</button>')}
    <section class="welcome-panel"><div><div class="eyebrow light">WELCOME TO FOUNDRY</div><h2>Turn your data into<br><span>something intelligent.</span></h2><p>Build a model, train it on your data, and measure what it can do.</p><button class="button white" data-page="datasets">Explore datasets <span>↗</span></button></div><div class="orbital"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="orbit orbit-three"></div><div class="orb-core">F</div><span class="orbit-dot dot-a"></span><span class="orbit-dot dot-b"></span><span class="orbit-dot dot-c"></span></div></section>
    <div class="section-title"><div><h3>Workspace activity</h3><p>Track the work happening across your company.</p></div><span class="live-label"><i></i> LIVE DATA</span></div>
    <section class="stats-grid">
      <article class="stat-card"><div class="stat-top"><span>Datasets</span><span class="stat-icon">▤</span></div><strong>${o.datasets||0}</strong><small>Registered data sources</small></article>
      <article class="stat-card"><div class="stat-top"><span>Trained models</span><span class="stat-icon">⬡</span></div><strong>${o.models||0}</strong><small>Models in your registry</small></article>
      <article class="stat-card"><div class="stat-top"><span>Training runs</span><span class="stat-icon">⌁</span></div><strong>${o.runs||0}</strong><small>${o.completed_runs||0} completed successfully</small></article>
      <article class="stat-card"><div class="stat-top"><span>Success rate</span><span class="stat-icon">↗</span></div><strong>${o.runs?Math.round((o.completed_runs/o.runs)*100)+"%":"—"}</strong><small>Completed training runs</small></article>
    </section>
    <section class="bottom-grid"><article class="panel"><div class="panel-heading"><div><h3>Recent training</h3><p>Your latest model experiments.</p></div><button class="text-button" data-page="training">View all ↗</button></div><div id="recent-runs"></div></article><article class="panel quick-panel"><div class="panel-heading"><div><h3>Get started</h3><p>Set up your model development workflow.</p></div></div><button class="quick-action" data-page="datasets"><span class="quick-icon">▤</span><span><b>Upload a dataset</b><small>Bring your CSV data into Foundry.</small></span><span>→</span></button><button class="quick-action" data-action="new-model"><span class="quick-icon">⬡</span><span><b>Configure a model</b><small>Choose an algorithm and target.</small></span><span>→</span></button><button class="quick-action" data-page="training"><span class="quick-icon">⌁</span><span><b>Review experiments</b><small>Inspect metrics and training history.</small></span><span>→</span></button></article></section>
    <footer>FOUNDRY <span>BUILD · TRAIN · REFINE</span><span>VERSION 1.0.0</span></footer>`;
  const recent=$("#recent-runs");
  recent.innerHTML=state.runs.length?'<div class="table-wrap"><table><thead><tr><th>MODEL</th><th>STATUS</th><th>CREATED</th></tr></thead><tbody>'+state.runs.slice(0,5).map(r=>`<tr><td>${escapeHtml(r.model_name)}</td><td><span class="pill ${r.status==="failed"?"failed":""}">${escapeHtml(r.status)}</span></td><td class="muted">${fmtDate(r.created_at)}</td></tr>`).join("")+'</tbody></table></div>':'<div class="empty-state"><div class="empty-icon">⌁</div><b>No training runs yet</b><span>Your experiments will appear here.</span></div>';
}
function renderDatasets() {
  $("#page-content").innerHTML=heading("Datasets","Manage the data that powers your models.",'<button class="button primary" data-action="upload">＋ Upload dataset</button>')+`
  <article class="page-card"><div class="panel-heading"><div><h3>Your data sources</h3><p>CSV files are stored in your Foundry server workspace.</p></div><span class="muted">${state.datasets.length} datasets</span></div>
  ${state.datasets.length?'<div class="table-wrap"><table><thead><tr><th>DATASET</th><th>ROWS</th><th>COLUMNS</th><th>SIZE</th><th>ADDED</th><th></th></tr></thead><tbody>'+state.datasets.map(d=>`<tr><td><b>${escapeHtml(d.name)}</b></td><td>${d.rows_count.toLocaleString()}</td><td>${JSON.parse(d.columns_json).length}</td><td>${(d.size_bytes/1024).toFixed(1)} KB</td><td class="muted">${fmtDate(d.created_at)}</td><td><button class="text-button" data-preview="${d.id}">Preview</button></td></tr>`).join("")+'</tbody></table></div>':'<div class="empty-block">No datasets yet. Upload a CSV to begin building your first model.</div>'}</article>`;
}
function renderModels() {
  $("#page-content").innerHTML=heading("Model registry","Your trained models and their measured performance.",'<button class="button primary" data-action="new-model">＋ Train a model</button>')+`
  <article class="page-card"><div class="panel-heading"><div><h3>Registered models</h3><p>Models are saved with their fitted preprocessing pipeline.</p></div><span class="muted">${state.models.length} models</span></div>
  ${state.models.length?'<div class="table-wrap"><table><thead><tr><th>MODEL</th><th>ALGORITHM</th><th>DATASET</th><th>ACCURACY</th><th>CREATED</th><th></th></tr></thead><tbody>'+state.models.map(m=>`<tr><td><b>${escapeHtml(m.name)}</b></td><td>${escapeHtml(m.model_type.replaceAll("_"," "))}</td><td>#${m.dataset_id}</td><td><b>${(m.metrics.accuracy*100).toFixed(1)}%</b></td><td class="muted">${fmtDate(m.created_at)}</td><td><button class="text-button" data-model-detail="${m.id}">Details</button> <a class="text-button" href="${API_BASE}/api/models/${m.id}/download">Export</a></td></tr>`).join("")+'</tbody></table></div>':'<div class="empty-block">Your model registry is empty. Train your first model to see it here.</div>'}</article>`;
}
function renderTraining() {
  $("#page-content").innerHTML=heading("Training runs","Follow experiments from queue to evaluation.")+`
  <article class="page-card"><div class="panel-heading"><div><h3>Experiment history</h3><p>Every training attempt is recorded here.</p></div><button class="text-button" data-action="new-model">＋ New run</button></div>
  ${state.runs.length?'<div class="table-wrap"><table><thead><tr><th>RUN</th><th>MODEL</th><th>ALGORITHM</th><th>STATUS</th><th>STARTED</th><th>RESULT</th></tr></thead><tbody>'+state.runs.map(r=>`<tr><td>#${r.id}</td><td><b>${escapeHtml(r.model_name)}</b></td><td>${escapeHtml(r.model_type.replaceAll("_"," "))}</td><td><span class="pill ${r.status==="failed"?"failed":""}">${escapeHtml(r.status)}</span></td><td class="muted">${fmtDate(r.created_at)}</td><td>${r.metrics?(r.metrics.accuracy*100).toFixed(1)+"% accuracy":escapeHtml(r.error||"—")}</td></tr>`).join("")+'</tbody></table></div>':'<div class="empty-block">No experiments yet. Start a training run to begin.</div>'}</article>`;
}
function renderSettings() {
  $("#page-content").innerHTML=heading("Settings","Manage your company workspace.")+`
  <article class="page-card"><h3>Company identity</h3><p class="muted">Choose the name of the company operating inside Foundry.</p><form id="company-form"><div class="field"><label for="company-input">Company name</label><input id="company-input" maxlength="80" required value="${escapeHtml(state.company.name)}"></div><button class="button primary">Save changes</button></form></article>
  <article class="page-card"><h3>About this workspace</h3><p class="muted">Foundry V1.0 · CPU-based supervised tabular classification · CSV datasets · scikit-learn model pipelines.</p><p class="muted">Uploaded data and model artifacts are stored on the server hosting this application.</p></article>`;
}
function openModal(html) { $("#modal").innerHTML=html; $("#modal-backdrop").hidden=false; }
function closeModal() { $("#modal-backdrop").hidden=true; }
async function uploadModal() {
  openModal(`<h2>Upload a dataset</h2><p>Import a CSV file to use as training data. V1 supports files up to 100 MB.</p><form id="upload-form"><div class="upload-zone"><div class="empty-icon">▤</div><b>Select a CSV file</b><p>CSV format · Maximum 100 MB</p><input type="file" name="file" accept=".csv,text/csv" required></div><div class="modal-actions"><button type="button" class="button secondary" data-close>Cancel</button><button class="button primary">Upload dataset</button></div></form>`);
}
async function newModelModal() {
  if(!state.datasets.length){toast("Upload a dataset before configuring a model.");setPage("datasets");return;}
  openModal(`<h2>Configure a model</h2><p>Set up a supervised classification experiment. Training runs on the Foundry server.</p>
  <form id="train-form"><div class="field"><label>Model name</label><input name="model_name" maxlength="80" placeholder="e.g. Customer Churn Classifier" required></div>
  <div class="field"><label>Training dataset</label><select name="dataset_id" id="train-dataset">${state.datasets.map(d=>`<option value="${d.id}">${escapeHtml(d.name)} · ${d.rows_count} rows</option>`).join("")}</select></div>
  <div class="field"><label>Target column (what should the model predict?)</label><select name="target_column" id="target-column"></select></div>
  <div class="field"><label>Algorithm</label><select name="model_type"><option value="random_forest">Random Forest — balanced general-purpose choice</option><option value="extra_trees">Extra Trees — randomized tree ensemble</option><option value="hist_gradient_boosting">Histogram Gradient Boosting</option></select></div>
  <div class="field"><label>Test split</label><select name="test_size"><option value="0.2">20% test / 80% train</option><option value="0.25">25% test / 75% train</option><option value="0.3">30% test / 70% train</option></select></div>
  <div class="modal-actions"><button type="button" class="button secondary" data-close>Cancel</button><button class="button primary">Start training ↗</button></div></form>`);
  const loadColumns=async()=>{const d=await api("/datasets/"+$("#train-dataset").value+"/preview");$("#target-column").innerHTML=d.columns.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");};
  $("#train-dataset").addEventListener("change",loadColumns); await loadColumns();
}
async function previewDataset(id) {
  const data=await api("/datasets/"+id+"/preview");
  openModal(`<h2>Dataset preview</h2><p>First ${data.rows.length} rows · ${data.columns.length} columns</p><div class="table-wrap"><table><thead><tr>${data.columns.map(c=>`<th>${escapeHtml(c)}</th>`).join("")}</tr></thead><tbody>${data.rows.map(row=>'<tr>'+data.columns.map(c=>`<td>${escapeHtml(row[c])}</td>`).join("")+'</tr>').join("")}</tbody></table></div><div class="modal-actions"><button class="button secondary" data-close>Close</button></div>`);
}
function modelDetail(id) {
  const m=state.models.find(x=>x.id===Number(id));if(!m)return;
  const metrics=m.metrics;
  openModal(`<h2>${escapeHtml(m.name)}</h2><p>${escapeHtml(m.model_type.replaceAll("_"," "))} · Dataset #${m.dataset_id} · Target: ${escapeHtml(m.target_column)}</p>
  <div class="metric-grid"><div class="metric"><span>Accuracy</span><b>${(metrics.accuracy*100).toFixed(1)}%</b></div><div class="metric"><span>Precision</span><b>${(metrics.precision_weighted*100).toFixed(1)}%</b></div><div class="metric"><span>Recall</span><b>${(metrics.recall_weighted*100).toFixed(1)}%</b></div><div class="metric"><span>F1 score</span><b>${(metrics.f1_weighted*100).toFixed(1)}%</b></div></div>
  <p>Trained on ${metrics.train_rows} rows and evaluated on ${metrics.test_rows} held-out rows across ${metrics.feature_count} features and ${metrics.class_count} classes.</p>
  <div class="modal-actions"><a class="button primary" href="${API_BASE}/api/models/${m.id}/download">Download model artifact</a><button class="button secondary" data-close>Close</button></div>`);
}
document.addEventListener("click",async event=>{
  const page=event.target.closest("[data-page]");if(page){setPage(page.dataset.page);return;}
  const action=event.target.closest("[data-action]")?.dataset.action;
  if(action==="upload"){uploadModal();return;}if(action==="new-model"){newModelModal();return;}
  if(event.target.closest("[data-close]")){closeModal();return;}
  const preview=event.target.closest("[data-preview]");if(preview){previewDataset(preview.dataset.preview).catch(e=>toast(e.message));return;}
  const detail=event.target.closest("[data-model-detail]");if(detail){modelDetail(detail.dataset.modelDetail);return;}
});
document.addEventListener("submit",async event=>{
  if(event.target.id==="upload-form"){
    event.preventDefault();const button=event.target.querySelector("button[type=submit],button:not([type])");button.disabled=true;button.textContent="Uploading…";
    try{const result=await api("/datasets",{method:"POST",body:new FormData(event.target)});closeModal();toast("Dataset uploaded successfully.");await refresh();setPage("datasets");}
    catch(e){toast(e.message);button.disabled=false;button.textContent="Upload dataset";}
  }
  if(event.target.id==="train-form"){
    event.preventDefault();const button=event.target.querySelector("button.primary");button.disabled=true;button.textContent="Starting…";
    try{const form=new FormData(event.target);const payload=Object.fromEntries(form.entries());payload.dataset_id=Number(payload.dataset_id);payload.test_size=Number(payload.test_size);await api("/train",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});closeModal();toast("Training run started. It will appear in Training runs.");setPage("training");await refresh();setTimeout(async()=>{await refresh();if(state.page==="training")renderTraining();},2500);}
    catch(e){toast(e.message);button.disabled=false;button.textContent="Start training ↗";}
  }
  if(event.target.id==="company-form"){
    event.preventDefault();try{const name=$("#company-input").value;await api("/company",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({name})});toast("Company name updated.");await refresh();}catch(e){toast(e.message);}
  }
});
$("#company-switch").addEventListener("click",()=>setPage("settings"));
async function boot(){try{await refresh();setPage("overview");}catch(error){$("#page-content").innerHTML=heading("Could not connect","The Foundry API is not responding.")+`<article class="page-card"><p>${escapeHtml(error.message)}</p><p class="muted">Start the server with <code>uvicorn backend.app:app --reload</code>.</p></article>`;}}
boot();
setInterval(async()=>{try{await refresh();}catch{}},8000);
