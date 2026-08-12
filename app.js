const DEFAULT_QUESTIONS = [
  'Are there any obstructions in the machine?',
  'Are the blades or wheels in good condition?',
  'Is there sufficient water supply?',
  'Is the machine fit for use?',
  'Is the surrounding area clear of hazards?',
  'Is the machine set to the correct size for the job?',
  'Are the lights, emergency-stop buttons and control panel in working order?',
  'Do the emergency stops correctly stop or disable the machine when tested?',
  'Is the machine structure free from damage, broken welds, dents or broken equipment?',
  'Are all guards in place, secure and displaying the correct warnings?',
  'Are all electrical connections, wiring and cables free from visible damage?',
  'Is the conveyor belt in good operational condition?'
];
const DEFAULT_OPERATORS=['Ryan','Nat','Prince','Elsie','Hudson','King','George','Matt','Andrea','Recee','Tshering','Dhan'];
const DEFAULT_MACHINES=['Waterjet','Gangsaw 1','Mitring','Edging','Gangsaw 2','Wash and Chambering','Dropface Gluing','Skimmer Lids','Multi Head Edging Machine'];
const $=s=>document.querySelector(s);
const state={answers:[],signatures:{operator:false},signedAt:{operator:null}};
let db;
const SUPABASE_URL='https://jgtfmomuhdmrlqpgacjm.supabase.co';
const SUPABASE_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpndGZtb211aGRtcmxxcGdhY2ptIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjE3MjQ2MjksImV4cCI6MjA3NzMwMDYyOX0._z4YJDFlDI88Q74Y5UWlki8bas6LdmQlgCbrKRppGvI';
const cloud=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
let realtimeChannel=null;


function localList(key,defaults){const v=JSON.parse(localStorage.getItem(key)||'null'); if(Array.isArray(v)) return v; localStorage.setItem(key,JSON.stringify(defaults)); return [...defaults];}
function saveList(key,list){localStorage.setItem(key,JSON.stringify(list)); refreshDropdowns(); renderManagers();}
function getQuestions(){return localList('questions',DEFAULT_QUESTIONS);}
function syncAnswersToQuestions(){const questions=getQuestions();state.answers=questions.map((_,i)=>state.answers[i]||{answer:'',comment:''});if(state.answers.length>questions.length)state.answers.length=questions.length;}
function esc(s=''){return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}
function todayISO(){return new Date().toISOString().slice(0,10)}
function nowTime(){return new Date().toTimeString().slice(0,5)}
function displayDate(d){return new Date(d+'T00:00:00').toLocaleDateString('en-AU',{weekday:'long',day:'2-digit',month:'long',year:'numeric'})}
function updateInspectionDay(){const d=$('#inspectionDate').value;$('#inspectionDay').textContent=d?new Date(d+'T00:00:00').toLocaleDateString('en-AU',{weekday:'long'}):'';}


async function cloudLists(){
  const [ops,machines,questions]=await Promise.all([
    cloud.from('precheck_operators').select('name').eq('active',true).order('name'),
    cloud.from('precheck_machines').select('name').eq('active',true).order('name'),
    cloud.from('precheck_questions').select('position,question').eq('active',true).order('position')
  ]);
  if(!ops.error&&ops.data?.length)localStorage.setItem('operators',JSON.stringify(ops.data.map(x=>x.name)));
  if(!machines.error&&machines.data?.length)localStorage.setItem('machines',JSON.stringify(machines.data.map(x=>x.name)));
  if(!questions.error&&questions.data?.length)localStorage.setItem('questions',JSON.stringify(questions.data.map(x=>x.question)));
  refreshDropdowns(); renderChecklist();
}
async function saveCloudInspection(r,doc){
  const hasIssue=r.answers.some((a,i)=>i===0?a.answer==='Yes':a.answer==='No');
  const pdfBlob=doc.output('blob');
  const pdfPath=`${r.date}/${slug(r.machine)}/${r.id}.pdf`;
  const upload=await cloud.storage.from('precheck-files').upload(pdfPath,pdfBlob,{contentType:'application/pdf',upsert:true});
  if(upload.error) throw upload.error;
  const payload={id:r.id,machine:r.machine,operator:r.operator,inspection_date:r.date,questions:r.questions,answers:r.answers,
    general_comments:r.generalComments||null,operator_signature:r.operatorSignature,operator_signed_at:r.operatorSignedAt,
    pdf_path:pdfPath,has_issue:hasIssue,created_at:r.createdAt,updated_at:r.updatedAt};
  const saved=await cloud.from('precheck_inspections').insert(payload);
  if(saved.error) throw saved.error;
  r.pdfPath=pdfPath;r.hasIssue=hasIssue;
}
async function signedPdfUrl(path){
  const x=await cloud.storage.from('precheck-files').createSignedUrl(path,300);
  if(x.error)throw x.error; return x.data.signedUrl;
}
async function fetchCloudRecords(date=null){
  let q=cloud.from('precheck_inspections').select('*').order('created_at',{ascending:false});
  if(date)q=q.eq('inspection_date',date);
  const x=await q;if(x.error)throw x.error;return x.data||[];
}
function cloudRecordToLocal(r){return {id:r.id,machine:r.machine,operator:r.operator,date:r.inspection_date,questions:r.questions||[],answers:r.answers||[],
 generalComments:r.general_comments||'',operatorSignature:r.operator_signature||'',operatorSignedAt:r.operator_signed_at,
 createdAt:r.created_at,updatedAt:r.updated_at,pdfPath:r.pdf_path,hasIssue:r.has_issue};}
async function renderDashboard(){
  const date=$('#dashboardDate').value||todayISO(), search=($('#dashboardSearch').value||'').toLowerCase();
  try{
    const rows=await fetchCloudRecords(date);
    const filtered=rows.filter(r=>!search||r.machine.toLowerCase().includes(search)||r.operator.toLowerCase().includes(search));
    $('#statCompleted').textContent=rows.length;
    $('#statIssues').textContent=rows.filter(r=>r.has_issue).length;
    $('#statOperators').textContent=new Set(rows.map(r=>r.operator)).size;
    $('#statMachines').textContent=new Set(rows.map(r=>r.machine)).size;
    $('#dashboardUpdated').textContent=`${displayDate(date)} • Updated ${new Date().toLocaleTimeString('en-AU',{hour:'2-digit',minute:'2-digit'})}`;
    $('#dashboardList').innerHTML=filtered.length?filtered.map(r=>`<div class="dashboard-row ${r.has_issue?'issue':''}">
      <div class="person-cell"><div class="avatar">${esc((r.operator||'?').slice(0,1).toUpperCase())}</div><div><strong>${esc(r.operator)}</strong><div class="live-sub">${esc(r.machine)}</div></div></div>
      <div><span class="dash-status ${r.has_issue?'issue':'complete'}">${r.has_issue?'⚠ Issue':'✓ Completed'}</span></div>
      <div class="dashboard-time">${new Date(r.created_at).toLocaleTimeString('en-AU',{hour:'2-digit',minute:'2-digit'})}</div>
      <div class="dashboard-actions">${r.pdf_path?`<button class="secondary compact-btn" data-cloud-pdf="${esc(r.pdf_path)}">PDF</button>`:''}<button class="danger-outline compact-btn" data-dash-delete="${r.id}">Delete</button></div>
    </div>`).join(''):'<div class="empty dashboard-empty">No completed pre-checks for this date.</div>';
    document.querySelectorAll('[data-cloud-pdf]').forEach(b=>b.onclick=async()=>window.open(await signedPdfUrl(b.dataset.cloudPdf),'_blank'));
    document.querySelectorAll('[data-dash-delete]').forEach(b=>b.onclick=()=>deleteSavedInspection(b.dataset.dashDelete));
  }catch(e){$('#dashboardList').innerHTML='<div class="empty">Could not load live dashboard.</div>';console.error(e)}
}
function setupRealtime(){
  realtimeChannel=cloud.channel('precheck-live').on('postgres_changes',{event:'*',schema:'public',table:'precheck_inspections'},()=>{renderDashboard();renderHistory();}).subscribe();
}
async function setOnlineStatus(){
  const el=$('#onlineStatus');
  try{const x=await cloud.from('precheck_operators').select('id',{head:true,count:'exact'}).limit(1);if(x.error)throw x.error;el.textContent='● Live database connected';el.className='small online';}
  catch(e){el.textContent='● Offline — saves may stay on this device';el.className='small offline';}
}

function initDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open('PlantInspectionDB',1); req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains('inspections'))d.createObjectStore('inspections',{keyPath:'id'});};req.onsuccess=()=>{db=req.result;resolve()};req.onerror=()=>reject(req.error);});}
function putRecord(r){return new Promise((res,rej)=>{const tx=db.transaction('inspections','readwrite');tx.objectStore('inspections').put(r);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});}
function getRecords(){return new Promise((res,rej)=>{const req=db.transaction('inspections').objectStore('inspections').getAll();req.onsuccess=()=>res(req.result.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));req.onerror=()=>rej(req.error);});}
function getRecord(id){return new Promise((res,rej)=>{const req=db.transaction('inspections').objectStore('inspections').get(id);req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);});}
function deleteRecord(id){return new Promise((res,rej)=>{const tx=db.transaction('inspections','readwrite');tx.objectStore('inspections').delete(id);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});}

function refreshDropdowns(){
  const ops=localList('operators',DEFAULT_OPERATORS), machines=localList('machines',DEFAULT_MACHINES);
  const opVal=$('#operatorSelect').value,mVal=$('#machineSelect').value;
  $('#operatorSelect').innerHTML='<option value="">Select operator</option>'+ops.map(x=>`<option>${esc(x)}</option>`).join('');
  $('#machineSelect').innerHTML='<option value="">Select machine</option>'+machines.map(x=>`<option>${esc(x)}</option>`).join('');
  if(ops.includes(opVal))$('#operatorSelect').value=opVal;if(machines.includes(mVal))$('#machineSelect').value=mVal;
}
function renderChecklist(){
  const questions=getQuestions();syncAnswersToQuestions();
  $('#checklist').innerHTML=questions.map((q,i)=>{const requiredAnswer=i===0?'Yes':'No';return `<div class="check-row" data-index="${i}"><div class="question">${i+1}. ${esc(q)}</div><div class="choice-group"><button type="button" class="choice yes" data-answer="Yes">Yes</button><button type="button" class="choice no" data-answer="No">No</button><button type="button" class="choice na" data-answer="N/A">N/A</button></div><div class="comment-wrap hidden"><input class="item-comment" placeholder="Comment required for ${requiredAnswer}" /></div></div>`}).join('');
  document.querySelectorAll('.check-row').forEach(row=>{
    const i=+row.dataset.index;
    row.querySelectorAll('.choice').forEach(btn=>btn.onclick=()=>{
      state.answers[i].answer=btn.dataset.answer;
      row.querySelectorAll('.choice').forEach(b=>b.classList.toggle('selected',b===btn));
      const requiresComment=i===0?btn.dataset.answer==='Yes':btn.dataset.answer==='No';
      row.classList.toggle('issue',requiresComment);
      row.querySelector('.comment-wrap').classList.toggle('hidden',!requiresComment && !state.answers[i].comment);
    });
    row.querySelector('.item-comment').oninput=e=>state.answers[i].comment=e.target.value;
  });
}
function setupSignature(canvasId,type){
  const c=document.getElementById(canvasId),ctx=c.getContext('2d');
  ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#111';
  let drawing=false,last=null;
  const point=e=>{const r=c.getBoundingClientRect();return{x:(e.clientX-r.left)*(c.width/r.width),y:(e.clientY-r.top)*(c.height/r.height)}};
  const markSigned=()=>{state.signatures[type]=true;if(!state.signedAt[type])state.signedAt[type]=new Date().toISOString();updateSignedLabels();};
  c.addEventListener('pointerdown',e=>{e.preventDefault();drawing=true;c.setPointerCapture?.(e.pointerId);last=point(e);ctx.beginPath();ctx.arc(last.x,last.y,1.5,0,Math.PI*2);ctx.fillStyle='#111';ctx.fill();markSigned();},{passive:false});
  c.addEventListener('pointermove',e=>{if(!drawing)return;e.preventDefault();const p=point(e);ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);ctx.stroke();last=p;markSigned();},{passive:false});
  const end=e=>{if(!drawing)return;drawing=false;last=null;try{c.releasePointerCapture?.(e.pointerId)}catch(_){}};
  c.addEventListener('pointerup',end);c.addEventListener('pointercancel',end);c.addEventListener('lostpointercapture',()=>{drawing=false;last=null});
}
function clearSignature(id){
  const c=document.getElementById(id),ctx=c.getContext('2d');
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.width,c.height);ctx.restore();
  state.signatures.operator=false;state.signedAt.operator=null;updateSignedLabels();
}
function updateSignedLabels(){const el=$('#operatorSignedAt');el.textContent=state.signedAt.operator?'Signed '+new Date(state.signedAt.operator).toLocaleString('en-AU'):'Not signed';}

async function refreshSettingsFromCloud(){
  await cloudLists();
  renderManagers();
}
function settingsTable(key){return key==='operators'?'precheck_operators':key==='machines'?'precheck_machines':'precheck_questions';}
async function deleteSettingItem(key,name,index){
  const table=settingsTable(key);
  let query=cloud.from(table).delete();
  query=key==='questions'?query.eq('position',index+1):query.eq('name',name);
  const result=await query;
  if(result.error)throw result.error;
  if(key==='questions'){
    const remaining=localList('questions',DEFAULT_QUESTIONS).filter((_,i)=>i!==index);
    // Rebuild question positions safely so ordering remains 1..N.
    const delAll=await cloud.from('precheck_questions').delete().gte('position',1);
    if(delAll.error)throw delAll.error;
    if(remaining.length){
      const ins=await cloud.from('precheck_questions').insert(remaining.map((question,i)=>({position:i+1,question,active:true})));
      if(ins.error)throw ins.error;
    }
  }
  await refreshSettingsFromCloud();
  if(key==='questions'){state.answers=[];renderChecklist();}
}
function renderManagers(){
  const render=(key,container,defaults)=>{const list=localList(key,defaults);$(container).innerHTML=list.map((n,i)=>`<div class="manager-item"><span>${esc(n)}</span><button type="button" class="danger-outline" data-key="${key}" data-i="${i}">Delete</button></div>`).join('');};
  render('operators','#operatorManager',DEFAULT_OPERATORS);
  render('machines','#machineManager',DEFAULT_MACHINES);
  render('questions','#questionManager',DEFAULT_QUESTIONS);
  document.querySelectorAll('.manager-item button').forEach(b=>b.onclick=async()=>{
    const key=b.dataset.key,list=localList(key,key==='questions'?DEFAULT_QUESTIONS:[]),i=+b.dataset.i,name=list[i];
    const message=key==='questions'?`Delete this checklist item?\n\n${name}\n\nOld saved inspections will not be changed.`:`Delete ${name}? Old inspections will not be changed.`;
    if(!confirm(message))return;
    b.disabled=true;
    try{await deleteSettingItem(key,name,i)}
    catch(e){console.error(e);alert('Could not delete this setting: '+e.message)}
    finally{b.disabled=false}
  });
}
async function addName(key,input){
  const el=$(input),name=el.value.trim();if(!name)return;
  const defaults=key==='questions'?DEFAULT_QUESTIONS:[];
  const list=localList(key,defaults);
  if(list.some(x=>x.toLowerCase()===name.toLowerCase()))return alert(key==='questions'?'That checklist item already exists.':'That name already exists.');
  const table=settingsTable(key);
  const payload=key==='questions'?{position:list.length+1,question:name,active:true}:{name,active:true};
  const result=await cloud.from(table).insert(payload);
  if(result.error)return alert('Could not add this setting: '+result.error.message);
  el.value='';
  await refreshSettingsFromCloud();
  if(key==='questions'){state.answers=[];renderChecklist();}
}

function validate(){
  if(!$('#machineSelect').value)return 'Select a machine.';
  if(!$('#operatorSelect').value)return 'Select an operator.';
  const unanswered=state.answers.findIndex(a=>!a.answer);if(unanswered>=0)return `Answer checklist item ${unanswered+1}.`;
  const bad=state.answers.findIndex((a,i)=>(i===0?a.answer==='Yes':a.answer==='No')&&!a.comment.trim());if(bad>=0)return `Enter a comment for checklist item ${bad+1}.`;
  if(!state.signatures.operator)return 'Operator signature is required.';
  return '';
}
function slug(s){return s.trim().replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')}
function collectRecord(id){return {id:id||crypto.randomUUID(),machine:$('#machineSelect').value,operator:$('#operatorSelect').value,date:$('#inspectionDate').value,questions:structuredClone(getQuestions()),answers:structuredClone(state.answers),generalComments:$('#generalComments').value.trim(),operatorSignature:$('#operatorSignature').toDataURL('image/png'),operatorSignedAt:state.signedAt.operator,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};}

function buildPDF(r){
  const {jsPDF}=window.jspdf;
  const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
  const margin=9,pageW=210,contentW=192;
  let y=10;

  doc.setFont('helvetica','bold');doc.setFontSize(15);
  doc.text('Plant Inspection Checklist',pageW/2,y,{align:'center'});y+=6;
  doc.setFontSize(8.5);doc.setFont('helvetica','normal');
  const info=[['Machine',r.machine],['Inspected By',r.operator],['Date',displayDate(r.date)]];
  info.forEach(([k,v],i)=>{const x=margin+i*64;doc.setFont('helvetica','bold');doc.text(k+':',x,y);doc.setFont('helvetica','normal');doc.text(String(v),x+18,y,{maxWidth:44});});
  y+=5;

  const widths=[96,11,11,11,63];
  const heads=['Inspection Item','Yes','No','N/A','Comments'];
  let x=margin;
  doc.setFillColor(230,238,245);doc.rect(margin,y,contentW,6,'F');
  doc.setFont('helvetica','bold');doc.setFontSize(7.6);
  heads.forEach((h,i)=>{doc.rect(x,y,widths[i],6);doc.text(h,x+1.5,y+4.2);x+=widths[i]});
  y+=6;

  const recordQuestions=Array.isArray(r.questions)&&r.questions.length?r.questions:getQuestions();
  doc.setFontSize(7.1);
  r.answers.forEach((a,i)=>{
    const q=recordQuestions[i]||`Checklist item ${i+1}`;
    const lines=doc.splitTextToSize(`${i+1}. ${q}`,widths[0]-3).slice(0,2);
    const comments=doc.splitTextToSize(a.comment||'',widths[4]-3).slice(0,2);
    const h=Math.max(7,Math.max(lines.length,comments.length)*3.1+2);
    const issueAnswer=i===0?a.answer==='Yes':a.answer==='No';
    if(issueAnswer){doc.setFillColor(255,235,235);doc.rect(margin,y,contentW,h,'F');}
    x=margin;for(let c=0;c<widths.length;c++){doc.rect(x,y,widths[c],h);x+=widths[c];}
    doc.setFont('helvetica','normal');doc.text(lines,margin+1.5,y+3.3);
    ['Yes','No','N/A'].forEach((m,j)=>{if(a.answer===m){doc.setFont('helvetica','bold');doc.text('X',margin+widths[0]+j*11+5.5,y+4.2,{align:'center'});}});
    doc.setFont('helvetica','normal');if(comments.length)doc.text(comments,margin+widths[0]+33+1.5,y+3.3);
    y+=h;
  });

  y+=4;
  doc.setFontSize(10);doc.setFont('helvetica','bold');doc.text('Daily Operator Sign-Off',margin,y);y+=5;
  doc.setFontSize(7.8);
  doc.text('General Comments:',margin,y);doc.setFont('helvetica','normal');
  const general=doc.splitTextToSize(r.generalComments||'—',125).slice(0,2);
  doc.text(general,margin+28,y);y+=Math.max(5,general.length*3.6);
  doc.setFont('helvetica','bold');doc.text(`Operator: ${r.operator}`,margin,y);y+=2;
  const sigH=Math.min(21,Math.max(14,278-y));
  doc.rect(margin,y,78,sigH);
  if(r.operatorSignature)doc.addImage(r.operatorSignature,'PNG',margin+2,y+1.5,74,sigH-3);
  doc.setFontSize(7);doc.setFont('helvetica','normal');
  doc.text(r.operatorSignedAt?new Date(r.operatorSignedAt).toLocaleString('en-AU'):'',margin+82,y+5);
  footer(doc,r);
  return doc;
}
function footer(doc,r){const pages=doc.getNumberOfPages();doc.setPage(pages);doc.setFontSize(8);doc.setTextColor(100);doc.text(`${r.machine} • ${displayDate(r.date)}`,12,291);doc.text(`Page ${pages}`,198,291,{align:'right'});doc.setTextColor(0);}
function pdfBlobData(doc){return doc.output('datauristring');}
function dataUriToBlob(uri){
  const parts=uri.split(','),meta=parts[0]||'',data=parts[1]||'';
  const mime=(meta.match(/data:([^;]+)/)||[])[1]||'application/pdf';
  const binary=meta.includes(';base64')?atob(data):decodeURIComponent(data);
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return new Blob([bytes],{type:mime});
}
function openPDFBlob(blob,previewWindow=null){
  const url=URL.createObjectURL(blob);
  if(previewWindow && !previewWindow.closed){
    previewWindow.location.replace(url);
  }else{
    window.open(url,'_blank','noopener');
  }
  setTimeout(()=>URL.revokeObjectURL(url),300000);
  return true;
}
async function openDataUri(uri,previewWindow=null){return openPDFBlob(dataUriToBlob(uri),previewWindow);}
async function openPDFDoc(doc,previewWindow=null){return openPDFBlob(doc.output('blob'),previewWindow);}

async function saveInspection(){
  const error=validate();if(error)return alert(error);
  const btn=$('#saveBtn');btn.disabled=true;btn.textContent='Saving…';
  try{
    const r=collectRecord();const doc=buildPDF(r);r.pdfData=pdfBlobData(doc);
    await saveCloudInspection(r,doc);
    await putRecord(r);
    alert('Inspection saved online successfully. The live dashboard has been updated.');
    resetForm(true);
  }catch(e){
    console.error(e);alert('Could not save the inspection: '+e.message);
  }finally{btn.disabled=false;btn.textContent='Complete Inspection & Auto Save';}
}
function resetForm(keepMachine=false){const machine=$('#machineSelect').value;state.answers=getQuestions().map(()=>({answer:'',comment:''}));renderChecklist();['generalComments'].forEach(id=>$('#'+id).value='');$('#inspectionDate').value=todayISO();updateInspectionDay();clearSignature('operatorSignature');if(!keepMachine)$('#machineSelect').value='';else $('#machineSelect').value=machine;$('#operatorSelect').value='';window.scrollTo({top:0,behavior:'smooth'});}


async function exportBackup(){
  try{
    const backup={
      version:1,
      exportedAt:new Date().toISOString(),
      operators:localList('operators',DEFAULT_OPERATORS),
      machines:localList('machines',DEFAULT_MACHINES),
      questions:getQuestions(),
      inspections:await getRecords()
    };
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download=`Plant-Inspection-Backup-${todayISO()}.json`;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }catch(e){console.error(e);alert('Could not create backup: '+e.message);}
}

async function importBackup(file){
  try{
    const data=JSON.parse(await file.text());
    if(!data||!Array.isArray(data.inspections))throw new Error('Invalid backup file');
    if(Array.isArray(data.operators))localStorage.setItem('operators',JSON.stringify(data.operators));
    if(Array.isArray(data.machines))localStorage.setItem('machines',JSON.stringify(data.machines));
    if(Array.isArray(data.questions))localStorage.setItem('questions',JSON.stringify(data.questions));
    for(const r of data.inspections)await putRecord(r);
    refreshDropdowns();renderManagers();
    alert(`Backup restored successfully (${data.inspections.length} inspections).`);
  }catch(e){console.error(e);alert('Could not restore backup: '+e.message);}
}


function safeFilePart(value=''){
  return String(value).trim().replace(/[\\/:*?"<>|]+/g,'-').replace(/\s+/g,' ').slice(0,80) || 'Unknown';
}
function triggerBlobDownload(blob,filename){
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function setBulkProgress(message,visible=true){
  const el=$('#bulkProgress');
  if(!el)return;
  el.textContent=message;
  el.classList.toggle('hidden',!visible);
}
async function downloadPdfZip(records,button,zipLabel='Plant-Inspection-PDFs'){
  const withPdf=(records||[]).filter(r=>r.pdfPath||r.pdf_path);
  if(!withPdf.length)return alert('No online PDFs found for the selected records.');
  if(typeof JSZip==='undefined')return alert('ZIP download library did not load. Check the internet connection and try again.');
  const original=button?.textContent||'Download PDFs (.ZIP)';
  if(button){button.disabled=true;button.textContent='Preparing ZIP…';}
  setBulkProgress(`Preparing 0 of ${withPdf.length} PDFs…`);
  try{
    const zip=new JSZip();
    const used=new Set();
    for(let i=0;i<withPdf.length;i++){
      const r=withPdf[i];
      const path=r.pdfPath||r.pdf_path;
      setBulkProgress(`Downloading ${i+1} of ${withPdf.length}: ${r.operator} — ${r.machine}`);
      if(button)button.textContent=`${i+1}/${withPdf.length} PDFs…`;
      const dl=await cloud.storage.from('precheck-files').download(path);
      if(dl.error)throw new Error(`Could not download ${r.operator} / ${r.machine}: ${dl.error.message}`);
      const date=r.date||r.inspection_date||'No-Date';
      const base=`${date}_${safeFilePart(r.operator)}_${safeFilePart(r.machine)}`;
      let name=`${base}.pdf`,n=2;
      while(used.has(name)){name=`${base}_${n++}.pdf`;}
      used.add(name);
      zip.file(name,dl.data);
    }
    setBulkProgress('Creating ZIP file…');
    if(button)button.textContent='Creating ZIP…';
    const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:6}});
    triggerBlobDownload(blob,`${zipLabel}-${todayISO()}.zip`);
    setBulkProgress(`Done — ${withPdf.length} PDFs packed into one ZIP.`);
    setTimeout(()=>setBulkProgress('',false),5000);
  }catch(e){
    console.error(e);
    setBulkProgress('',false);
    alert('Could not create the PDF ZIP: '+e.message);
  }finally{
    if(button){button.disabled=false;button.textContent=original;}
  }
}
async function getHistoryFilteredCloudRecords(){
  const all=(await fetchCloudRecords()).map(cloudRecordToLocal);
  const q=($('#historySearch')?.value||'').toLowerCase();
  const d=$('#historyDate')?.value||'';
  return all.filter(r=>(!q||r.machine.toLowerCase().includes(q)||r.operator.toLowerCase().includes(q))&&(!d||r.date===d));
}
async function downloadHistoryPdfZip(){
  const btn=$('#historyDownloadAllBtn');
  try{
    const records=await getHistoryFilteredCloudRecords();
    const date=$('#historyDate').value;
    const label=date?`Plant-Inspection-PDFs-${date}`:'Plant-Inspection-PDFs-All';
    await downloadPdfZip(records,btn,label);
  }catch(e){console.error(e);alert('Could not load the online inspection list: '+e.message);}
}
async function downloadDashboardPdfZip(){
  const btn=$('#dashboardDownloadAllBtn');
  try{
    const date=$('#dashboardDate').value||todayISO();
    const search=($('#dashboardSearch').value||'').toLowerCase();
    const rows=await fetchCloudRecords(date);
    const records=rows.map(cloudRecordToLocal).filter(r=>!search||r.machine.toLowerCase().includes(search)||r.operator.toLowerCase().includes(search));
    await downloadPdfZip(records,btn,`Plant-Inspection-PDFs-${date}`);
  }catch(e){console.error(e);alert('Could not load the dashboard PDFs: '+e.message);}
}


async function deleteSavedInspection(id){
  let record=null;
  try{
    const x=await cloud.from('precheck_inspections').select('*').eq('id',id).maybeSingle();
    if(x.error)throw x.error;
    record=x.data;
    if(!record)return alert('Inspection was not found online.');
    const label=`${record.operator} — ${record.machine} — ${record.inspection_date}`;
    if(!confirm(`Delete this saved inspection?\n\n${label}\n\nThis will permanently delete the online record and its saved PDF.`))return;
    if(record.pdf_path){
      const rm=await cloud.storage.from('precheck-files').remove([record.pdf_path]);
      if(rm.error)throw rm.error;
    }
    const del=await cloud.from('precheck_inspections').delete().eq('id',id);
    if(del.error)throw del.error;
    await deleteRecord(id).catch(()=>{});
    await renderHistory();
    await renderDashboard();
  }catch(e){console.error(e);alert('Could not delete the inspection: '+e.message);}
}

async function renderHistory(){
  let records=[];
  try{records=(await fetchCloudRecords()).map(cloudRecordToLocal)}catch(e){records=await getRecords()}
  const q=$('#historySearch').value.toLowerCase(),d=$('#historyDate').value;
  const filtered=records.filter(r=>(!q||r.machine.toLowerCase().includes(q)||r.operator.toLowerCase().includes(q))&&(!d||r.date===d));
  $('#historyList').innerHTML=filtered.length?filtered.map(r=>{const hasIssue=r.hasIssue??(Array.isArray(r.answers)&&r.answers.some((a,i)=>i===0?a.answer==='Yes':a.answer==='No'));return `<div class="history-item ${hasIssue?'fail':''}"><div><strong>${esc(r.machine)}</strong> <span class="status-pill ${hasIssue?'fail':'pass'}">${hasIssue?'Issues Found':'Completed'}</span><div class="history-meta">${displayDate(r.date)} • ${esc(r.operator)}</div></div><div class="history-actions"><button type="button" class="secondary" data-pdf="${r.id}">PDF</button><button type="button" class="danger-outline" data-delete-inspection="${r.id}">Delete</button></div></div>`}).join(''):'<div class="empty">No saved inspections found.</div>';
  document.querySelectorAll('[data-pdf]').forEach(b=>b.onclick=async()=>{
    try{
      const r=records.find(x=>x.id===b.dataset.pdf);
      if(r?.pdfPath){window.open(await signedPdfUrl(r.pdfPath),'_blank');return}
      const local=await getRecord(b.dataset.pdf);if(!local?.pdfData)throw new Error('PDF not found');await openDataUri(local.pdfData);
    }catch(e){console.error(e);alert('Could not open the PDF: '+e.message)}
  });  document.querySelectorAll('[data-delete-inspection]').forEach(b=>b.onclick=()=>deleteSavedInspection(b.dataset.deleteInspection));
}

window.addEventListener('DOMContentLoaded',async()=>{
  await initDB();await cloudLists().catch(console.warn);state.answers=getQuestions().map(()=>({answer:'',comment:''}));refreshDropdowns();renderChecklist();setupSignature('operatorSignature','operator');
  $('#inspectionDate').value=todayISO();updateInspectionDay();$('#todayLabel').textContent=new Date().toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  document.querySelectorAll('[data-clear]').forEach(b=>b.onclick=()=>clearSignature(b.dataset.clear));
  $('#saveBtn').onclick=saveInspection;
  $('#dashboardBtn').onclick=()=>{$('#dashboardDate').value=todayISO();renderDashboard();$('#dashboardDialog').showModal()};
  $('#closeDashboardBtn').onclick=()=>$('#dashboardDialog').close();
  $('#dashboardSearch').oninput=renderDashboard;$('#dashboardDate').onchange=renderDashboard;
  $('#dashboardTodayBtn').onclick=()=>{$('#dashboardDate').value=todayISO();renderDashboard()};
  $('#dashboardDownloadAllBtn').onclick=downloadDashboardPdfZip;
  setOnlineStatus();setupRealtime();$('#resetBtn').onclick=()=>{if(confirm('Clear this form?'))resetForm(false)};
  $('#settingsBtn').onclick=async()=>{await refreshSettingsFromCloud().catch(console.warn);$('#settingsDialog').showModal()};$('#closeSettingsBtn').onclick=()=>$('#settingsDialog').close();$('#historyBtn').onclick=()=>{renderHistory();$('#historyDialog').showModal()};
  $('#addOperatorBtn').onclick=()=>addName('operators','#newOperator');$('#addMachineBtn').onclick=()=>addName('machines','#newMachine');$('#addQuestionBtn').onclick=()=>addName('questions','#newQuestion');
  $('#newOperator').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addName('operators','#newOperator')}});$('#newMachine').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addName('machines','#newMachine')}});$('#newQuestion').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addName('questions','#newQuestion')}});
  if($('#backupDataBtn'))$('#backupDataBtn').onclick=exportBackup;if($('#restoreDataBtn'))$('#restoreDataBtn').onclick=()=>$('#restoreDataInput').click();if($('#restoreDataInput'))$('#restoreDataInput').onchange=e=>{const f=e.target.files[0];if(f)importBackup(f);e.target.value=''};
  $('#inspectionDate').onchange=updateInspectionDay;$('#historySearch').oninput=renderHistory;$('#historyDate').onchange=renderHistory;$('#clearHistoryFilters').onclick=()=>{$('#historySearch').value='';$('#historyDate').value='';renderHistory()};$('#historyDownloadAllBtn').onclick=downloadHistoryPdfZip;
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);
});
