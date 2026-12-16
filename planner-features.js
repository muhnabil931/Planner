const PLAN_KEY='planner.plans.v1';
const UNITS=[{v:'biji',l:'Biji (1, 2, 3, …)',int:true},{v:'kali',l:'Kali',int:true},{v:'halaman',l:'Halaman',int:true},{v:'buku',l:'Buku',int:true},{v:'bab',l:'Bab',int:true},{v:'sesi',l:'Sesi',int:true},{v:'hari',l:'Hari',int:true},{v:'%',l:'Persentase (%)',pct:true},{v:'menit',l:'Menit'},{v:'jam',l:'Jam'},{v:'km',l:'Kilometer (km)'},{v:'kg',l:'Kilogram (kg)'},{v:'liter',l:'Liter'},{v:'rupiah',l:'Rupiah'}];
function unitInfo(v){const s=String(v||'').trim().toLowerCase();return UNITS.find(u=>u.v===s)||null}
$('#planUnitSelect').innerHTML=UNITS.map(u=>`<option value="${u.v}">${u.l}</option>`).join('')+'<option value="__custom">Lainnya (tulis sendiri)…</option>';
function applyUnitRules(){const info=unitInfo($('#planUnit').value),whole=!!info?.int;$('#planTarget').step=whole?'1':'any';$('#planTarget').min=whole?'1':'0.01';$('#planActual').step=whole?'1':'any';if(!$('#planUnit').disabled)$('#planUnitHint').textContent=info?.pct?'Persentase: isi target 100 untuk 100%. Capaian ditulis dalam persen.':whole?'Bilangan utuh (1, 2, 3, …). Satuan yang sama dipakai semua turunannya.':'Pakai satuan yang sama pada semua turunannya.'}
function syncUnitUI(){const sel=$('#planUnitSelect'),input=$('#planUnit');if(!String(input.value||'').trim())input.value='biji';const info=unitInfo(input.value);sel.value=info?info.v:'__custom';input.hidden=sel.value!=='__custom';sel.disabled=input.disabled;applyUnitRules()}
$('#planUnitSelect').onchange=()=>{const sel=$('#planUnitSelect'),input=$('#planUnit');if(sel.value==='__custom'){input.value='';input.hidden=false;input.focus()}else{input.value=sel.value;input.hidden=true;if(sel.value==='%'&&!$('#planTarget').value)$('#planTarget').value=100}applyUnitRules()};
$('#planUnit').addEventListener('input',applyUnitRules);
function syncContributionStep(){const plan=plans.find(p=>p.id===$('#taskPlanTarget').value),info=unitInfo(plan?.unit),whole=!!info?.int,input=$('#taskContribution');input.step=whole?'1':'any';input.min=whole?'1':'0.01';const label=$('#taskContributionWrap label');if(label)label.textContent=plan?`Kontribusi saat tugas selesai (${plan.unit})`:'Nilai kontribusi saat tugas selesai'}
let plans=JSON.parse(localStorage.getItem(PLAN_KEY)||'[]'),editingTaskId=null,editingPlanId=null,planParentId=null,planPeriodType='year';
function persistPlans(){localStorage.setItem(PLAN_KEY,JSON.stringify(plans));renderPlans();window.PlannerSync?.changed()}
function pType(t){return ({year:'Tahunan',month:'Bulanan',week:'Mingguan',day:'Harian'})[t]}
function pLabel(p){const d=new Date(p.periodStart+'T12:00:00');return p.periodType==='year'?d.getFullYear():p.periodType==='month'?fmt(d,{month:'long',year:'numeric'}):p.periodType==='week'?'Pekan mulai '+fmt(d,{day:'numeric',month:'short'}):fmt(d,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}
const planOrd=p=>p&&p.order!==undefined&&p.order!==null&&Number.isFinite(Number(p.order))?Number(p.order):Infinity;
function planCmp(a,b){const x=planOrd(a),y=planOrd(b);return x===y?0:x<y?-1:1}
function pKids(p){return plans.filter(x=>x.parentId===p.id).sort(planCmp)}
function planSiblings(p){const par=p.parentId&&plans.find(x=>x.id===p.parentId);return par?pKids(par):planRoots()}
function moveBtns(p){const sib=planSiblings(p);if(sib.length<2)return'';const i=sib.findIndex(x=>x.id===p.id);return `<button class="plan-move" data-pmove="${esc(p.id)}" data-dir="-1" ${i<=0?'disabled':''} title="Naikkan urutan" aria-label="Naikkan urutan">↑</button><button class="plan-move" data-pmove="${esc(p.id)}" data-dir="1" ${i<0||i>=sib.length-1?'disabled':''} title="Turunkan urutan" aria-label="Turunkan urutan">↓</button>`}
function movePlan(id,dir){const p=plans.find(x=>x.id===id);if(!p)return;const sib=planSiblings(p),i=sib.findIndex(x=>x.id===id),j=i+dir;if(i<0||j<0||j>=sib.length)return;[sib[i],sib[j]]=[sib[j],sib[i]];const now=Date.now();sib.forEach((x,n)=>{if(x.order!==n){x.order=n;x.updatedAt=now}});persistPlans()}
document.addEventListener('click',e=>{const mv=e.target.closest('[data-pmove]');if(mv&&!mv.disabled){e.preventDefault();movePlan(mv.dataset.pmove,Number(mv.dataset.dir))}});
(()=>{const st=document.createElement('style');st.textContent='.plan-actions .plan-move{min-width:30px;font-weight:700}.plan-actions .plan-move[disabled]{opacity:.3;cursor:default}';document.head.appendChild(st)})();
function pActual(p){return Number(p.actual||0)+tasks.filter(t=>t.done&&t.targetPlanId===p.id&&t.date===p.periodStart).reduce((sum,t)=>sum+(Number(t.targetContribution)||1),0)}
/* Capaian dihitung dalam satuan asli (tanpa dibatasi 100% per turunan) lalu digulung ke atas:
   target induk = yang lebih besar antara catatan capaian induk sendiri dan jumlah capaian turunannya.
   Jadi 60 halaman yang selesai di hari Senin langsung menuntaskan target pekan itu, dan ikut naik ke bulan serta tahun. */
/* ===== Target harian tersinkron (carry-over kelebihan) =====
   Semua target harian yang satu induk teratas (satu target tahunan) membentuk satu deret waktu.
   Capaian tiap hari dihitung berurutan: capaian sendiri + kelebihan yang terbawa dari hari-hari sebelumnya.
   Bagian yang melebihi target hari itu dibawa ke hari berikutnya (lintas pekan dan bulan), sehingga bila
   Selasa sudah memenuhi target Rabu–Jumat, hari-hari itu otomatis terpenuhi dan sisanya terus mengalir.
   Kekurangan tidak pernah dibawa mundur atau maju; hanya kelebihan yang mengalir ke depan.
   Sisa kelebihan di hari terakhir deret tetap dihitung di hari itu agar total tidak hilang ke tingkat di atasnya. */
function computeCarry(planList,taskList){
  const byId=new Map(planList.map(p=>[p.id,p])),sums=new Map();
  for(const t of taskList){if(!t||!t.done||!t.targetPlanId)continue;const k=t.targetPlanId+'|'+t.date;sums.set(k,(sums.get(k)||0)+(Number(t.targetContribution)||1))}
  const ownOf=p=>Number(p.actual||0)+(sums.get(p.id+'|'+p.periodStart)||0);
  const rootOf=p=>{let x=p,n=0;while(x.parentId&&byId.has(x.parentId)&&n++<12)x=byId.get(x.parentId);return x.id};
  const groups=new Map();
  for(const p of planList){if(p.periodType!=='day'||!p.periodStart)continue;const g=rootOf(p);if(!groups.has(g))groups.set(g,[]);groups.get(g).push(p)}
  const out=new Map();
  for(const list of groups.values()){
    list.sort((a,b)=>String(a.periodStart).localeCompare(String(b.periodStart))||planOrd(a)-planOrd(b)||String(a.id).localeCompare(String(b.id)));
    let pot=0,src='';
    list.forEach((p,i)=>{
      const own=ownOf(p),target=Number(p.target)||0,cin=pot,from=src,avail=own+cin;
      if(target<=0){out.set(p.id,{own,cin:0,used:0,credited:own,cout:cin,final:own,from:'',open:false});return}
      const credited=Math.min(target,avail),cout=Math.max(0,avail-target),last=i===list.length-1;
      if(own>target)src=p.periodStart;
      pot=cout;if(!pot)src='';
      out.set(p.id,{own,cin,used:Math.max(0,credited-Math.min(own,target)),credited,cout,final:credited+(last?cout:0),from,open:last&&cout>0});
    });
  }
  return out;
}
let _carryMemo=null;
function carryMap(){if(!_carryMemo){_carryMemo=computeCarry(plans,tasks);Promise.resolve().then(()=>{_carryMemo=null})}return _carryMemo}
window.PlannerCarry={compute:computeCarry};
function pAmount(p,depth=0){if(depth>8)return 0;const kids=pKids(p),cm=p.periodType==='day'?carryMap().get(p.id):null,own=cm?cm.final:(Number(pActual(p))||0);if(!kids.length)return own;const sum=kids.reduce((s,c)=>s+pAmount(c,depth+1),0);return Math.max(own,sum)}
function pPct(p,depth=0){const t=Number(p.target)||0;if(depth>8||t<=0)return 0;return Math.max(0,Math.min(100,pAmount(p)/t*100))}
function pNode(p,depth=0){const kids=pKids(p),pct=pPct(p),next={year:'month',month:'week',week:'day'}[p.periodType];return `<article class="plan-card ${depth?'child':''}"><div class="plan-head"><div><div class="plan-name">${esc(p.title)}</div><div class="plan-meta">${pType(p.periodType)} · ${pLabel(p)}</div></div><div class="plan-actions">${moveBtns(p)}${next?`<button data-breakdown="${p.id}">＋ Tambah ${pType(next).toLowerCase()}</button>`:''}<button data-pedit="${p.id}">Edit</button><button class="danger" data-pdelete="${p.id}">Hapus</button></div></div><div class="plan-progress"><div class="progress-bar"><i style="width:${pct}%"></i></div><b>${Math.round(pct)}%</b></div><div class="plan-amount">Capaian ${Number(pAmount(p).toFixed(2)).toLocaleString('id-ID')}${kids.length?' (gabungan turunan &amp; catatan sendiri)':''} · target ${Number(p.target).toLocaleString('id-ID')} ${esc(p.unit)}</div>${paceHTML(p,kids)}${depth>6?'':kids.map(c=>pNode(c,depth+1)).join('')}</article>`}
function brokenPlanCard(p){return `<article class="plan-card"><div class="plan-head"><div><div class="plan-name">${esc(p.title||'Target tanpa nama')}</div><div class="plan-meta">Data target ini tidak lengkap. Hapus lalu buat ulang.</div></div><div class="plan-actions"><button class="danger" data-pdelete="${esc(p.id)}">Hapus</button></div></div></article>`}
function planRoots(){
  const ids=new Set(plans.map(x=>x.id)),roots=plans.filter(x=>!x.parentId||!ids.has(x.parentId)),seen=new Set();
  const mark=r=>{const q=[r];while(q.length){const c=q.pop();if(seen.has(c.id))continue;seen.add(c.id);plans.filter(x=>x.parentId===c.id).forEach(k=>q.push(k))}};
  roots.forEach(mark);
  plans.forEach(x=>{if(!seen.has(x.id)){roots.push(x);mark(x)}});
  return roots.sort((a,b)=>planCmp(a,b)||String(a.periodStart||'').localeCompare(String(b.periodStart||'')));
}
function renderPlans(){const roots=planRoots();$('#planRootList').innerHTML=roots.length?roots.map(p=>{try{return pNode(p)}catch(e){console.error('Target gagal ditampilkan',p,e);return brokenPlanCard(p)}}).join(''):'<div class="plan-empty">Belum ada target tahunan. Tambahkan target utama, lalu turunkan menjadi target bulanan, mingguan, dan harian.</div>';window.PlannerSync?.decoratePlans?.()}
function childDate(parent,type){const d=new Date(parent.periodStart+'T12:00:00');if(type==='month'&&parent.periodType!=='year')d.setMonth(d.getMonth()+1);if(type==='week')d.setDate(d.getDate()+7);if(type==='day')d.setDate(d.getDate()+1);if(type==='week')d.setDate(d.getDate()-((d.getDay()+6)%7));return iso(d)}
function openPlan(type='year',parent=null,plan=null){editingPlanId=plan?.id||null;planParentId=parent?.id||plan?.parentId||null;planPeriodType=plan?.periodType||type;$('#planModalTitle').textContent=(plan?'Edit ':'Target ')+pType(planPeriodType).toLowerCase();$('#planTitle').value=plan?.title||'';$('#planDate').type=planPeriodType==='year'?'number':'date';$('#planDate').value=plan?(planPeriodType==='year'?plan.periodStart.slice(0,4):plan.periodStart):(parent?childDate(parent,planPeriodType):String(new Date().getFullYear()));$('#planPeriodLabel').textContent=pType(planPeriodType);$('#planTarget').value=plan?.target??(parent?Number((parent.target/({year:12,month:4.3,week:7}[parent.periodType])).toFixed(2)):'');$('#planUnit').value=plan?.unit||parent?.unit||'';$('#planUnit').disabled=!!parent;$('#planUnitHint').textContent=parent?`Satuan mengikuti target induk: ${parent.unit}`:'Satuan akan dipakai bersama oleh turunannya.';$('#planActual').value=plan?.actual??0;syncUnitUI();$('#planModal').classList.add('open')}
$('#addYearPlan').onclick=()=>openPlan();$('#planCancel').onclick=()=>$('#planModal').classList.remove('open');$('#planModal').onclick=e=>{if(e.target.id==='planModal')e.currentTarget.classList.remove('open')};$('#planForm').onsubmit=e=>{e.preventDefault();const parent=plans.find(x=>x.id===planParentId);let date=$('#planDate').value;if(planPeriodType==='year')date=date+'-01-01';if(planPeriodType==='month')date=date.slice(0,7)+'-01';if(planPeriodType==='week'){const d=new Date(date+'T12:00:00');d.setDate(d.getDate()-((d.getDay()+6)%7));date=iso(d)}const old=plans.find(x=>x.id===editingPlanId),item={...(old||{}),id:old?.id||crypto.randomUUID(),parentId:planParentId,periodType:planPeriodType,periodStart:date,title:$('#planTitle').value.trim(),target:Number($('#planTarget').value),unit:parent?.unit||$('#planUnit').value.trim(),actual:Number($('#planActual').value),updatedAt:Date.now()};if(old)plans=plans.map(x=>x.id===old.id?item:x);else plans.push(item);persistPlans();$('#planForm').reset();$('#planModal').classList.remove('open');toast(old?'Target diperbarui':'Target ditambahkan')};
document.addEventListener('click',e=>{const edit=e.target.closest('[data-edit]');if(edit){const t=tasks.find(x=>x.id===edit.dataset.edit);if(!t)return;editingTaskId=t.id;$('#taskModalTitle').textContent='Edit tugas';$('#title').value=t.title;$('#note').value=t.note||'';$('#due').value=t.date;$('#taskTime').value=t.time||'';$('#shiftInput').value=taskShift(t);$('#shiftInput').disabled=!!t.time;$('#priorityInput').value=t.priority||'Sedang';$('#modal').classList.add('open');return}const br=e.target.closest('[data-breakdown]');if(br){const p=plans.find(x=>x.id===br.dataset.breakdown),type={year:'month',month:'week',week:'day'}[p?.periodType];if(p)openPlan(type,p);return}const pe=e.target.closest('[data-pedit]');if(pe){const p=plans.find(x=>x.id===pe.dataset.pedit);if(p)openPlan(null,null,p);return}const pd=e.target.closest('[data-pdelete]');if(pd){const p=plans.find(x=>x.id===pd.dataset.pdelete);if(p&&confirm(`Hapus “${p.title}” beserta semua target turunannya?`)){const ids=new Set([p.id]);let more=true;while(more){more=false;plans.forEach(x=>{if(ids.has(x.parentId)&&!ids.has(x.id)){ids.add(x.id);more=true}})}ids.forEach(id=>window.PlannerSync?.remove(id));plans=plans.filter(x=>!ids.has(x.id));persistPlans();toast('Target dihapus')}}});
$('#taskForm').onsubmit=e=>{e.preventDefault();const time=$('#taskTime').value,vals={title:$('#title').value.trim(),note:$('#note').value.trim(),date:$('#due').value,time,shift:time?shiftForTime(time):$('#shiftInput').value,priority:$('#priorityInput').value,updatedAt:Date.now()};if(editingTaskId){tasks=tasks.map(t=>t.id===editingTaskId?{...t,...vals}:t);toast('Tugas diperbarui')}else{tasks.push({id:crypto.randomUUID(),...vals,done:false});toast('Tugas berhasil ditambahkan')}editingTaskId=null;save();e.target.reset();$('#taskModalTitle').textContent='Tambahkan tugas';$('#shiftInput').disabled=false;$('#modal').classList.remove('open')};document.querySelectorAll('.mode-tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.mode-tab').forEach(x=>x.classList.toggle('active',x===b));$('#taskMode').hidden=b.dataset.mode!=='tasks';$('#planMode').hidden=b.dataset.mode!=='plans'});renderPlans();window.renderPlans=renderPlans;
$('#addBtn').onclick=()=>{editingTaskId=null;$('#taskForm').reset();$('#taskModalTitle').textContent='Tambahkan tugas';$('#due').value=todayISO;$('#taskTime').value='';$('#shiftInput').value='Pagi';$('#shiftInput').disabled=false;$('#priorityInput').value='Sedang';$('#modal').classList.add('open');$('#title').focus()};$('#cancel').onclick=()=>{editingTaskId=null;$('#modal').classList.remove('open')};
function fillTaskPlanOptions(date,selected=''){const select=$('#taskPlanTarget'),eligible=plans.filter(p=>p.periodType==='day'&&p.periodStart===date);select.innerHTML='<option value="">Tanpa target</option>'+eligible.map(p=>`<option value="${p.id}">${esc(p.title)} · ${esc(p.unit)}</option>`).join('');select.value=eligible.some(p=>p.id===selected)?selected:'';$('#taskContributionWrap').hidden=!select.value;syncContributionStep()}
$('#due').addEventListener('change',()=>fillTaskPlanOptions($('#due').value));$('#taskPlanTarget').addEventListener('change',()=>{$('#taskContributionWrap').hidden=!$('#taskPlanTarget').value;syncContributionStep()});
document.addEventListener('click',e=>{const b=e.target.closest('[data-edit]');if(b){const t=tasks.find(x=>x.id===b.dataset.edit);if(t){fillTaskPlanOptions(t.date,t.targetPlanId||'');$('#taskContribution').value=t.targetContribution||1}}});
$('#addBtn').onclick=()=>{editingTaskId=null;$('#taskForm').reset();$('#taskModalTitle').textContent='Tambahkan tugas';$('#due').value=todayISO;fillTaskPlanOptions(todayISO);$('#taskContribution').value=1;$('#taskTime').value='';$('#shiftInput').value='Pagi';$('#shiftInput').disabled=false;$('#priorityInput').value='Sedang';$('#modal').classList.add('open');$('#title').focus()};
$('#taskForm').onsubmit=e=>{e.preventDefault();const time=$('#taskTime').value,endTime=$('#taskEndTime').value;if(endTime&&!time){toast('Isi jam mulai terlebih dahulu');return}if(endTime&&endTime<=time){toast('Jam selesai harus setelah jam mulai');return}const vals={title:$('#title').value.trim(),note:$('#note').value.trim(),date:$('#due').value,time,endTime:endTime||'',shift:time?shiftForTime(time):$('#shiftInput').value,priority:$('#priorityInput').value,targetPlanId:$('#taskPlanTarget').value||null,targetContribution:Number($('#taskContribution').value)||1,updatedAt:Date.now()};if(editingTaskId){tasks=tasks.map(t=>t.id===editingTaskId?{...t,...vals}:t);toast('Tugas diperbarui')}else{tasks.push({id:crypto.randomUUID(),...vals,done:false});toast('Tugas berhasil ditambahkan')}editingTaskId=null;save();e.target.reset();$('#taskModalTitle').textContent='Tambahkan tugas';$('#shiftInput').disabled=false;$('#modal').classList.remove('open')};

/* ===== Progres target yang berjalan seiring realisasi ===== */
function fmtN(n){return (Number(n)||0).toLocaleString('id-ID',{maximumFractionDigits:2})}
function dayNum(s){s=String(s||'');const n=Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))/864e5;return Number.isFinite(n)?n:NaN}
function planEnd(p){const d=new Date(p.periodStart+'T12:00:00');if(isNaN(d))return String(p.periodStart||'');if(p.periodType==='year')return d.getFullYear()+'-12-31';if(p.periodType==='month')return iso(new Date(d.getFullYear(),d.getMonth()+1,0,12));if(p.periodType==='week'){d.setDate(d.getDate()+6);return iso(d)}return p.periodStart}
function planRemain(p){return Math.max(0,Number(p.target)*(1-pPct(p)/100))}
function paceInfo(p){
  const pct=pPct(p),s=dayNum(p.periodStart),e=dayNum(planEnd(p)),t=dayNum(todayISO),len=e-s+1;
  if(pct>=100){const c=p.periodType==='day'?carryMap().get(p.id):null;return{cls:'done',text:c&&c.used>0&&c.own<Number(p.target)?'Terpenuhi dari kelebihan hari sebelumnya':'Target tercapai'}}
  if(t<s)return{cls:'wait',text:'Belum dimulai'};
  if(t>e)return{cls:'late',text:'Periode berakhir'};
  if(p.periodType==='day')return{cls:'run',text:'Berjalan hari ini'};
  const exp=(t-s)/len*100,diff=pct-exp;
  return diff>=5?{cls:'ahead',text:`Di depan jadwal (+${Math.round(diff)}%)`}:diff>-10?{cls:'ok',text:'Sesuai jalur'}:{cls:'late',text:`Tertinggal ${Math.round(-diff)}% dari jadwal`};
}
function carryDateLabel(s){return s?fmt(new Date(s+'T12:00:00'),{weekday:'long',day:'numeric',month:'short'}):'hari sebelumnya'}
function carryHTML(p){
  if(p.periodType!=='day')return'';const c=carryMap().get(p.id);if(!c)return'';const u=esc(p.unit),rows=[];
  if(c.used>0)rows.push(`↩ Ditutup ${fmtN(c.used)} ${u} dari kelebihan ${esc(carryDateLabel(c.from))}`+(c.own>0?` (capaian sendiri ${fmtN(c.own)})`:''));
  if(c.cout>0)rows.push(c.open?`⬆ Kelebihan ${fmtN(c.cout)} ${u} belum terpakai (belum ada target harian setelahnya)`:`➜ Kelebihan ${fmtN(c.cout)} ${u} dibawa ke target hari berikutnya`);
  return rows.length?`<div class="plan-carry">${rows.join('<br>')}</div>`:'';
}
function paceHTML(p,kids){
  const i=paceInfo(p),linked=kids.length?[]:tasks.filter(t=>t.targetPlanId===p.id),done=linked.filter(t=>t.done).length;
  return `<div class="plan-pace ${i.cls}"><span class="pace-badge">${i.text}</span><span>sisa ${fmtN(planRemain(p))} ${esc(p.unit)}</span>${linked.length?`<span>${done}/${linked.length} tugas terealisasi</span>`:''}</div>${carryHTML(p)}`;
}
function targetChain(p){const out=[];let x=p;while(x){out.push(x);x=plans.find(y=>y.id===x.parentId)}return out}
function chainText(p){return targetChain(p).map(x=>`${pType(x.periodType)} ${Math.round(pPct(x))}%`).join(' → ')}
/* Chip target di tiap tugas: terlihat tugas ini menambah berapa ke target mana */
const _taskHTML=taskHTML;
taskHTML=function(t){
  const html=_taskHTML(t);try{return _rangeTask(t,_chipTask(t,html))}catch(e){console.error(e);return html}
};
function _chipTask(t,html){
  const p=t.targetPlanId&&plans.find(x=>x.id===t.targetPlanId);if(!p)return html;
  const chip=`<div class="task-target ${t.done?'got':''}">◎ ${esc(p.title)} · ${t.done?'+':'akan menambah '}${fmtN(Number(t.targetContribution)||1)} ${esc(p.unit)} · ${Math.round(pPct(p))}%</div>`;
  const i=html.indexOf('class="task-title"'),j=i<0?-1:html.indexOf('</div>',i);
  return j<0?html:html.slice(0,j+6)+chip+html.slice(j+6);
};
/* Kartu "Target berjalan" di samping agenda */
function renderRunning(){try{_renderRunning()}catch(e){console.error('Kartu target berjalan gagal',e)}}
function _renderRunning(){
  const side=document.querySelector('.side');if(!side)return;
  let c=document.getElementById('runningCard');
  if(!c){c=document.createElement('section');c.id='runningCard';c.className='side-card';side.insertBefore(c,side.children[1]||null)}
  const ord={day:0,week:1,month:2,year:3},act=plans.filter(p=>p.periodStart<=todayISO&&todayISO<=planEnd(p)).sort((a,b)=>ord[a.periodType]-ord[b.periodType]);
  c.innerHTML='<h3 class="side-title">Target berjalan</h3>'+(act.length?act.map(p=>{try{const pct=Math.round(pPct(p)),i=paceInfo(p);return `<div class="run-item"><div class="run-top"><span class="run-name">${esc(p.title)}</span><b>${pct}%</b></div><div class="progress-bar"><i style="width:${pct}%"></i></div><div class="run-meta">${pType(p.periodType)} · <span class="pace-text ${i.cls}">${i.text}</span> · ${fmtN(pAmount(p))}/${fmtN(p.target)} ${esc(p.unit)}</div></div>`}catch(e){console.error(e);return''}}).join(''):'<div class="run-empty">Belum ada target aktif hari ini. Buat di tab “Target bertingkat”.</div>');
}
const _render=render;render=function(){_render();renderRunning()};
const _renderPlans=renderPlans;renderPlans=function(){_renderPlans();renderRunning()};window.renderPlans=renderPlans;
/* Umpan balik langsung saat tugas direalisasikan (dicentang) */
document.addEventListener('click',e=>{
  const c=e.target.closest('[data-check]');if(!c)return;
  const t=tasks.find(x=>x.id===c.dataset.check),p=t?.done&&t.targetPlanId&&plans.find(x=>x.id===t.targetPlanId);if(!p)return;
  toast(`Terealisasi · ${p.title}: ${fmtN(pAmount(p))}/${fmtN(p.target)} ${p.unit} · ${chainText(p)}`);
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4500);
});
(()=>{const st=document.createElement('style');st.textContent=`.plan-carry{margin-top:6px;font-size:12px;line-height:1.55;color:#e9c783}.plan-pace{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin-top:6px;font-size:12px;color:#91a3bc}.pace-badge{font-weight:700;border-radius:99px;padding:3px 9px;background:#141925;color:#edd098}.plan-pace.ok .pace-badge{background:#17352f;color:#a8e8c8}.plan-pace.ahead .pace-badge,.plan-pace.done .pace-badge{background:#101724;color:#e9c783}.plan-pace.late .pace-badge{background:#492b31;color:#ffb8a8}.plan-pace.wait .pace-badge{background:#171a21;color:#91a3bc}.task-target{font-size:11px;color:#eac886;margin-top:5px}.task-target.got{color:#8ee3b4}.run-item{margin-bottom:15px}.run-item:last-child{margin-bottom:0}.run-top{display:flex;justify-content:space-between;gap:10px;font-size:13px}.run-name{font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.run-top b{color:#edd098}.run-item .progress-bar{margin-top:7px}.run-meta{font-size:11px;color:#91a3bc;margin-top:6px}.pace-text.ok,.pace-text.done{color:#8ee3b4}.pace-text.ahead{color:#e9c783}.pace-text.late{color:#ffb8a8}.run-empty{font-size:12px;color:#91a3bc;line-height:1.5}.toast{max-width:min(92vw,520px);text-align:center}`;document.head.appendChild(st)})();
renderRunning();

/* ===== Jam mulai & selesai planning ===== */
var MAX_AUTO_MIN=240,DEFAULT_MIN=60;
function hmMin(v){const m=/^(\d{2}):(\d{2})$/.exec(String(v||''));return m?Number(m[1])*60+Number(m[2]):NaN}
function minHM(n){return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`}
function taskPool(t){const all=typeof tasks!=='undefined'?tasks:[];if(!t.__p)return all;try{return window.PlannerSync?.scopeTasks?window.PlannerSync.scopeTasks(all).filter(x=>x.__p):[]}catch{return[]}}
/* Jam selesai: pakai yang diisi; bila kosong, ikut jam mulai planning berikutnya di hari yang sama. */
function taskEnd(t){
  const s=hmMin(t&&t.time);if(isNaN(s))return'';
  const e=hmMin(t.endTime);if(!isNaN(e)&&e>s)return minHM(e);
  let next=Infinity;for(const x of taskPool(t)){if(!x||x.id===t.id||x.date!==t.date)continue;const m=hmMin(x.time);if(!isNaN(m)&&m>s&&m<next)next=m}
  const end=next<Infinity?Math.min(next,s+MAX_AUTO_MIN):s+DEFAULT_MIN;
  return minHM(Math.min(end,23*60+59));
}
function _rangeTask(t,html){
  if(!t.time)return html;const end=taskEnd(t),auto=!(hmMin(t.endTime)>hmMin(t.time));
  return html.replace(/<div class="task-time">[^<]*<\/div>/,`<div class="task-time">${esc(t.time)}–${esc(end)}${auto?' <span class="time-auto">otomatis</span>':''}</div>`);
}
(()=>{const st=document.createElement('style');st.textContent='.time-auto{font-weight:500;font-size:10px;color:#7f93ad;margin-left:4px}';document.head.appendChild(st)})();
function syncEndField(){const start=$('#taskTime').value,end=$('#taskEndTime');end.disabled=!start;if(!start)end.value=''}
$('#taskTime').addEventListener('input',syncEndField);$('#taskTime').addEventListener('change',syncEndField);
const _addBtnClick=$('#addBtn').onclick;$('#addBtn').onclick=()=>{_addBtnClick();$('#taskEndTime').value='';syncEndField()};
document.addEventListener('click',e=>{const b=e.target.closest('[data-edit]');if(!b)return;const t=tasks.find(x=>x.id===b.dataset.edit);if(!t)return;syncEndField();$('#taskEndTime').value=t.endTime||''});
if(typeof window.render==='function')render();
