// Pure render functions: take data, return HTML strings. No network here.
(function(){
const E = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ROLE = {client:"عميل",executor:"منفّذ",admin:"مشرف"};
const SERVICE = {proofreading:"تدقيق لغوي", formatting:"تنسيق"};
const STATUS = {requested:["طلب مقدَّم","warn"],accepted:["قيد التنفيذ",""],delivered:["تم التسليم","done"],approved:["مكتمل","done"],cancelled:["ملغي","bad"],disputed:["نزاع","bad"],open:["مفتوح",""],assigned:["مُسند",""],closed:["مغلق","bad"]};
const tag = s => { const [t,c] = STATUS[s] || [s,""]; return `<span class="tag ${c}">${E(t)}</span>`; };
const STEPS = ["requested","accepted","delivered","approved"];
const steps = s => { const i = STEPS.indexOf(s); return `<div class="steps">${STEPS.map((_,k)=>`<i class="${k<=i?"on":""}"></i>`).join("")}</div>`; };

function authView(mode){
  const up = mode === "up";
  return `<div class="card"><h3>${up?"إنشاء حساب":"تسجيل الدخول"}</h3>
  <form id="authForm">
  ${up?`<label>الاسم الظاهر</label><input name="name" required minlength="2" maxlength="40">
  <label>أنا</label><select name="role"><option value="client">عميل (عندي ملف يحتاج تدقيق أو تنسيق)</option><option value="executor">منفّذ (أدقق وأنسّق)</option></select>`:""}
  <label>البريد الإلكتروني</label><input name="email" type="email" required autocomplete="email">
  <label>كلمة المرور</label><input name="password" type="password" required minlength="8" autocomplete="${up?"new-password":"current-password"}">
  <button class="pri" type="submit">${up?"إنشاء الحساب":"دخول"}</button></form>
  <p class="muted">${up?`عندي حساب. <a href="#" data-go="in">دخول</a>`:`ليس عندي حساب. <a href="#" data-go="up">إنشاء حساب</a>`}</p>
  <p class="muted">كل التواصل والملفات داخل المنصة فقط. مشاركة وسائل تواصل خارجية قد تؤدي إلى حظر الحساب، وللمشرف الاطلاع على المحادثات لحل النزاعات.</p></div>`;
}

function jobsView(jobs, me){
  const head = me.role === "client" ? `<button class="pri" data-go="newjob">+ طلب جديد</button>` : "";
  const list = jobs.length ? jobs.map(j => `<div class="card"><div class="row sp"><h3>${E(j.title)}</h3>${tag(j.status)}</div>
    <div class="muted">${E(SERVICE[j.service])} · ${j.pages?E(j.pages)+" صفحة · ":""}${j.budget_egp!=null?"ميزانية "+E(j.budget_egp)+" ج.م":"بدون ميزانية محددة"}</div>
    <p>${E(j.description).slice(0,220)}</p>
    ${me.role==="executor" && j.status==="open" ? `<button class="pri" data-apply="${E(j.id)}" data-pages="${E(j.budget_egp??0)}">أقدّم على الطلب</button>`:""}</div>`).join("") : `<p class="muted">لا توجد طلبات حاليا.</p>`;
  return `<div class="row sp"><h2>${me.role==="executor"?"طلبات مفتوحة":"طلباتي"}</h2>${head}</div>${list}`;
}

function newJobView(){
  return `<div class="card"><h3>طلب جديد</h3><form id="jobForm">
  <label>نوع الخدمة</label><select name="service"><option value="proofreading">تدقيق لغوي</option><option value="formatting">تنسيق</option></select>
  <label>العنوان</label><input name="title" required minlength="3" maxlength="120">
  <label>الوصف</label><textarea name="description" required maxlength="4000" placeholder="اكتب ما تريد بالتفصيل. لا تكتب أرقام هاتف أو حسابات تواصل."></textarea>
  <label>عدد الصفحات</label><input name="pages" type="number" min="1" max="5000">
  <label>الميزانية بالجنيه المصري</label><input name="budget" type="number" min="0">
  <button class="pri" type="submit">نشر الطلب</button> <button class="sec" type="button" data-go="home">رجوع</button></form></div>`;
}

function ordersView(orders, me, names){
  const list = orders.length ? orders.map(o => `<div class="card" data-open="${E(o.id)}"><div class="row sp"><h3>${E(o.job_title||"طلب")}</h3>${tag(o.status)}</div>
    <div class="muted">${me.id===o.client_id?"المنفّذ":"العميل"}: ${E(names[me.id===o.client_id?o.executor_id:o.client_id]||"—")} · ${E(o.price_egp)} ج.م</div>${steps(o.status)}</div>`).join("") : `<p class="muted">لا توجد أوامر عمل بعد.</p>`;
  return `<h2>أوامر العمل</h2>${list}`;
}
  function orderView(o, msgs, files, me, names){
  const mine = me.id, isClient = mine === o.client_id, isExec = mine === o.executor_id;
  const acts = [];
  if (o.status==="requested" && isClient) acts.push(`<button class="pri" data-st="accepted">قبول المنفّذ</button>`);
  if (o.status==="requested") acts.push(`<button class="dng" data-st="cancelled">إلغاء</button>`);
  if (o.status==="accepted" && isExec) acts.push(`<button class="pri" data-st="delivered">تسليم العمل</button>`);
  if (o.status==="accepted" && isClient) acts.push(`<button class="dng" data-st="cancelled">إلغاء</button>`);
  if (o.status==="delivered" && isClient) acts.push(`<button class="pri" data-st="approved">اعتماد التسليم</button>`);
  if (["accepted","delivered"].includes(o.status)) acts.push(`<button class="sec" data-st="disputed">فتح نزاع</button>`);
  const canChat = ["requested","accepted","delivered","disputed"].includes(o.status);
  return `<button class="sec" data-go="orders">رجوع</button>
  <div class="card"><div class="row sp"><h3>${E(o.job_title||"طلب")}</h3>${tag(o.status)}</div>${steps(o.status)}
  <div class="muted">العميل: ${E(names[o.client_id]||"—")} · المنفّذ: ${E(names[o.executor_id]||"—")} · السعر المتفق عليه: ${E(o.price_egp)} ج.م</div>
  <div class="row" style="margin-top:8px">${acts.join("")}</div></div>
  <div class="card"><h3>الملفات</h3>${files.length?files.map(f=>`<div class="file"><span>${f.kind==="source"?"أصل":"تسليم"} · ${E(f.filename)} <span class="muted">${(f.size_bytes/1048576).toFixed(1)} MB</span></span><button class="sec" data-dl="${E(f.path)}">تنزيل</button></div>`).join(""):`<p class="muted">لا توجد ملفات.</p>`}
  ${canChat?`<label class="sec pick" for="fileIn">اختيار ملف</label><input type="file" id="fileIn" hidden accept=".doc,.docx,.pdf,.txt,.odt,.rtf"><span id="fname" class="muted"></span> <button class="pri" id="upBtn">رفع (حتى 50 ميجا)</button>`:""}</div>
  <div class="card"><h3>المحادثة</h3><div class="chat" id="chat">${msgs.map(m=>`<div class="msg ${m.sender_id===mine?"me":""}"><small>${E(names[m.sender_id]||"")}</small>${E(m.body)}</div>`).join("")||`<span class="muted">ابدأ المحادثة.</span>`}</div>
  ${canChat?`<form id="msgForm" class="row"><input name="body" maxlength="2000" required placeholder="اكتب رسالة" style="flex:1;margin:0"><button class="pri">إرسال</button></form>`:`<p class="muted">المحادثة مغلقة.</p>`}</div>`;
}

function adminView(users, orders){
  return `<h2>لوحة المشرف</h2><div class="card"><h3>المستخدمون (${users.length})</h3>${users.map(u=>`<div class="file"><span>${E(u.display_name)} <span class="tag ${u.banned?"bad":""}">${u.banned?"محظور":E(ROLE[u.role]||u.role)}</span></span>
  ${u.role==="admin"?"":`<button class="${u.banned?"sec":"dng"}" data-ban="${E(u.id)}" data-val="${u.banned?"0":"1"}">${u.banned?"رفع الحظر":"حظر"}</button>`}</div>`).join("")}</div>
  <div class="card"><h3>كل أوامر العمل (${orders.length})</h3>${orders.map(o=>`<div class="file" data-open="${E(o.id)}"><span>${E(o.job_title||"طلب")}</span>${tag(o.status)}</div>`).join("")||`<p class="muted">لا يوجد.</p>`}</div>`;
}

window.UI = {E, authView, jobsView, newJobView, ordersView, orderView, adminView};
})();
