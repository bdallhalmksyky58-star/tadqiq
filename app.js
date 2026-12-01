(function(){
const $ = s => document.querySelector(s), view = $("#view"), nav = $("#nav");
const sb = supabase.createClient(CFG.URL, CFG.KEY);
let me = null, names = {}, timer = null, current = {tab:"home"};
const toast = t => { const e=$("#toast"); e.textContent=t; e.hidden=false; setTimeout(()=>e.hidden=true,3500); };
const fail = e => toast("حدث خطأ: " + (e && e.message ? e.message : "غير مسموح"));
const show = h => { view.innerHTML = h; };

async function loadMe(){
  const { data:{ session } } = await sb.auth.getSession();
  if (!session) { me = null; return; }
  const { data } = await sb.from("profiles").select("*").eq("id", session.user.id).single();
  me = data;
}
async function loadNames(ids){
  const need = [...new Set(ids)].filter(i => i && !names[i]);
  if (!need.length) return;
  const { data } = await sb.from("profiles").select("id,display_name").in("id", need);
  (data||[]).forEach(p => names[p.id] = p.display_name);
}
function renderNav(){
  nav.innerHTML = me ? `<button data-go="home">${me.role==="executor"?"الطلبات":"طلباتي"}</button><button data-go="orders">أوامر العمل</button>${me.role==="admin"?'<button data-go="admin">المشرف</button>':""}<button data-go="out">خروج</button>` : "";
}
async function go(tab, arg){
  clearInterval(timer);
  await loadMe(); renderNav();
  if (!me) return show(UI.authView(tab==="up"?"up":"in"));
  if (me.banned) return show('<div class="card"><h3>الحساب موقوف</h3><p class="muted">تواصل مع المشرف عبر الموقع.</p></div>');
  current = {tab, arg};
  try {
    if (tab==="home") {
      let q = sb.from("jobs").select("*").order("created_at",{ascending:false});
      if (me.role==="client") q = q.eq("client_id", me.id); else q = q.eq("status","open");
      const { data, error } = await q; if (error) throw error;
      show(UI.jobsView(data||[], me));
    } else if (tab==="newjob") show(UI.newJobView());
    else if (tab==="orders") {
      const { data, error } = await sb.from("orders").select("*, jobs(title)").order("created_at",{ascending:false}); if (error) throw error;
      const os = (data||[]).map(o => ({...o, job_title:o.jobs && o.jobs.title}));
      await loadNames(os.flatMap(o=>[o.client_id,o.executor_id]));
      show(UI.ordersView(os, me, names));
    } else if (tab==="order") await openOrder(arg);
    else if (tab==="admin" && me.role==="admin") {
      const [u,o] = await Promise.all([sb.from("profiles").select("*").order("created_at"), sb.from("orders").select("*, jobs(title)")]);
      show(UI.adminView(u.data||[], (o.data||[]).map(x=>({...x, job_title:x.jobs&&x.jobs.title}))));
    } else if (tab==="out") { await sb.auth.signOut(); me=null; go("in"); }
  } catch(e){ fail(e); }
}
async function openOrder(id){
  const { data:o, error } = await sb.from("orders").select("*, jobs(title)").eq("id",id).single(); if (error) throw error;
  o.job_title = o.jobs && o.jobs.title;
  const [m,f] = await Promise.all([sb.from("messages").select("*").eq("order_id",id).order("id"), sb.from("order_files").select("*").eq("order_id",id).order("created_at")]);
  await loadNames([o.client_id,o.executor_id]);
  show(UI.orderView(o, m.data||[], f.data||[], me, names));
  const c = $("#chat"); if (c) c.scrollTop = c.scrollHeight;
  clearInterval(timer);
  timer = setInterval(async () => { // light polling, 6s, only while the order is open
    if (document.hidden || current.tab!=="order" || document.activeElement?.id==="fileIn" || document.activeElement?.name==="body") return;
    const r = await sb.from("messages").select("id",{count:"exact",head:true}).eq("order_id",id);
    if (r.count !== (m.data||[]).length) openOrder(id).catch(()=>{});
  }, 6000);
        }
  document.addEventListener("click", async e => {
  const t = e.target.closest("[data-go],[data-apply],[data-open],[data-st],[data-ban],[data-dl],#upBtn"); if (!t) return;
  if (t.dataset.go) { e.preventDefault(); return go(t.dataset.go); }
  try {
    if (t.dataset.open) return go("order", t.dataset.open);
    if (t.dataset.apply) {
      const p = parseInt(prompt("السعر الذي تقترحه بالجنيه المصري", t.dataset.pages||"")); if (isNaN(p)||p<0) return;
      const { error } = await sb.from("orders").insert({ job_id:t.dataset.apply, price_egp:p, client_id:me.id, executor_id:me.id }); if (error) throw error;
      toast("تم إرسال طلبك"); return go("orders");
    }
    if (t.dataset.st) {
      if (["cancelled","disputed"].includes(t.dataset.st) && !confirm("متأكد؟")) return;
      const { error } = await sb.from("orders").update({ status:t.dataset.st }).eq("id", current.arg); if (error) throw error;
      return go("order", current.arg);
    }
    if (t.dataset.ban) {
      const { error } = await sb.from("profiles").update({ banned: t.dataset.val==="1" }).eq("id", t.dataset.ban); if (error) throw error;
      return go("admin");
    }
    if (t.dataset.dl) {
      const { data, error } = await sb.storage.from(CFG.BUCKET).createSignedUrl(t.dataset.dl, 60); if (error) throw error;
      return window.open(data.signedUrl, "_blank");
    }
    if (t.id==="upBtn") {
      const f = $("#fileIn").files[0]; if (!f) return toast("اختر ملفا");
      if (f.size > 50*1024*1024) return toast("الحد الأقصى 50 ميجا");
      const o = current.arg, { data:ord } = await sb.from("orders").select("client_id").eq("id",o).single();
      const safe = f.name.replace(/[^\w.\-]+/g,"_").slice(-60) || "file";
      const path = `${o}/${crypto.randomUUID().slice(0,8)}-${safe}`;
      const up = await sb.storage.from(CFG.BUCKET).upload(path, f); if (up.error) throw up.error;
      const ins = await sb.from("order_files").insert({ order_id:o, uploader_id:me.id, kind: me.id===ord.client_id?"source":"delivery", path, filename:f.name, size_bytes:f.size });
      if (ins.error) { await sb.storage.from(CFG.BUCKET).remove([path]); throw ins.error; }
      return go("order", o);
    }
  } catch(err){ fail(err); }
});
  document.addEventListener("change", e => { if (e.target.id==="fileIn") $("#fname").textContent = e.target.files[0] ? e.target.files[0].name : ""; });

document.addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, d = Object.fromEntries(new FormData(f));
  try {
    if (f.id==="authForm") {
      const up = !!d.name;
      const r = up ? await sb.auth.signUp({ email:d.email, password:d.password, options:{ data:{ display_name:d.name, role:d.role } } })
                   : await sb.auth.signInWithPassword({ email:d.email, password:d.password });
      if (r.error) throw r.error;
      if (up && !r.data.session) return toast("تحقق من بريدك لتأكيد الحساب ثم سجّل الدخول");
      return go("home");
    }
    if (f.id==="jobForm") {
      const { error } = await sb.from("jobs").insert({ client_id:me.id, service:d.service, title:d.title, description:d.description, pages:d.pages?+d.pages:null, budget_egp:d.budget?+d.budget:null });
      if (error) throw error; toast("تم نشر الطلب"); return go("home");
    }
    if (f.id==="msgForm") {
      const { error } = await sb.from("messages").insert({ order_id:current.arg, sender_id:me.id, body:d.body }); if (error) throw error;
      return openOrder(current.arg);
    }
  } catch(err){ fail(err); }
});
go("home");
})();
