import{ApiError as ie,createGitHub as _e,fetchVault as $t,isValidRepoPart as Se,looksLikeToken as Ve,parseJsonLoose as kt}from"./api.js";import{cryptoAvailable as _t,estimateCrackSeconds as xe,isVault as St,openVault as Ge,passwordScore as Je,sealVault as xt}from"./crypto.js";import{CATEGORY_ICONS as zt,CONDITION_OPTIONS as Ke,CREDENTIAL_RESET_PHRASE as ce,FIELD_PRESETS as Et,RESET_PHRASE as de,clearInventory as qt,computeDiff as ze,defaultCategory as It,defaultField as We,deviceExtraSpecs as Ye,diffHeadline as Qe,getCategory as Xe,makeDefaultData as Ze,normalizeStore as et,parseStoreJson as tt,presetFields as Lt,serializeStore as ue,stampMeta as at}from"./model.js";import{clearDraft as st,currentNumerals as N,discardDraftAndReset as Dt,endAdminSession as nt,flushDraftNow as ot,isAdmin as D,isDemo as V,markPublished as Ft,mutate as P,persistDraft as Rt,readDraft as Ct,refreshDirty as lt,replaceData as rt,startAdminSession as it,state as s}from"./state.js";import{alertDialog as Ee,confirmDialog as G,fieldError as E,openMenu as qe,openSheet as I,setButtonBusy as S,toast as h}from"./ui.js";import{deepClone as Ie,download as pe,escapeHtml as f,formatCrackTime as Le,formatJalaliDateTime as ct,formatJalaliStamp as X,formatNum as O,parseNumber as De,slugify as dt,storageGet as Tt,storageSet as ut,toCsv as At,toFaDigits as Mt,uid as Z}from"./util.js";import{icon as i}from"./icons.js";import{hydrateIcons as Nt}from"./render.js";import{recoverVault as Ot}from"./vault-recovery.js";const Pt=new Set(["login","logout","admin-menu","add-menu","manage","publish","discard","settings","security","add-device","edit-device","device-menu","add-category","edit-category","export-backup","import-backup","lock","demo-exit"]),Fe="ol.loginGate.v1",Re=7*86400,jt=365*86400;function k({label:e,name:t,value:a="",type:o="text",placeholder:n="",hint:l="",required:c=!1,ltr:p=!1,inputmode:r="",autocomplete:d="off",maxlength:u=0,rows:m=0,min:x=null,max:L=null,step:b=null}={}){const v=m?`<textarea class="textarea" name="${f(t)}" rows="${m}" placeholder="${f(n)}" ${c?"required":""}>${f(a)}</textarea>`:`<input class="input" name="${f(t)}" type="${f(o)}" value="${f(a)}"
        placeholder="${f(n)}" ${c?"required":""} ${p?'dir="ltr"':""}
        ${r?`inputmode="${f(r)}"`:""} autocomplete="${f(d)}"
        ${u?`maxlength="${u}"`:""} ${x!=null?`min="${x}"`:""}
        ${L!=null?`max="${L}"`:""} ${b!=null?`step="${b}"`:""}>`;return`
    <label class="field">
      <span class="field__label">${f(e)}${c?'<span class="req" aria-hidden="true">*</span>':""}</span>
      ${v}
      ${l?`<span class="field__hint">${f(l)}</span>`:""}
      <span class="field__error"></span>
    </label>`}function me({label:e,name:t,value:a="",options:o=[],hint:n="",required:l=!1}){return`
    <label class="field">
      <span class="field__label">${f(e)}${l?'<span class="req" aria-hidden="true">*</span>':""}</span>
      <select class="select" name="${f(t)}" ${l?"required":""}>
        ${o.map(c=>`<option value="${f(c.value)}" ${String(c.value)===String(a)?"selected":""}>${f(c.label)}</option>`).join("")}
      </select>
      ${n?`<span class="field__hint">${f(n)}</span>`:""}
      <span class="field__error"></span>
    </label>`}function be({label:e,name:t,checked:a=!1,hint:o=""}){return`
    <div class="field" style="gap:5px">
      <label class="switch">
        <input type="checkbox" name="${f(t)}" ${a?"checked":""}>
        <span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span>
        <span>${f(e)}</span>
      </label>
      ${o?`<span class="field__hint">${f(o)}</span>`:""}
    </div>`}function j(e){return`<div class="form-note form-note--danger" data-form-error hidden>${i("error",{size:18})}<span>${f(e)}</span></div>`}function z(e,t){const a=e.el.querySelector("[data-form-error]");if(!a){h(t,{type:"err"});return}a.hidden=!1,a.querySelector("span")?.replaceChildren(document.createTextNode(t)),a.scrollIntoView({block:"nearest",behavior:"smooth"})}function H(e){const t=e.el.querySelector("[data-form-error]");t&&(t.hidden=!0)}const ha=e=>e.el.querySelector("form"),y=(e,t)=>String(e.elements.namedItem(t)?.value??"").trim(),ee=(e,t)=>!!e.elements.namedItem(t)?.checked,te=e=>e?`${e.owner}/${e.repo} · ${e.branch}`:"—";function ae(e){const t=String(e?.branch||"main").trim()||"main",a=String(e?.owner||"").trim(),o=String(e?.repo||"").trim();return!Se(a)||!Se(o)||!Se(t)?null:{owner:a,repo:o,branch:t}}function Ce(){const e=Tt(Fe,null);return e&&typeof e=="object"?{fails:Number(e.fails)||0,until:Number(e.until)||0}:{fails:0,until:0}}function Ht(){const e=Ce();return e.fails+=1,e.fails>=5&&(e.until=Date.now()+Math.min(5*6e4,3e4*2**(e.fails-5))),ut(Fe,e),e}function fe(){ut(Fe,{fails:0,until:0})}let ve=null;async function Bt(){if(s.vault)return{vault:s.vault,url:s.vaultUrl};ve||(ve=$t(s.site||{}));const e=await ve;return ve=null,e?.vault&&St(e.vault)?(s.vault=e.vault,s.vaultUrl=e.url,e):{vault:null,url:e?.url||null}}async function A(){if(D())return;const e=document.getElementById("loginBtn");S(e,!0,"بررسی…");try{const{vault:t}=await Bt();t?pt(t):Ut()}catch(t){h(t.message||"بررسی تنظیمات ناموفق بود",{type:"err"})}finally{S(e,!1)}}function Ut(){const e=ae(s.site);return I({title:"ساخت رمز مدیریت",subtitle:"توکن جدید را به یک رمز تازه وصل کنید",size:"narrow",body:`
      <div class="stack" style="gap:16px">
        <div class="login-hero">
          <span class="login-hero__icon">${i("key",{size:24})}</span>
          <div>
            <div class="login-hero__title">فایل امنیتی پیدا نشد</div>
            <div class="login-hero__sub">با یک توکن جدید دارای دسترسی Contents: Read and write، رمز تازه بسازید. فقط توکن رمزگذاری‌شده در مخزن ${f(te(e))} ذخیره می‌شود.</div>
          </div>
        </div>
        <div class="form-note">${i("info",{size:18})}
          <span>صفحهٔ <span dir="ltr">/setup/</span> عمداً روی سایت عمومی وجود ندارد؛ این فرمِ بازیابی در همین صفحه کار می‌کند.</span>
        </div>
      </div>
    `,footer:`
      <button class="btn btn--text btn--sm" type="button" data-token-login>${i("key",{size:17})} ورود موقت با توکن</button>
      <span class="spacer"></span>
      <button class="btn btn--outlined btn--sm" type="button" data-demo>${i("visibility",{size:17})} پیش‌نمایش</button>
      <button class="btn btn--filled btn--sm" type="button" data-recover>${i("shield",{size:17})} تنظیم رمز با توکن جدید</button>
    `,onMount:a=>{a.el.querySelector("[data-token-login]")?.addEventListener("click",()=>{a.close(),Te()}),a.el.querySelector("[data-demo]")?.addEventListener("click",()=>{a.close(),Gt()}),a.el.querySelector("[data-recover]")?.addEventListener("click",()=>{a.close(),se()})}})}function se(){const e=ae(s.repo||s.site);return I({title:"تنظیم رمز و توکن جدید",subtitle:`مخزن هدف: ${te(e)}`,size:"narrow",body:`
      <form id="recoveryForm" class="stack" style="gap:14px" novalidate>
        ${j("")}
        <div class="form-note">${i("security",{size:18})}
          <span>توکن جدید فقط برای نوشتن فایل رمزگذاری‌شده به GitHub فرستاده می‌شود. رمز شما از مرورگر خارج نمی‌شود؛ کالاها و تنظیمات فروشگاه تغییر نمی‌کنند.</span>
        </div>
        ${k({label:"توکن جدید گیت‌هاب",name:"token",type:"password",ltr:!0,required:!0,autocomplete:"off",placeholder:"github_pat_… یا ghp_…"})}
        ${k({label:"رمز مدیریت جدید",name:"password",type:"password",required:!0,autocomplete:"new-password",placeholder:"یک عبارت طولانی و یکتا"})}
        ${k({label:"تکرار رمز جدید",name:"confirmation",type:"password",required:!0,autocomplete:"new-password"})}
        ${k({label:"یادآور رمز (اختیاری؛ عمومی)",name:"hint",maxlength:80,hint:"خود رمز یا توکن را اینجا ننویسید."})}
      </form>
    `,footer:`<span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="recoveryForm" data-save>${i("shield",{size:17})} ذخیره امن و ساخت رمز</button>`,onMount:a=>{const o=a.el.querySelector("#recoveryForm"),n=a.el.querySelector("[data-save]");o.elements.namedItem("token")?.focus(),o.addEventListener("submit",async l=>{if(l.preventDefault(),H(a),!e){z(a,"مخزن تنظیم نشده است؛ data/site.json را بررسی کنید.");return}S(n,!0,"در حال بررسی و رمزگذاری…");try{const{vault:c,api:p}=await Ot({repo:e,token:y(o,"token"),password:o.elements.namedItem("password").value,confirmation:o.elements.namedItem("confirmation").value,hint:y(o,"hint")});s.vault=c,s.vaultUrl=null,D()&&(s.api=p),fe(),o.reset(),a.close(),h("رمز و توکن جدید ذخیره شد. برای ورود، رمز تازه را وارد کنید.",{type:"ok",duration:7e3}),D()||pt(c)}catch(c){z(a,c?.message||"ساخت فایل امنیتی ناموفق بود.")}finally{S(n,!1)}})}})}function pt(e){const t=Ce(),a=Math.max(0,Math.ceil((t.until-Date.now())/1e3)),o=ae(e.repo);return I({title:"ورود مدیر",subtitle:o?te(o):"مخزن تنظیم نشده",size:"narrow",body:`
      <form id="loginForm" class="stack" style="gap:16px" novalidate>
        <div class="login-hero">
          <span class="login-hero__icon">${i("lock",{size:24})}</span>
          <div>
            <div class="login-hero__title">رمز مدیریت را وارد کنید</div>
            <div class="login-hero__sub">رمز در همین مرورگر، توکن ذخیره‌شده در فایل امنیتی را باز می‌کند. رمز هیچ‌جا ارسال نمی‌شود.</div>
          </div>
        </div>
        ${j("رمز یا اتصال ناموفق بود.")}
        ${e.hint?`<div class="form-note">${i("info",{size:18})}<span>یادآور شما: ${f(e.hint)}</span></div>`:""}
        <div class="field">
          <span class="field__label">رمز عبور</span>
          <div class="password-wrap">
            <input class="input" type="password" name="password" id="loginPassword" autocomplete="current-password"
                   placeholder="••••••••" required autofocus>
            <button class="icon-btn" type="button" data-toggle-password aria-label="نمایش رمز">
              ${i("visibility",{size:19})}
            </button>
          </div>
          <span class="field__error"></span>
        </div>
        ${a?`<div class="form-note form-note--danger">${i("warning",{size:18})}<span data-lock-msg>تلاش‌های ناموفق زیاد بوده؛ ${O(a,N())} ثانیه صبر کنید.</span></div>`:""}
        <div class="form-note">
          ${i("security",{size:18})}
          <span>رمز را فراموش کرده‌اید؟ رمز هیچ‌جا ذخیره نمی‌شود، اما با
            <button class="linklike" type="button" data-forgot>راهنمای بازیابی</button>
            می‌توانید از نو رمز بسازید.</span>
        </div>
        <div class="form-note">
          ${i("help",{size:18})}
          <span>اولین بار است؟ <a href="help/" target="_blank" rel="noopener" style="text-decoration:underline">راهنمای تصویری مدیر</a> قدم‌به‌قدم توضیح داده است.</span>
        </div>
      </form>
    `,footer:`
      <button class="btn btn--text btn--sm" type="button" data-recover>توکن منقضی شده؟ ساخت رمز تازه</button>
      <button class="btn btn--text btn--sm" type="button" data-token-login>ورود موقت با توکن</button>
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="loginForm" data-submit>${i("lock_open",{size:17})} ورود</button>
    `,onMount:l=>{const c=l.el.querySelector("#loginForm"),p=l.el.querySelector("[data-submit]");l.el.querySelector("[data-toggle-password]")?.addEventListener("click",r=>{const d=l.el.querySelector("#loginPassword"),u=d.type==="password";d.type=u?"text":"password",r.currentTarget.innerHTML=i(u?"visibility_off":"visibility",{size:19}),r.currentTarget.setAttribute("aria-label",u?"پنهان کردن رمز":"نمایش رمز"),d.focus()}),l.el.querySelector("[data-recover]")?.addEventListener("click",()=>{l.close(),se()}),l.el.querySelector("[data-token-login]")?.addEventListener("click",()=>{l.close(),Te()}),l.el.querySelector("[data-forgot]")?.addEventListener("click",()=>{l.close(),Vt()}),c.addEventListener("submit",async r=>{r.preventDefault(),H(l);const d=c.elements.namedItem("password").value,u=c.elements.namedItem("password");if(E(u,""),!d){E(u,"رمز عبور را وارد کنید."),u.focus();return}if(!_t()){z(l,"رمزنگاری مرورگر در دسترس نیست. سایت را روی HTTPS باز کنید.");return}const m=Ce();if(m.until>Date.now()){z(l,`تلاش‌های ناموفق زیاد بوده؛ ${O(Math.ceil((m.until-Date.now())/1e3),N())} ثانیه دیگر تلاش کنید.`);return}if(!o){z(l,"اطلاعات مخزن در فایل امنیتی کامل نیست. با توکن جدید رمز را دوباره تنظیم کنید.");return}S(p,!0,"در حال باز کردن…");try{await mt({vault:e,password:d,repo:o}),fe(),l.close()}catch(x){if(S(p,!1),x?.code==="bad-password"){const L=Ht(),b=Math.ceil((L.until-Date.now())/1e3);E(u,"رمز عبور نادرست است."),z(l,b>0?`رمز نادرست است. برای جلوگیری از حدس زدن، ${O(b,N())} ثانیه صبر کنید.`:"رمز عبور نادرست است. دوباره تلاش کنید."),u.select()}else z(l,x?.message||"ورود ناموفق بود.")}})}})}async function mt({vault:e,password:t,repo:a,token:o=null,adminName:n=""}){let l=o;if(!l){const g=await Ge(e,t);l=g.token,!n&&g.login&&(n="")}const c=_e({token:l,...a});if(!(await c.getBranch(a.branch)).exists)throw new ie(`شاخه «${a.branch}» در مخزن پیدا نشد.`,{code:"branch"});if((await c.getRepo()).canPush===!1)throw new ie("توکن فقط دسترسی خواندن دارد. در تنظیمات توکن، Contents را روی Read and write بگذارید.",{code:"forbidden"});const[d,u]=await Promise.all([c.getFile("data/store.json"),c.getUser()]);let m=Ze(),x=null,L=!1;if(d){try{const{value:g,repaired:w}=kt(d.text);m=tt(w?JSON.stringify(g):d.text),w&&(L=!0)}catch{throw new ie("فایل data/store.json در مخزن معتبر نیست. لطفاً نسخه پشتیبان را بررسی کنید.",{code:"bad-data"})}x=d.sha}const b=Ct(a);let v=m,$=!1;if(b&&b.data)try{const g=et(b.data);ue(g)!==ue(m)&&(await G({title:"تغییرات منتشرنشده پیدا شد",message:"از نشست قبلی تغییراتی مانده که روی سایت نرفته است. بازیابی شود؟",confirmText:"بازیابی کن",cancelText:"دور بریز",details:`${i("info",{size:18})}<span>تا وقتی «اعمال تغییرات» را نزنید، این تغییرات روی سایت دیده نمی‌شوند.</span>`})?(v=g,$=!0):st(a))}catch{}const _=n.trim()||s.data?.settings?.adminName||u.name||u.login||"مدیر فروشگاه";return it({data:v,baseline:m,sha:x,site:s.site,repo:a,api:c,user:{name:_,login:u.login||"",avatarUrl:u.avatarUrl||""},vault:e||null,vaultUrl:s.vaultUrl||null,mode:"admin"}),lt(),$?(Rt(),h("تغییرات ذخیره‌نشده‌ی قبلی بازیابی شد. برای انتشار، دکمه «انتشار» را بزنید.",{type:"warn",duration:6e3})):h(`خوش آمدید${_?`، ${_}`:""}`,{type:"ok"}),L&&h("فایل لیست روی مخزن قالب قدیمی دارد؛ با اولین «انتشار» به‌صورت خودکار اصلاح می‌شود.",{type:"info",duration:9e3}),s.sha||(s.sha=null),J().catch(g=>console.error("[manage]",g)),!0}function Te(){if(D())return;const e=s.repo||ae(s.vault?.repo)||{};I({title:"ورود موقت با توکن",subtitle:"برای عیب‌یابی یا وقتی رمز را فراموش کرده‌اید",size:"narrow",body:`
      <form id="tokenForm" class="stack" style="gap:14px" novalidate>
        <div class="form-note">
          ${i("warning",{size:18})}
          <span>توکن فقط در حافظه همین تب نگه داشته می‌شود و با بستن صفحه پاک می‌شود. برای استفاده روزمره، از «رمز و توکن» رمز تازه بسازید.</span>
        </div>
        ${k({label:"توکن گیت‌هاب",name:"token",placeholder:"github_pat_… یا ghp_…",required:!0,ltr:!0,autocomplete:"off"})}
        <div class="grid-2">
          ${k({label:"مالک مخزن",name:"owner",value:e.owner||"",ltr:!0,required:!0,placeholder:"username"})}
          ${k({label:"نام مخزن",name:"repo",value:e.repo||"",ltr:!0,required:!0,placeholder:"Online_list"})}
        </div>
        <div class="grid-2">
          ${k({label:"شاخه",name:"branch",value:e.branch||"main",ltr:!0,required:!0})}
          ${k({label:"نام نمایشی مدیر",name:"adminName",value:s.data?.settings?.adminName||"",placeholder:"مدیر فروشگاه"})}
        </div>
        ${j("")}
      </form>
    `,footer:`
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="tokenForm" data-submit>${i("login",{size:17})} اتصال</button>
    `,onMount:t=>{const a=t.el.querySelector("#tokenForm"),o=t.el.querySelector("[data-submit]");a.addEventListener("submit",async n=>{n.preventDefault(),H(t);const l={token:y(a,"token"),owner:y(a,"owner"),repo:y(a,"repo"),branch:y(a,"branch")||"main",adminName:y(a,"adminName")},c=a.elements.namedItem("token");if(!Ve(l.token)){E(c,"این مقدار شبیه توکن گیت‌هاب نیست."),c.focus();return}const p=ae(l);if(!p){z(t,"نام مالک، مخزن یا شاخه معتبر نیست.");return}S(o,!0,"در حال اتصال…");try{await mt({vault:null,repo:p,token:l.token,adminName:l.adminName}),t.close(),h("با توکن وارد شدید. برای ساخت رمز تازه: تنظیمات ← رمز و توکن ← ساخت رمز جدید",{type:"info",duration:7e3})}catch(r){S(o,!1),z(t,r?.message||"اتصال ناموفق بود.")}})}})}function Vt(){I({title:"رمز را فراموش کرده‌اید؟",subtitle:"رمز ذخیره نمی‌شود؛ پس بازیابی یعنی ساختن رمز تازه",size:"narrow",body:`
      <div class="stack" style="gap:16px">
        <div class="form-note">
          ${i("info",{size:18})}
          <span>مرورگر با PBKDF2 از رمز شما کلید می‌سازد و فقط نسخهٔ رمزگذاری‌شدهٔ توکن در مخزن می‌ماند.
          بدون رمز آن فایل باز نمی‌شود؛ پس «بازیابی رمز» وجود ندارد و باید رمز تازه بسازید.</span>
        </div>
        <div class="sheet__section">
          <div class="sheet__legend">${i("key",{size:18})} راه اول — توکن گیت‌هاب را دارید</div>
          <ol class="cred-steps">
            <li><span class="cred-steps__num">۱</span><b>تنظیم رمز با توکن جدید</b> را در پایین همین پنجره بزنید.</li>
            <li><span class="cred-steps__num">۲</span>توکن دارای دسترسی نوشتن و رمز تازه را وارد کنید؛ فایل امنیتی قبلی مستقیم جایگزین می‌شود.</li>
          </ol>
        </div>
        <div class="sheet__section">
          <div class="sheet__legend">${i("warning",{size:18})} راه دوم — توکن را هم ندارید</div>
          <p class="danger-zone__desc">
            یک توکن تازه در
            <a href="https://github.com/settings/tokens" target="_blank" rel="noopener" dir="ltr">github.com/settings/tokens</a>
            بسازید، بعد دکمهٔ «تنظیم رمز با توکن جدید» را در همین پنجره بزنید؛ فایل امنیتی با رمز تازه
            بازنویسی می‌شود. لیست کالاها، دسته‌ها و تنظیمات فروشگاه دست نمی‌خورد.
          </p>
        </div>
      </div>
    `,footer:`
      <button class="btn btn--text btn--sm" type="button" data-token>ورود موقت با توکن</button>
      <button class="btn btn--filled btn--sm" type="button" data-recover>تنظیم رمز با توکن جدید</button>
      <span class="spacer"></span>
      <button class="btn btn--filled btn--sm" type="button" data-close>فهمیدم</button>
    `,onMount:e=>{e.el.querySelector("[data-token]")?.addEventListener("click",()=>{e.close(),Te()}),e.el.querySelector("[data-recover]")?.addEventListener("click",()=>{e.close(),se()})}})}function Gt(){const e=et(s.data||Ze());it({data:e,baseline:e,sha:null,site:s.site,repo:s.repo,api:null,user:{name:"پیش‌نمایش"},vault:null,vaultUrl:null,mode:"demo"}),h("حالت پیش‌نمایش فعال شد؛ تغییرات ذخیره یا منتشر نمی‌شوند.",{type:"info",duration:6e3}),J().catch(t=>console.error("[manage]",t))}async function he(){s.dirty&&!await G({title:"خروج از حالت مدیریت",message:"تغییرات منتشرنشده دارید. با خروج، این تغییرات از بین می‌رود.",confirmText:"خروج بدون انتشار",danger:!0})||(nt(),document.querySelectorAll("dialog.sheet[open]").forEach(e=>{try{e.close()}catch{}}),h("از حالت مدیریت خارج شدید",{type:"ok"}))}function Jt(e){const t=[{label:"پنل مدیریت",icon:"inventory_2",onSelect:J},{separator:!0},{label:"تنظیمات فروشگاه",icon:"settings",onSelect:ne},{label:"رمز و توکن",icon:"key",onSelect:Y},{label:"نسخه پشتیبان",icon:"download",onSelect:oe},{label:"راهنمای مدیر",icon:"help",onSelect:Ne},{label:"تاریخچه",icon:"history",onSelect:()=>document.dispatchEvent(new CustomEvent("ol:history"))}];s.dirty&&(t.push({separator:!0}),t.push({label:"بازگردانی تغییرات",icon:"replay",onSelect:$e})),t.push({separator:!0}),t.push({label:"بازنشانی لیست",icon:"delete",danger:!0,onSelect:we}),t.push({label:V()?"خروج از پیش‌نمایش":"قفل کردن",icon:V()?"logout":"lock",danger:!0,onSelect:he}),qe(e,t)}function Kt(e){qe(e,[{heading:"افزودن"},{label:"دستگاه جدید",icon:"add",onSelect:()=>B({})},{label:"دسته‌بندی جدید",icon:"category",onSelect:()=>W({})},{separator:!0},{label:"تنظیمات فروشگاه",icon:"settings",onSelect:ne},{label:"رمز و توکن",icon:"key",onSelect:Y}],{align:"start"})}function Wt(e,t){const a=s.data?.devices.find(l=>l.id===t);if(!a)return;const o=s.data.devices.filter(l=>l.categoryId===a.categoryId).sort((l,c)=>l.order-c.order),n=o.findIndex(l=>l.id===t);qe(e,[{label:"ویرایش دستگاه",icon:"edit",onSelect:()=>B({id:t})},{label:"تکثیر",icon:"content_copy",onSelect:()=>Yt(t)},{label:"انتقال به بالای دسته",icon:"arrow_upward",disabled:n<=0,onSelect:()=>ft(t,-1)},{label:"انتقال به پایین دسته",icon:"arrow_downward",disabled:n<0||n>=o.length-1,onSelect:()=>ft(t,1)},{separator:!0},{label:a.hidden?"نمایش در سایت":"پنهان کردن از سایت",icon:a.hidden?"visibility":"visibility_off",onSelect:()=>bt(t,"hidden")},{label:a.featured?"حذف از پیشنهادها":"افزودن به پیشنهادها",icon:"star",onSelect:()=>bt(t,"featured")},{separator:!0},{label:"حذف دستگاه",icon:"delete",danger:!0,onSelect:()=>Qt(t)}],{align:"end"})}function bt(e,t){P(a=>{const o=a.devices.find(n=>n.id===e);o&&(o[t]=!o[t],o.updatedAt=new Date().toISOString())},"data"),h("ذخیره شد؛ برای اعمال روی سایت منتشر کنید.",{type:"ok"})}function ft(e,t){P(a=>{const o=a.devices.find(u=>u.id===e);if(!o)return;const n=a.devices.filter(u=>u.categoryId===o.categoryId).sort((u,m)=>u.order-m.order),l=n.findIndex(u=>u.id===e),c=n[l+t];if(!c)return;const p=n[l],r=c,d=p.order;p.order=r.order,r.order=d,p.order===r.order&&n.forEach((u,m)=>{u.order=m}),p.updatedAt=new Date().toISOString()},"data")}function Yt(e){const t=s.data?.devices.find(a=>a.id===e);t&&(P(a=>{const o=new Date().toISOString(),n=a.devices.reduce((l,c)=>Math.max(l,c.order),0);a.devices.push({...Ie(t),id:Z("dev"),name:`${t.name} (کپی)`,featured:!1,hidden:!0,order:n+1,createdAt:o,updatedAt:o})},"data"),h("یک نسخه کپی ساخته شد (پنهان). برای ویرایش، آن را باز کنید.",{type:"ok",duration:4200}))}async function Qt(e){const t=s.data?.devices.find(o=>o.id===e);!t||!await G({title:"حذف دستگاه",message:`«${t.name}» از لیست حذف می‌شود. این تغییر بعد از انتشار روی سایت اعمال می‌شود.`,confirmText:"حذف کن",danger:!0})||(P(o=>{o.devices=o.devices.filter(n=>n.id!==e)},"data"),h("دستگاه حذف شد. برای اعمال، منتشر کنید.",{type:"ok"}))}function B({id:e=null,categoryId:t=""}={}){if(!D()){A();return}if(!s.data.categories.length){I({title:"اول یک دسته بسازید",size:"narrow",body:'<p class="t-sm" style="color:var(--text-2);line-height:1.9">دستگاه‌ها داخل دسته‌بندی‌ها قرار می‌گیرند. قبل از افزودن دستگاه، حداقل یک دسته بسازید.</p>',footer:`<span class="spacer"></span><button class="btn btn--filled btn--sm" type="button" data-new-cat>${i("category",{size:17})} ساخت دسته</button>`,onMount:r=>r.el.querySelector("[data-new-cat]")?.addEventListener("click",()=>{r.close(),W({})})});return}const a=e?s.data.devices.find(r=>r.id===e):null;if(e&&!a){h("دستگاه پیدا نشد",{type:"err"});return}const o=!a,n=a||{name:"",brand:"",categoryId:t||s.data.categories[0]?.id||"",price:0,priceOnRequest:!1,stock:1,condition:"نو",warranty:"",specs:{},note:"",image:"",featured:!1,hidden:!1},l=[...s.data.categories.map(r=>({value:r.id,label:r.title})),{value:"",label:"بدون دسته"}],c=Ke.map(r=>({value:r,label:r}));return I({title:o?"افزودن دستگاه":"ویرایش دستگاه",subtitle:o?"اطلاعات دستگاه را کامل کنید":n.name,size:"wide",body:`
      <form id="deviceForm" class="sheet__section" novalidate>
        ${j("")}
        <div class="grid-2">
          ${k({label:"نام دستگاه",name:"name",value:n.name,required:!0,maxlength:120,placeholder:"مثلاً آیفون ۱۶ پرو مکس ۲۵۶ گیگ"})}
          ${k({label:"برند",name:"brand",value:n.brand,maxlength:60,placeholder:"Apple"})}
        </div>
        <div class="grid-2">
          ${me({label:"دسته‌بندی",name:"categoryId",value:n.categoryId,options:l,required:!1})}
          ${me({label:"وضعیت کالا",name:"condition",value:n.condition,options:c})}
        </div>
        <div class="grid-2">
          ${k({label:"قیمت",name:"price",value:n.price?String(n.price):"",type:"text",inputmode:"numeric",ltr:!0,hint:`به ${s.data.settings.currency||"تومان"} — خالی یا صفر یعنی «استعلام قیمت»`})}
          ${k({label:"موجودی",name:"stock",value:String(n.stock),type:"number",min:0,max:9999,step:1,ltr:!0,hint:"تعداد دستگاه موجود در انبار"})}
        </div>
        <label class="check check--card">
          <input type="checkbox" name="priceOnRequest" ${n.priceOnRequest?"checked":""}>
          <span>قیمت را اعلام نکنید و به‌جای آن «استعلام قیمت» نمایش داده شود.</span>
        </label>
        <div class="grid-2">
          ${k({label:"گارانتی",name:"warranty",value:n.warranty,maxlength:80,placeholder:"۱۸ ماه گارانتی شرکتی"})}
          ${k({label:"آدرس تصویر (اختیاری)",name:"image",value:n.image,ltr:!0,autocomplete:"off",placeholder:"https://…",hint:"اگر خالی باشد، آیکون دسته نمایش داده می‌شود."})}
        </div>

        <fieldset class="sheet__section spec-section">
          <legend class="sheet__legend">${i("tune",{size:18})} مشخصات کالا</legend>
          <p class="spec-section__hint">فقط همین چند فیلد را پر کنید؛ عنوان‌ها از دستهٔ انتخاب‌شده می‌آیند.</p>
          <div id="specsHost" class="grid-2"></div>
        </fieldset>

        <fieldset class="sheet__section spec-section">
          <legend class="sheet__legend">${i("edit_note",{size:18})} مشخصات اضافه (اختیاری)</legend>
          <p class="spec-section__hint">اگر این کالا چیز خاصی دارد که در فیلدهای دسته نیست، همین‌جا برای همین آگهی اضافه کنید.</p>
          <div id="extraSpecsHost" class="extra-specs"></div>
          <div>
            <button class="btn btn--text btn--sm" type="button" data-add-extra>${i("add",{size:17})} افزودن مشخصهٔ دلخواه</button>
          </div>
        </fieldset>

        <div class="sheet__section">
          <div class="sheet__legend">${i("edit_note",{size:18})} توضیح و نمایش</div>
          ${k({label:"توضیح کوتاه",name:"note",value:n.note,rows:2,maxlength:400,placeholder:"مثلاً: تک‌سیم، باتری ۱۰۰٪، همراه با جعبه"})}
          <div class="grid-2">
            ${be({label:"نمایش در پیشنهادهای ویژه",name:"featured",checked:n.featured})}
            ${be({label:"پنهان کردن از سایت",name:"hidden",checked:n.hidden,hint:"برای آماده‌سازی قبل از انتشار"})}
          </div>
        </div>
      </form>
    `,footer:`
      ${o?"":`<button class="btn btn--text btn--sm" type="button" data-delete style="color:var(--danger)">${i("delete",{size:17})} حذف</button>`}
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="deviceForm" data-save>${i("check",{size:17})} ${o?"افزودن":"ذخیره"}</button>
    `,onMount:r=>{const d=r.el.querySelector("#deviceForm"),u=r.el.querySelector("#specsHost"),m=r.el.querySelector("#extraSpecsHost"),x=d.elements.namedItem("categoryId"),L=r.el.querySelector("[data-save]"),b=($={})=>{if(m.querySelectorAll("[data-extra-row]").length>=8){h("حداکثر ۸ مشخصهٔ اضافه برای هر کالا.",{type:"warn"});return}const _=Xt($);return m.append(_),Nt(_),_};Ye(n).forEach($=>b($)),r.el.querySelector("[data-add-extra]")?.addEventListener("click",()=>{b()?.querySelector("[data-extra-label]")?.focus()}),m.addEventListener("click",$=>{$.target.closest("[data-remove-extra]")&&$.target.closest("[data-extra-row]")?.remove()});const v=()=>{const $={};u.querySelectorAll("[data-spec-key]").forEach(w=>{$[w.dataset.specKey]=w.value});const _={...n.specs||{},...$},g=Xe(s.data,x.value);if(!g){u.innerHTML=`<div class="form-note" style="grid-column:1/-1">${i("info",{size:18})}<span>این دستگاه بدون دسته است؛ مشخصات اختصاصی ندارد.</span></div>`;return}if(!g.fields.length){u.innerHTML=`<div class="form-note" style="grid-column:1/-1">${i("info",{size:18})}<span>برای دسته «${f(g.title)}» هنوز مشخصه‌ای تعریف نشده است. از ویرایش دسته می‌توانید اضافه کنید.</span></div>`;return}u.innerHTML=g.fields.map(w=>k({label:w.unit?`${w.label} (${w.unit})`:w.label,name:`spec_${w.key}`,value:_[w.key]||"",maxlength:300,placeholder:"—"}).replace('<input class="input"',`<input data-spec-key="${f(w.key)}" class="input"`)).join("")};x.addEventListener("change",v),v(),d.addEventListener("submit",$=>{$.preventDefault(),H(r);const _=d.elements.namedItem("name"),g=y(d,"name");let w=!0;g||(E(_,"نام دستگاه را وارد کنید."),w=!1);const T=d.elements.namedItem("price"),F=ee(d,"priceOnRequest"),R=De(y(d,"price")),U=Number.isFinite(R)?Math.max(0,Math.round(R)):0;!F&&y(d,"price")&&!Number.isFinite(R)&&(E(T,"قیمت باید عدد باشد."),w=!1);const le=d.elements.namedItem("stock"),Q=De(y(d,"stock"));(!Number.isFinite(Q)||Q<0)&&(E(le,"موجودی باید عددی صفر یا بیشتر باشد."),w=!1);const ke=y(d,"image");if(ke&&!/^(https?:\/\/|data:image\/)/i.test(ke)&&(E(d.elements.namedItem("image"),"آدرس تصویر باید با https:// شروع شود."),w=!1),!w){d.querySelector(".field.is-invalid .input, .field.is-invalid .select")?.focus(),z(r,"چند مورد نیاز به اصلاح دارد؛ فیلدهای مشخص‌شده را بررسی کنید.");return}const Oe=y(d,"categoryId"),re={},Pe=Xe(s.data,Oe);for(const q of Pe?.fields||[]){const C=u.querySelector(`[data-spec-key="${CSS.escape(q.key)}"]`),M=C?C.value.trim():"";M&&(re[q.key]=M)}const je={...n.specs||{}};for(const q of Object.keys(je))!(q in re)&&!(Pe?.fields||[]).some(C=>C.key===q)&&(re[q]=je[q]);const He=[],Be=new Set;for(const q of m.querySelectorAll("[data-extra-row]")){const C=q.querySelector("[data-extra-label]").value.trim(),M=q.querySelector("[data-extra-value]").value.trim();if(!C&&!M)continue;if(!C||!M){q.classList.add("is-invalid"),q.querySelector(C?"[data-extra-value]":"[data-extra-label]")?.focus(),z(r,"برای هر مشخصهٔ اضافه، هم عنوان و هم مقدار را بنویسید.");return}const K=C.toLowerCase();Be.has(K)||(Be.add(K),He.push({label:C,value:M}))}const Ue={name:g,brand:y(d,"brand"),categoryId:Oe,condition:y(d,"condition")||Ke[0],price:U,priceOnRequest:F,stock:Math.round(Q),warranty:y(d,"warranty"),image:ke,note:y(d,"note"),featured:ee(d,"featured"),hidden:ee(d,"hidden"),specs:re,extraSpecs:He};S(L,!0,"ذخیره…");try{P(q=>{const C=new Date().toISOString();if(o){const M=q.devices.reduce((K,wt)=>Math.max(K,wt.order),0);q.devices.push({...Ue,id:Z("dev"),order:M+1,createdAt:C,updatedAt:C})}else{const M=q.devices.find(K=>K.id===a.id);if(!M)return;Object.assign(M,Ue,{updatedAt:C})}},"data"),r.close(),h(o?"دستگاه اضافه شد؛ برای دیدن روی سایت منتشر کنید.":"تغییرات دستگاه ذخیره شد.",{type:"ok"})}catch(q){S(L,!1),z(r,q.message||"ذخیره ناموفق بود.")}}),r.el.querySelector("[data-delete]")?.addEventListener("click",async()=>{await G({title:"حذف دستگاه",message:`«${a.name}» حذف شود؟`,confirmText:"حذف",danger:!0})&&(P(_=>{_.devices=_.devices.filter(g=>g.id!==a.id)},"data"),r.close(),h("دستگاه حذف شد.",{type:"ok"}))})}})}function ye(e){const t=document.createElement("div");return t.className="cat-field",t.dataset.fieldRow="1",t.dataset.key=e.key,t.innerHTML=`
    <input class="input" data-field-label value="${f(e.label)}" placeholder="عنوان مشخصه" maxlength="40" aria-label="عنوان مشخصه">
    <input class="input" data-field-unit value="${f(e.unit||"")}" placeholder="واحد" maxlength="18" aria-label="واحد">
    <label class="cat-field__show" title="نمایش در ردیف">
      <input type="checkbox" data-field-show ${e.showInRow?"checked":""} aria-label="نمایش در ردیف دستگاه">
    </label>
    <button class="icon-btn" type="button" data-move="up" aria-label="بالا">${i("arrow_upward",{size:16})}</button>
    <button class="icon-btn" type="button" data-move="down" aria-label="پایین">${i("arrow_downward",{size:16})}</button>
    <button class="icon-btn" type="button" data-remove-field aria-label="حذف مشخصه" style="color:var(--danger)">${i("close",{size:16})}</button>
  `,t}function Xt({label:e="",value:t=""}={}){const a=document.createElement("div");return a.className="extra-spec",a.dataset.extraRow="1",a.innerHTML=`
    <input class="input" data-extra-label value="${f(e)}" placeholder="عنوان (مثلاً ایراد فنی)" maxlength="40" aria-label="عنوان مشخصهٔ اضافه">
    <input class="input" data-extra-value value="${f(t)}" placeholder="مقدار" maxlength="300" aria-label="مقدار مشخصهٔ اضافه">
    <button class="icon-btn" type="button" data-remove-extra aria-label="حذف مشخصه" style="color:var(--danger)">${i("close",{size:16})}</button>
  `,a.addEventListener("input",()=>a.classList.remove("is-invalid")),a}function W({id:e=null}={}){if(!D()){A();return}const t=e?s.data.categories.find(c=>c.id===e):null,a=!t,o=t||{...It("","category"),fields:[]},n=[...new Set(zt)];return I({title:a?"دسته‌بندی جدید":"ویرایش دسته",subtitle:a?"هر دسته، عنوان‌های مشخصات خودش را دارد":o.title,size:"wide",body:`
      <form id="categoryForm" class="sheet__section" novalidate>
        ${j("")}
        <div class="grid-2">
          ${k({label:"نام دسته",name:"title",value:o.title,required:!0,maxlength:60,placeholder:"مثلاً لپ‌تاپ"})}
          ${k({label:"توضیح کوتاه",name:"description",value:o.description,maxlength:120,placeholder:"برای بازدیدکننده نمایش داده می‌شود"})}
        </div>
        <div class="field">
          <span class="field__label">آیکون دسته</span>
          <input type="hidden" name="icon" value="${f(o.icon||"category")}" id="catIconValue">
          <div class="icon-picker" id="iconPicker" role="group" aria-label="انتخاب آیکون">
            ${n.map(c=>`
              <button class="icon-picker__opt" type="button" data-icon-opt="${c}"
                aria-pressed="${c===(o.icon||"category")}" aria-label="${c}" title="${c}">
                ${i(c,{size:19})}
              </button>`).join("")}
          </div>
        </div>
        <div class="sheet__section">
          <div class="row">
            <div class="sheet__legend">${i("tune",{size:18})} مشخصات این دسته</div>
            <span class="spacer"></span>
            <button class="btn btn--tonal btn--sm" type="button" data-add-field>${i("add",{size:17})} افزودن مشخصه</button>
          </div>
          <div class="cat-presets" role="group" aria-label="قالب آمادهٔ مشخصات">
            <span class="cat-presets__label">شروع با قالب آماده:</span>
            ${Et.map(c=>`
              <button class="cat-preset" type="button" data-preset="${c.id}">
                ${i(c.icon,{size:15})} ${f(c.title)}
              </button>`).join("")}
          </div>
          <div class="cat-fields" id="catFields"></div>
          <div class="form-note">
            ${i("info",{size:18})}
            <span>این عنوان‌ها هنگام افزودن کالا در همین دسته، از قبل آماده‌اند؛ مدیر فقط مقدارها را پر می‌کند.
            تیک «نمایش در ردیف» باعث می‌شود مقدار آن مشخصه کنار نام کالا در لیست دیده شود.</span>
          </div>
        </div>
        <div data-delete-zone></div>
      </form>
    `,footer:`
      ${a?"":`<button class="btn btn--text btn--sm" type="button" data-delete-cat style="color:var(--danger)">${i("delete",{size:17})} حذف دسته</button>`}
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="categoryForm" data-save>${i("check",{size:17})} ${a?"ساخت دسته":"ذخیره"}</button>
    `,onMount:c=>{const p=c.el.querySelector("#categoryForm"),r=c.el.querySelector("#catFields"),d=c.el.querySelector("#iconPicker"),u=c.el.querySelector("#catIconValue"),m=c.el.querySelector("[data-save]"),x=b=>{b.scrollIntoView({block:"nearest",inline:"nearest"});const v=getComputedStyle(d),$=parseFloat(v.rowGap)||0,g=(parseFloat(String(v.gridTemplateRows).split(" ")[0])||0)+$;if(!g)return;d.scrollTop=Math.round(d.scrollTop/g)*g;const w=d.getBoundingClientRect(),T=b.getBoundingClientRect();T.top<w.top-1?d.scrollTop-=g:T.bottom>w.bottom+1&&(d.scrollTop+=g)},L=d.querySelector('[aria-pressed="true"]');L&&x(L),(o.fields||[]).forEach(b=>r.append(ye(b))),(o.fields||[]).length||r.append(ye(We({label:"",key:Z("f"),showInRow:!0}))),d.addEventListener("click",b=>{const v=b.target.closest("[data-icon-opt]");v&&(d.querySelectorAll("[data-icon-opt]").forEach($=>$.setAttribute("aria-pressed","false")),v.setAttribute("aria-pressed","true"),u.value=v.dataset.iconOpt,x(v))}),r.addEventListener("click",b=>{const v=b.target.closest("[data-field-row]");if(!v)return;if(b.target.closest("[data-remove-field]")){v.remove();return}const $=b.target.closest("[data-move]");$&&($.dataset.move==="up"&&v.previousElementSibling?v.parentElement.insertBefore(v,v.previousElementSibling):$.dataset.move==="down"&&v.nextElementSibling&&v.parentElement.insertBefore(v.nextElementSibling,v),v.querySelector("[data-field-label]")?.focus())}),c.el.querySelectorAll("[data-preset]").forEach(b=>{b.addEventListener("click",()=>{const v=[...r.querySelectorAll("[data-field-row]")],$=new Set(v.map(w=>w.querySelector("[data-field-label]").value.trim().toLowerCase()).filter(Boolean)),_=v.find(w=>!w.querySelector("[data-field-label]").value.trim());let g=0;for(const w of Lt(b.dataset.preset)){if($.has(w.label.toLowerCase()))continue;const T=ye(w);if(_&&!g?_.replaceWith(T):r.append(T),g+=1,v.length+g>=12)break}if(!g){h("همهٔ مشخصه‌های این قالب از قبل هست.",{type:"info"});return}h(`${O(g,N())} مشخصه از قالب «${b.textContent.trim()}» اضافه شد.`,{type:"ok"})})}),c.el.querySelector("[data-add-field]")?.addEventListener("click",()=>{if(r.querySelectorAll("[data-field-row]").length>=12){h("حداکثر ۱۲ مشخصه برای هر دسته مجاز است.",{type:"warn"});return}const b=ye(We({label:"",key:Z("f"),showInRow:!0}));r.append(b),b.querySelector("[data-field-label]")?.focus()}),p.addEventListener("submit",b=>{b.preventDefault(),H(c);const v=p.elements.namedItem("title"),$=y(p,"title");let _=!0;$||(E(v,"نام دسته را وارد کنید."),_=!1);const g=[...r.querySelectorAll("[data-field-row]")],w=[];for(const F of g){const R=F.querySelector("[data-field-label]"),U=R.value.trim(),le=F.querySelector("[data-field-unit]").value.trim(),Q=F.querySelector("[data-field-show]").checked;if(!U){if(le){F.style.borderColor="var(--danger)",R.focus(),_=!1;break}F.style.borderColor="";continue}F.style.borderColor="",w.push({key:F.dataset.key,label:U,unit:le,type:"text",showInRow:Q})}if(!_){z(c,"برای هر مشخصه یک عنوان بنویسید یا ردیف خالی را حذف کنید.");return}const T={title:$,description:y(p,"description"),icon:u.value||"category",fields:w};S(m,!0,"ذخیره…");try{P(F=>{if(a)F.categories.push({...T,id:Z("cat")});else{const R=F.categories.find(U=>U.id===o.id);R&&Object.assign(R,T)}},"data"),c.close(),h(a?"دسته ساخته شد.":"دسته ذخیره شد.",{type:"ok"})}catch(F){S(m,!1),z(c,F.message||"ذخیره ناموفق بود.")}}),c.el.querySelector("[data-delete-cat]")?.addEventListener("click",async()=>{c.close(),await Zt(o.id)})}})}async function Zt(e){const t=s.data?.categories.find(c=>c.id===e);if(!t)return;const a=s.data.devices.filter(c=>c.categoryId===e),o=s.data.categories.filter(c=>c.id!==e);if(!a.length){if(!await G({title:"حذف دسته",message:`دسته «${t.title}» حذف شود؟ هیچ دستگاهی در آن نیست.`,confirmText:"حذف",danger:!0}))return;P(p=>{p.categories=p.categories.filter(r=>r.id!==e)},"data"),h("دسته حذف شد.",{type:"ok"});return}const n=[...o.map(c=>`<option value="${f(c.id)}">${f(c.title)}</option>`),'<option value="">بدون دسته</option>'].join(""),l=I({title:"حذف دسته",subtitle:`${a.length} دستگاه در «${t.title}»`,size:"narrow",body:`
      <form id="deleteCatForm" class="stack" style="gap:14px">
        <p class="t-sm" style="color:var(--text-2);line-height:1.9">این دسته حذف می‌شود، اما دستگاه‌های آن حذف نمی‌شوند. انتخاب کنید به کدام دسته منتقل شوند:</p>
        <label class="field">
          <span class="field__label">دسته مقصد</span>
          <select class="select" name="target">${n}</select>
        </label>
      </form>
    `,footer:`
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--danger btn--sm" type="button" data-confirm>${i("delete",{size:17})} حذف و انتقال</button>
    `});l.el.querySelector("[data-confirm]")?.addEventListener("click",()=>{const c=l.el.querySelector('select[name="target"]').value;P(p=>{p.devices.forEach(r=>{r.categoryId===e&&(r.categoryId=c,r.updatedAt=new Date().toISOString())}),p.categories=p.categories.filter(r=>r.id!==e)},"data"),l.close(),h("دسته حذف شد و دستگاه‌ها منتقل شدند.",{type:"ok"})})}function ne(e="store"){if(!D()){A();return}const{store:t,settings:a}=s.data;return I({title:"تنظیمات فروشگاه",subtitle:"این اطلاعات بلافاصله در سایت استفاده می‌شوند",size:"wide",body:`
      <form id="settingsForm" class="sheet__section" novalidate>
        ${j("")}
        <div class="sheet__section">
          <div class="sheet__legend">${i("storefront",{size:18})} هویت فروشگاه</div>
          <div class="grid-2">
            ${k({label:"نام فروشگاه",name:"name",value:t.name,required:!0,maxlength:60})}
            ${k({label:"شعار کوتاه",name:"tagline",value:t.tagline,maxlength:100,hint:"زیر نام فروشگاه در صفحه اول"})}
          </div>
          ${k({label:"توضیح فروشگاه",name:"description",value:t.description,rows:2,maxlength:300})}
          <div class="grid-2">
            ${k({label:"تلفن",name:"phone",value:t.phone,ltr:!0,inputmode:"tel",placeholder:"۰۹۱۲۱۲۳۴۵۶۷"})}
            ${k({label:"واتساپ",name:"whatsapp",value:t.whatsapp,ltr:!0,inputmode:"tel",hint:"با کد کشور، مثلاً 989121234567"})}
          </div>
          <div class="grid-2">
            ${k({label:"اینستاگرام",name:"instagram",value:t.instagram,ltr:!0,placeholder:"shop_name",hint:"بدون @ یا آدرس کامل"})}
            ${k({label:"ساعات کاری",name:"hours",value:t.hours,maxlength:100})}
          </div>
          ${k({label:"آدرس",name:"address",value:t.address,maxlength:160})}
        </div>

        <div class="sheet__section">
          <div class="sheet__legend">${i("palette",{size:18})} نمایش لیست</div>
          <div class="grid-3">
            ${me({label:"پوسته پیش‌فرض",name:"theme",value:a.theme,options:[{value:"auto",label:"خودکار (سیستم)"},{value:"light",label:"روشن"},{value:"dark",label:"تاریک"}]})}
            ${k({label:"واحد پول",name:"currency",value:a.currency,maxlength:20})}
            ${me({label:"اعداد",name:"numerals",value:a.numerals,options:[{value:"fa",label:"فارسی (۱۲۳)"},{value:"en",label:"لاتین (123)"}]})}
          </div>
          <div class="grid-2">
            ${k({label:"آستانه «کمیاب»",name:"lowStockThreshold",type:"number",value:String(a.lowStockThreshold),min:0,max:99,ltr:!0,hint:"اگر موجودی از این عدد کمتر یا مساوی بود، «کمیاب» نمایش داده شود."})}
            ${k({label:"نام نمایشی مدیر",name:"adminName",value:a.adminName,maxlength:60,hint:"در «آخرین به‌روزرسانی» دیده می‌شود."})}
          </div>
          <div class="grid-2">
            ${be({label:"نمایش قیمت‌ها",name:"showPrices",checked:a.showPrices,hint:"در صورت خاموش بودن، «استعلام قیمت» نمایش داده می‌شود."})}
            ${be({label:"نمایش تعداد دقیق موجودی",name:"showExactStock",checked:a.showExactStock,hint:"در صورت خاموش بودن فقط «موجود / ناموجود» دیده می‌شود."})}
          </div>
        </div>

        <div class="sheet__section">
          <div class="sheet__legend">${i("security",{size:18})} امنیت و اتصال</div>
          <div class="form-note">
            ${i("key",{size:18})}
            <span>مخزن: <span dir="ltr" style="font-family:monospace">${f(te(s.repo))}</span><br>
            ${s.vault?"توکن شما رمزگذاری‌شده در فایل vault.json ذخیره شده است.":"این نشست با توکن موقت باز شده؛ تغییر رمز در دسترس نیست."}</span>
          </div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn btn--outlined btn--sm" type="button" data-inline-action="security">${i("key",{size:17})} تغییر رمز / توکن</button>
            <button class="btn btn--text btn--sm" type="button" data-inline-action="logout">${i("lock",{size:17})} قفل کردن</button>
          </div>
        </div>

        <div class="sheet__section">
          <div class="sheet__legend">${i("download",{size:18})} نسخه پشتیبان</div>
          <p class="t-xs" style="color:var(--text-3);line-height:1.9">فایل JSON دوره‌ای از لیست بگیرید؛ برای بازیابی یا انتقال به مخزن دیگر لازم است.</p>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn btn--outlined btn--sm" type="button" data-inline-action="export-backup">${i("download",{size:17})} دریافت نسخه پشتیبان</button>
            <button class="btn btn--text btn--sm" type="button" data-inline-action="export-csv">${i("table_rows",{size:17})} خروجی CSV (اکسل)</button>
            <button class="btn btn--text btn--sm" type="button" data-inline-action="import-backup">${i("cloud_upload",{size:17})} بازیابی از فایل</button>
            ${s.dirty?`<button class="btn btn--text btn--sm" type="button" data-inline-action="discard">${i("replay",{size:17})} بازگشت به نسخه منتشرشده</button>`:""}
          </div>
        </div>

        <div class="sheet__section danger-zone">
          <div class="sheet__legend">${i("warning",{size:18})} منطقه خطر</div>
          <p class="t-xs" style="color:var(--text-3);line-height:1.9">
            همه دستگاه‌ها و دسته‌بندی‌ها یک‌جا پاک می‌شوند. اطلاعات فروشگاه، تنظیمات و رمز دست‌نخورده می‌مانند.
            قبل از اجرا می‌توانید نسخه پشتیبان بگیرید.
          </p>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn btn--danger btn--sm" type="button" data-inline-action="reset">
              ${i("delete_forever",{size:17})} بازنشانی همه داده‌های لیست
            </button>
          </div>
        </div>
      </form>
    `,footer:`
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="settingsForm" data-save>${i("check",{size:17})} ذخیره تنظیمات</button>
    `,onMount:n=>{const l=n.el.querySelector("#settingsForm"),c=n.el.querySelector("[data-save]");n.el.querySelectorAll("[data-inline-action]").forEach(p=>{p.addEventListener("click",()=>{const r=p.dataset.inlineAction;n.close(),r==="security"?Y():r==="logout"?he():r==="discard"?$e():r==="export-backup"?oe():r==="export-csv"?oa():r==="import-backup"?gt():r==="reset"&&we()})}),l.addEventListener("submit",p=>{p.preventDefault(),H(n);const r=y(l,"name");if(!r){E(l.elements.namedItem("name"),"نام فروشگاه را وارد کنید."),z(n,"نام فروشگاه نمی‌تواند خالی باشد.");return}const d=De(y(l,"lowStockThreshold")),u=Number.isFinite(d)?Math.min(99,Math.max(0,Math.round(d))):2;S(c,!0,"ذخیره…");try{P(m=>{Object.assign(m.store,{name:r,tagline:y(l,"tagline"),description:y(l,"description"),phone:y(l,"phone"),whatsapp:y(l,"whatsapp"),instagram:y(l,"instagram"),address:y(l,"address"),hours:y(l,"hours")}),Object.assign(m.settings,{theme:y(l,"theme"),currency:y(l,"currency")||"تومان",numerals:y(l,"numerals")==="en"?"en":"fa",lowStockThreshold:u,adminName:y(l,"adminName")||"مدیر فروشگاه",showPrices:ee(l,"showPrices"),showExactStock:ee(l,"showExactStock")})},"settings"),n.close(),h("تنظیمات ذخیره شد؛ برای اعمال روی سایت منتشر کنید.",{type:"ok"})}catch(m){S(c,!1),z(n,m.message||"ذخیره ناموفق بود.")}})}})}function Y(){if(!D()){A();return}if(!s.vault||!s.api){I({title:"رمز و توکن",size:"narrow",body:`
        <div class="form-note">
          ${i("info",{size:18})}
          <span>این نشست با «توکن موقت» باز شده است. می‌توانید همین‌جا با توکن دارای دسترسی نوشتن، رمز تازه بسازید.</span>
        </div>
        <p class="t-xs" style="margin-top:12px;color:var(--text-3);line-height:1.9">بعد از ذخیرهٔ فایل امنیتی، از این پس با رمز تازه وارد شوید.</p>
      `,footer:`<span class="spacer"></span>
        <button class="btn btn--text btn--sm btn--danger" type="button" data-reset-credential>${i("refresh",{size:17})} حذف فایل امنیتی</button>
        <button class="btn btn--filled btn--sm" type="button" data-recover>${i("shield",{size:17})} ساخت رمز جدید</button>`}),document.querySelector("dialog.sheet[open] [data-recover]")?.addEventListener("click",()=>{document.querySelectorAll("dialog.sheet[open]").forEach(t=>{try{t.close()}catch{}}),se()}),document.querySelector("dialog.sheet[open] [data-reset-credential]")?.addEventListener("click",()=>{document.querySelectorAll("dialog.sheet[open]").forEach(t=>{try{t.close()}catch{}}),vt()});return}return I({title:"رمز و توکن",subtitle:"ریست رمز با رمز فعلی، یا جایگزینی توکن گیت‌هاب",size:"narrow",body:`
      <form id="securityForm" class="stack" style="gap:14px" novalidate>
        ${j("")}
        <div class="form-note">
          ${i("security",{size:18})}
          <span>برای عوض کردن رمز، <b>رمز فعلی</b> را هم می‌پرسیم تا فقط خودتان بتوانید این کار را بکنید.
          توکن دست‌نخورده می‌ماند و فایل رمزگذاری‌شده در <span dir="ltr">data/vault.json</span> بازنویسی می‌شود.</span>
        </div>
        <div class="field">
          <span class="field__label">رمز فعلی<span class="req">*</span></span>
          <div class="password-wrap">
            <input class="input" type="password" name="currentPassword" id="currentPassword" autocomplete="current-password" placeholder="همان رمزی که با آن وارد شدید">
            <button class="icon-btn" type="button" data-toggle-current aria-label="نمایش رمز فعلی">${i("visibility",{size:19})}</button>
          </div>
          <span class="field__hint">فقط برای تأیید هویت؛ نه ذخیره می‌شود و نه جایی فرستاده می‌شود.</span>
          <span class="field__error"></span>
        </div>
        <div class="sheet__section">
          <div class="sheet__legend">${i("lock",{size:18})} ریست رمز عبور</div>
        <div class="field">
          <span class="field__label">رمز عبور جدید<span class="req">*</span></span>
          <div class="password-wrap">
            <input class="input" type="password" name="password" id="newPassword" autocomplete="new-password" placeholder="حداقل ۱۰ کاراکتر">
            <button class="icon-btn" type="button" data-toggle-password aria-label="نمایش رمز">${i("visibility",{size:19})}</button>
          </div>
          <div class="pw-meter" data-pw-meter data-score="0" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
          <div class="pw-estimate" data-pw-estimate data-level="weak" role="status" hidden></div>
          <span class="field__hint">پیشنهاد: چهار کلمهٔ بی‌ربط با خط تیره؛ مثل «کتاب-پرنده-آبی-ماه».</span>
          <span class="field__error"></span>
        </div>
        ${k({label:"تکرار رمز جدید",name:"password2",type:"password",autocomplete:"new-password",required:!0})}
        </div>
        ${k({label:"یادآور رمز (اختیاری)",name:"hint",value:s.vault.hint||"",maxlength:80,hint:"مثلاً «شماره پلاک + اسم فروشگاه» — خود رمز را ننویسید."})}
        <div class="sheet__section">
          <div class="sheet__legend">${i("key",{size:18})} توکن گیت‌هاب</div>
          ${k({label:"توکن جدید (اختیاری)",name:"token",ltr:!0,autocomplete:"off",placeholder:"برای تغییر، توکن تازه را اینجا بگذارید",hint:"اگر خالی بماند، توکن فعلی دوباره رمزگذاری می‌شود."})}
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn btn--outlined btn--sm" type="button" data-download-vault>${i("download",{size:17})} دریافت فایل پشتیبان امنیتی</button>
        </div>
        <div class="sheet__section danger-zone" style="margin-top:4px">
          <div class="sheet__legend">${i("refresh",{size:18})} ریست کلی رمزها</div>
          <p class="danger-zone__desc">
            فایل امنیتی (رمز و توکنِ رمزگذاری‌شده) از مخزن حذف می‌شود. بعد از آن ورود با رمز ممکن نیست
            تا با یک <b>توکن تازه + رمز تازه</b> در پنجرهٔ بازیابی همین سایت، فایل جدید بسازید.
            لیست کالاها، دسته‌ها و تنظیمات فروشگاه پاک نمی‌شود.
            <br>
            اگر فقط می‌خواهید رمز را عوض کنید و توکن بماند، از بخش <b>ریست رمز عبور</b> بالا استفاده کنید.
          </p>
          <button class="btn btn--sm btn--danger" type="button" data-reset-credential>
            ${i("refresh",{size:17})} ریست کلی رمز و توکن
          </button>
        </div>
      </form>
    `,footer:`
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="securityForm" data-save>${i("shield",{size:17})} ذخیره امن</button>
    `,onMount:t=>{const a=t.el.querySelector("#securityForm"),o=a.elements.namedItem("password"),n=a.elements.namedItem("currentPassword"),l=t.el.querySelector("[data-pw-meter]"),c=t.el.querySelector("[data-save]"),p=t.el.querySelector("[data-pw-estimate]");t.el.querySelector("[data-toggle-current]")?.addEventListener("click",d=>{const u=n.type==="password";n.type=u?"text":"password",d.currentTarget.innerHTML=i(u?"visibility_off":"visibility",{size:19}),n.focus()});const r=()=>{const d=o.value;if(l.dataset.score=String(Je(d)),!p)return;if(!d){p.hidden=!0,p.textContent="";return}const u=xe(d);p.hidden=!1,p.dataset.level=u<Re?"weak":u<jt?"ok":"strong",p.textContent=u<Re?`در برابر حملهٔ آفلاین ${Le(u)} دوام می‌آورد — کافی نیست.`:`تخمین در برابر حملهٔ آفلاین (${Le(u)}) با فرض واژه‌نامه و یک کارت گرافیک.`};o.addEventListener("input",r),t.el.querySelector("[data-toggle-password]")?.addEventListener("click",d=>{const u=o.type==="password";o.type=u?"text":"password",d.currentTarget.innerHTML=i(u?"visibility_off":"visibility",{size:19}),o.focus()}),t.el.querySelector("[data-reset-credential]")?.addEventListener("click",()=>{t.close(),vt()}),t.el.querySelector("[data-download-vault]")?.addEventListener("click",()=>{s.vault&&(pe("vault.json",`${JSON.stringify(s.vault,null,2)}
`),h("فایل امنیتی دانلود شد؛ آن را در جای مطمئن نگه دارید.",{type:"ok"}))}),a.addEventListener("submit",async d=>{d.preventDefault(),H(t);const u=y(a,"currentPassword"),m=o.value,x=y(a,"password2"),L=y(a,"hint"),b=y(a,"token");if(!u){E(n,"برای تأیید، رمز فعلی را وارد کنید."),n.focus();return}if(!m&&!b){E(o,"رمز جدید را وارد کنید (یا برای تغییر فقط توکن، توکن تازه را بگذارید)."),o.focus();return}if(m){if(m.length<10){E(o,"رمز جدید باید حداقل ۱۰ کاراکتر باشد."),o.focus();return}if(m!==x){E(a.elements.namedItem("password2"),"تکرار رمز مطابقت ندارد.");return}if(Je(m)<2){z(t,"رمز ضعیف است؛ از حروف و عدد یا یک عبارت بلندتر استفاده کنید.");return}if(xe(m)<Re){E(o,`این رمز در برابر حملهٔ آفلاین فقط ${Le(xe(m))} دوام می‌آورد؛ چهار کلمهٔ بی‌ربط بگذارید.`),o.focus();return}}if(b&&!Ve(b)){z(t,"مقدار توکن جدید معتبر به نظر نمی‌رسد.");return}S(c,!0,"ذخیره امن…");try{let v;try{v=await Ge(s.vault,u)}catch(R){if(S(c,!1),R?.code==="bad-password"||R?.code==="crypto"){E(n,"رمز فعلی نادرست است."),n.select();return}throw R}let $=v.token||s.api.token;if(b){if((await _e({token:b,...s.repo}).getRepo()).canPush===!1)throw new ie("توکن جدید دسترسی نوشتن ندارد.");$=b}const _=await xt({password:m||u,token:$,login:s.user?.login||"",repo:s.repo,hint:L}),g=`${JSON.stringify(_,null,2)}
`,w=await s.api.getFile("data/vault.json"),T=await s.api.putFile({path:"data/vault.json",content:g,message:`به‌روزرسانی رمز مدیریت — ${X()}`,sha:w?.sha||null});s.vault=_,b&&(s.api=_e({token:$,...s.repo})),fe(),t.close(),h(m&&b?"رمز و توکن با موفقیت به‌روزرسانی شد.":m?"رمز با موفقیت تغییر کرد؛ از این به بعد با رمز جدید وارد شوید.":"توکن با موفقیت جایگزین شد؛ رمز فعلی دست‌نخورده ماند.",{type:"ok"}),T?.commitUrl&&console.info("[vault] updated:",T.commitUrl)}catch(v){S(c,!1),z(t,v?.message||"ذخیره امن ناموفق بود.")}})}})}function vt(){if(!D()){A();return}if(V()||!s.api){Ee({title:"در پیش‌نمایش ممکن نیست",message:"حالت پیش‌نمایش توکنی ندارد، پس نمی‌تواند فایل امنیتی را از مخزن حذف کند.",iconName:"info"});return}const e=!!s.vault;return I({title:"ریست کلی رمز و توکن",subtitle:"بعد از این کار باید توکن تازه و رمز تازه بسازید",size:"narrow",body:`
      <form id="credentialResetForm" class="stack" style="gap:16px" novalidate>
        ${j("")}
        <div class="danger-card">
          ${i("warning",{size:22})}
          <div>
            <b>بعد از این کار، ورود با رمز ممکن نیست</b>
            <p>فایل <span dir="ltr">data/vault.json</span> حذف می‌شود؛ یعنی هیچ رمز و هیچ توکنی روی سایت نمی‌ماند.
            برای برگشتن باید با توکن تازه، در همین سایت یک رمز تازه بسازید.</p>
          </div>
        </div>
        <div class="reset-summary">
          <div class="reset-summary__row is-removed">
            ${i("delete",{size:18})}
            <span>حذف می‌شود: فایل امنیتی، یعنی توکنِ رمزگذاری‌شده و رمزِ مربوط به آن</span>
          </div>
          <div class="reset-summary__row">
            ${i("check",{size:18})}
            <span>می‌ماند: لیست کالاها، دسته‌بندی‌ها، تنظیمات فروشگاه و تاریخچه</span>
          </div>
        </div>
        <div class="form-note">
          ${i("info",{size:18})}
          <span>این دکمه توکن را در گیت‌هاب باطل نمی‌کند. بعد از بازنشانی، توکن قدیمی را در
          <a href="https://github.com/settings/tokens" target="_blank" rel="noopener" dir="ltr">github.com/settings/tokens</a>
          حذف (Revoke) کنید و یک توکن تازه بگیرید.</span>
        </div>
        ${s.dirty?`<div class="form-note form-note--danger">
          ${i("warning",{size:18})}
          <span>تغییرات منتشرنشدهٔ لیست دارید؛ با بازنشانی از بین می‌رود. اول «انتشار» بزنید یا نسخه پشتیبان بگیرید.</span>
        </div>`:""}
        ${e?`<label class="check">
          <input type="checkbox" name="backup" checked>
          <span>قبل از حذف، نسخهٔ پشتیبان فایل امنیتی را دانلود کن</span>
        </label>`:""}
        <label class="field">
          <span class="field__label">برای تأیید، عبارت <b>${f(ce)}</b> را بنویسید<span class="req">*</span></span>
          <input class="input" name="phrase" autocomplete="off" placeholder="${f(ce)}" required>
          <span class="field__hint">این عبارت جلوی بازنشانی اتفاقی را می‌گیرد.</span>
          <span class="field__error"></span>
        </label>
      </form>
    `,footer:`
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm btn--danger" type="submit" form="credentialResetForm" data-submit>
        ${i("refresh",{size:17})} حذف رمز و توکن
      </button>
    `,onMount:a=>{const o=a.el.querySelector("#credentialResetForm"),n=a.el.querySelector("[data-submit]"),l=o.elements.namedItem("phrase");l.focus(),o.addEventListener("submit",async c=>{if(c.preventDefault(),H(a),String(l.value||"").replace(/\s+/g," ").trim()!==ce){E(l,`برای تأیید، دقیقاً «${ce}» را بنویسید.`),l.select();return}e&&o.elements.namedItem("backup")?.checked&&s.vault&&pe("vault-backup.json",`${JSON.stringify(s.vault,null,2)}
`),S(n,!0,"در حال حذف…"),a.setBusy(!0);try{const d=await s.api.getFile("data/vault.json"),u=d?.sha?await s.api.deleteFile({path:"data/vault.json",sha:d.sha,message:`بازنشانی رمز و توکن (حذف فایل امنیتی) — ${X()}`}):{missing:!0,commitUrl:null};fe(),nt(),document.querySelectorAll("dialog.sheet[open]").forEach(m=>{try{m.close()}catch{}}),ea({commitUrl:u?.commitUrl||null,already:!!u?.missing})}catch(d){S(n,!1),a.setBusy(!1),z(a,d?.message||"حذف فایل امنیتی ناموفق بود.")}})}})}function ea({commitUrl:e=null,already:t=!1}={}){I({title:"رمز و توکن پاک شد",size:"narrow",body:`
      <div class="stack" style="gap:16px">
        <div class="login-hero">
          <span class="login-hero__icon">${i("lock_open",{size:24})}</span>
          <div>
            <div class="login-hero__title">${t?"فایل امنیتی از قبل وجود نداشت":"از این لحظه هیچ رمزی روی سایت نیست"}</div>
            <div class="login-hero__sub">
              لیست کالاها، دسته‌ها و تنظیمات دست‌نخورده ماند. برای ورود مدیر باید یک توکن تازه و یک رمز تازه بسازید.
            </div>
          </div>
        </div>
        <ol class="cred-steps">
          <li>
            <span class="cred-steps__num">۱</span>
            <b>توکن قدیمی را باطل کنید.</b>
            در <a href="https://github.com/settings/tokens" target="_blank" rel="noopener" dir="ltr">github.com/settings/tokens</a>
            توکن قبلی را Revoke کنید و یک توکن تازه بسازید (Contents: Read and write).
          </li>
          <li>
            <span class="cred-steps__num">۲</span>
            <b>از همین سایت رمز تازه بسازید:</b> دکمهٔ «تنظیم رمز با توکن جدید» را بزنید.
          </li>
          <li>
            <span class="cred-steps__num">۳</span>
            توکن و رمز قوی را وارد و ذخیره کنید. فقط فایل امنیتی رمزگذاری‌شده در مخزن نوشته می‌شود.
          </li>
          <li><span class="cred-steps__num">۴</span>به سایت برگردید و با رمز تازه وارد شوید.</li>
        </ol>
        <div class="form-note">
          ${i("info",{size:18})}
          <span>برای تعویض توکن منقضی‌شده لازم نیست فایل امنیتی را پاک کنید؛ پنجرهٔ بازیابی آن را مستقیم جایگزین می‌کند.</span>
        </div>
      </div>
    `,footer:`
      <span class="spacer"></span>
      ${e?`<a class="btn btn--text btn--sm" href="${f(e)}" target="_blank" rel="noopener">${i("open_in_new",{size:17})} کامیت حذف</a>`:""}
      <a class="btn btn--text btn--sm" href="help/#security">${i("help",{size:17})} راهنما</a>
      <button class="btn btn--filled btn--sm" type="button" data-recover>تنظیم رمز با توکن جدید</button>
    `,onMount:a=>{a.el.querySelector("[data-recover]")?.addEventListener("click",()=>{a.close(),se()})}})}let Ae=null,ge=null;async function J(){return D()?(Ae||(ge=ge||import("./manage.js").then(e=>(Ae=e,e)).catch(e=>{throw ge=null,e}),await ge),Ae.openManagePanel({edit:e=>B({id:e}),add:e=>B({categoryId:e}),addCategory:()=>W({}),settings:()=>ne(),security:()=>Y(),backup:()=>oe(),history:()=>document.dispatchEvent(new CustomEvent("ol:history")),help:()=>Ne(),discard:()=>$e(),reset:()=>we(),logout:()=>he(),apply:e=>ta(e)})):(A(),null)}function ht(e){return(s.data?.settings?.numerals==="en"?"en":"fa")==="fa"?Mt(String(e||"")):String(e||"")}async function ta(e=""){if(V())return await Ee({title:"در پیش‌نمایش ممکن نیست",message:"حالت پیش‌نمایش توکن ندارد؛ برای ثبت تغییرات، با رمز مدیریت وارد شوید.",iconName:"info"}),!1;if(!s.api)return await A(),!1;if(!s.dirty)return h("تغییری برای اعمال نیست.",{type:"info"}),!0;const t=e||aa(),a=ze(s.baseline,s.data);try{const o=at(Ie(s.data),{by:s.data?.settings?.adminName||s.user?.name||"مدیر فروشگاه",action:"publish",summary:ht(a?.stockOnly?"به‌روزرسانی موجودی":Qe(a,t)),stats:{added:a?.added.length||0,updated:a?.updated.length||0,removed:a?.removed.length||0}}),n=await Me(o,t),l=n?.commitSha?n.commitSha.slice(0,7):"";return h(l?`تغییرات روی سایت اعمال شد (کامیت ${l}).`:"تغییرات روی سایت اعمال شد.",{type:"ok",duration:6e3}),!0}catch(o){return h(o?.message||"انتشار ناموفق بود.",{type:"err"}),!1}}function aa(){return`${ze(s.baseline,s.data)?.stockOnly?"به‌روزرسانی موجودی":"به‌روزرسانی لیست موجودی"} — ${X()}`}async function Me(e,t){let a=s.sha;a||(a=(await s.api.getFile("data/store.json"))?.sha||null);const o=await s.api.putFile({path:"data/store.json",content:ue(e),message:t,sha:a});return Ft({data:e,sha:o.sha,commit:o}),o}function we(){if(!D()){A();return}const e=s.data,t=e?.devices?.length||0,a=e?.categories?.length||0,o=l=>O(l,N());return I({title:"بازنشانی لیست موجودی",subtitle:"همه دستگاه‌ها و دسته‌بندی‌ها حذف می‌شوند",size:"narrow",body:`
      <form id="resetForm" class="stack" style="gap:16px" novalidate>
        ${j("")}
        <div class="danger-card">
          ${i("warning",{size:22})}
          <div>
            <b>این کار قابل بازگشت نیست</b>
            <p>با تأیید، ${o(t)} دستگاه و ${o(a)} دسته‌بندی پاک می‌شوند و تغییر
            <b>بلافاصله</b> روی سایت منتشر می‌شود. بازدیدکننده‌ها از آن لحظه لیست خالی می‌بینند.</p>
          </div>
        </div>
        <div class="reset-summary">
          <div class="reset-summary__row is-removed">
            ${i("delete",{size:18})}
            <span>حذف می‌شود: دستگاه‌ها، دسته‌بندی‌ها و مشخصات آن‌ها</span>
          </div>
          <div class="reset-summary__row">
            ${i("check",{size:18})}
            <span>می‌ماند: نام فروشگاه، تماس و آدرس، تنظیمات نمایش، رمز و توکن، تاریخچه</span>
          </div>
        </div>
        <label class="check">
          <input type="checkbox" name="backup" checked>
          <span>قبل از حذف، یک نسخه پشتیبان (فایل JSON) دانلود کن</span>
        </label>
        <label class="field">
          <span class="field__label">برای تأیید، عبارت <b dir="rtl">${f(de)}</b> را بنویسید<span class="req">*</span></span>
          <input class="input" name="phrase" autocomplete="off" placeholder="${f(de)}" required>
          <span class="field__hint">این عبارت جلوی حذف اتفاقی را می‌گیرد.</span>
          <span class="field__error"></span>
        </label>
      </form>
    `,footer:`
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm btn--danger" type="submit" form="resetForm" data-submit>
        ${i("delete_forever",{size:17})} حذف همه و انتشار
      </button>
    `,onMount:l=>{const c=l.el.querySelector("#resetForm"),p=l.el.querySelector("[data-submit]"),r=c.elements.namedItem("phrase");r.focus(),c.addEventListener("submit",async d=>{if(d.preventDefault(),H(l),String(r.value||"").replace(/\s+/g," ").trim()!==de){E(r,`برای تأیید، دقیقاً «${de}» را بنویسید.`),r.select();return}c.elements.namedItem("backup").checked&&s.data&&oe(),S(p,!0,"در حال حذف…"),l.setBusy(!0);try{const m=s.user?.name||s.data?.settings?.adminName||"مدیر فروشگاه",{data:x,removedDevices:L,removedCategories:b}=qt(s.data,{by:m});let v=null;V()?rt(x,{baseline:x}):v=await Me(x,`بازنشانی لیست موجودی — ${X()}`),l.close(),document.querySelectorAll("dialog.sheet[open]").forEach($=>{try{$.close()}catch{}}),sa({removedDevices:L,removedCategories:b,res:v,demo:V()})}catch(m){S(p,!1),l.setBusy(!1),z(l,m?.message||"بازنشانی ناموفق بود.")}})}})}function sa({removedDevices:e,removedCategories:t,res:a,demo:o}){const n=c=>O(c,N()),l=a?.commitUrl||(s.repo?`https://github.com/${s.repo.owner}/${s.repo.repo}/commits/${s.repo.branch}`:"");I({title:"لیست بازنشانی شد",size:"narrow",body:`
      <div class="stack" style="gap:16px">
        <div class="login-hero">
          <span class="login-hero__icon">${i("delete_sweep",{size:24})}</span>
          <div>
            <div class="login-hero__title">${n(e)} دستگاه و ${n(t)} دسته حذف شد</div>
            <div class="login-hero__sub">
              ${o?"این تغییر فقط در پیش‌نمایش اعمال شد؛ چون توکنی وجود ندارد، چیزی روی مخزن نوشته نشد.":"فایل data/store.json بازنویسی شد. لیست عمومی تا یک دقیقه خالی می‌شود."}
            </div>
          </div>
        </div>
        ${o?"":`<div class="form-note">
          ${i("info",{size:18})}
          <span>نسخه پشتیبان در پوشه دانلودهای شماست. برای بازگردانی کامل: تنظیمات → بازیابی از فایل.
          همچنین می‌توانید همان کامیت را در گیت‌هاب Revert کنید.</span>
        </div>`}
      </div>
    `,footer:`
      <span class="spacer"></span>
      ${l?`<a class="btn btn--text btn--sm" href="${f(l)}" target="_blank" rel="noopener">${i("open_in_new",{size:17})} تاریخچه گیت‌هاب</a>`:""}
      <button class="btn btn--filled btn--sm" type="button" data-close>باشه</button>
    `})}async function yt(){if(V()){await Ee({title:"انتشار در پیش‌نمایش ممکن نیست",message:"در حالت پیش‌نمایش توکنی وجود ندارد. برای انتشار واقعی، با توکن دارای دسترسی نوشتن یک رمز تازه بسازید.",iconName:"info"});return}if(!D()||!s.api){A();return}if(!s.dirty){h("تغییری برای انتشار وجود ندارد.",{type:"info"});return}const e=ze(s.baseline,s.data),t=`به‌روزرسانی لیست موجودی — ${X()} · ${new Date().toLocaleTimeString("fa-IR",{hour:"2-digit",minute:"2-digit"})}`,a=[...e.added,...e.updated,...e.removed].slice(0,6);return I({title:"انتشار تغییرات",subtitle:`${te(s.repo)}`,body:`
      <form id="publishForm" class="stack" style="gap:16px" novalidate>
        ${j("")}
        <div class="publish-summary">
          <div class="publish-stat"><b>${O(e.added.length,N())}</b><span>دستگاه جدید</span></div>
          <div class="publish-stat"><b>${O(e.updated.length,N())}</b><span>ویرایش دستگاه</span></div>
          <div class="publish-stat"><b>${O(e.removed.length,N())}</b><span>حذف‌شده</span></div>
        </div>
        ${e.total?`<div class="diff-list">
          ${[...e.added.map(n=>({tag:"+",cls:"",label:n.name})),...e.updated.map(n=>({tag:"~",cls:"tag--mod",label:n.name})),...e.removed.map(n=>({tag:"−",cls:"tag--del",label:n.name})),...e.catAdded.map(n=>({tag:"+",cls:"",label:`دسته: ${n.title}`})),...e.catUpdated.map(n=>({tag:"~",cls:"tag--mod",label:`دسته: ${n.title}`})),...e.catRemoved.map(n=>({tag:"−",cls:"tag--del",label:`دسته: ${n.title}`}))].slice(0,7).map(n=>`
            <div class="diff-item"><span class="tag ${n.cls}">${n.tag}</span><span>${f(n.label)}</span></div>
          `).join("")}
          ${e.total>7?`<div class="diff-item"><span class="tag">…</span><span>و ${O(e.total-7,N())} تغییر دیگر</span></div>`:""}
        </div>`:'<div class="form-note">'+i("info",{size:18})+"<span>تغییری در دستگاه‌ها نیست؛ فقط اطلاعات فروشگاه یا تنظیمات به‌روزرسانی می‌شود.</span></div>"}
        <label class="field">
          <span class="field__label">پیام کامیت<span class="req">*</span></span>
          <input class="input" name="message" value="${f(t)}" maxlength="160" dir="ltr" style="text-align:left">
          <span class="field__hint">این پیام در تاریخچه گیت‌هاب ثبت می‌شود.</span>
          <span class="field__error"></span>
        </label>
        <div class="form-note">
          ${i("cloud_upload",{size:18})}
          <span>با تأیید، فایل <span dir="ltr">data/store.json</span> در مخزن ذخیره می‌شود. انتشار روی GitHub Pages معمولاً کمتر از یک دقیقه طول می‌کشد.</span>
        </div>
        <div class="commit-row">
          ${i("cloud_done",{size:17})}
          <span>آخرین انتشار ثبت‌شده: ${ct(s.baseline.meta.updatedAt)}</span>
          <span class="spacer"></span>
          <span>${O(e.total,N())} تغییر</span>
        </div>
      </form>
    `,footer:`
      <span class="spacer"></span>
      <button class="btn btn--text btn--sm" type="button" data-close>انصراف</button>
      <button class="btn btn--filled btn--sm" type="submit" form="publishForm" data-submit>${i("cloud_upload",{size:17})} انتشار روی گیت‌هاب</button>
    `,onMount:n=>{const l=n.el.querySelector("#publishForm"),c=n.el.querySelector("[data-submit]");l.addEventListener("submit",async p=>{p.preventDefault(),H(n);const r=l.elements.namedItem("message"),d=y(l,"message");if(!d){E(r,"پیام کامیت خالی است."),r.focus();return}S(c,!0,"در حال انتشار…"),n.setBusy(!0);try{const u=at(Ie(s.data),{by:s.data?.settings?.adminName||s.user?.name||"مدیر فروشگاه",action:"publish",summary:ht(e.stockOnly?"به‌روزرسانی موجودی":Qe(e,d)),stats:{added:e.added.length,updated:e.updated.length,removed:e.removed.length}}),m=await Me(u,d);n.close(),na(m)}catch(u){S(c,!1),n.setBusy(!1),z(n,u?.message||"انتشار ناموفق بود.")}})}})}function na(e){const t=e?.commitUrl||(s.repo?`https://github.com/${s.repo.owner}/${s.repo.repo}/commits/${s.repo.branch}`:"");I({title:"تغییرات منتشر شد",size:"narrow",body:`
      <div class="stack" style="gap:16px">
        <div class="login-hero">
          <span class="login-hero__icon">${i("check",{size:24})}</span>
          <div>
            <div class="login-hero__title">لیست جدید در مخزن ثبت شد</div>
            <div class="login-hero__sub">سایت عمومی معمولاً تا یک دقیقه بعد نسخه تازه را نشان می‌دهد. صفحه‌ای که همین حالا می‌بینید، از قبل به‌روز شده است.</div>
          </div>
        </div>
        ${e?.commitSha?`<div class="commit-row">${i("cloud_done",{size:17})}<span dir="ltr" style="font-family:monospace">${f(e.commitSha.slice(0,7))}</span><span class="spacer"></span><span>کامیت ثبت شد</span></div>`:""}
      </div>
    `,footer:`
      <span class="spacer"></span>
      ${t?`<a class="btn btn--text btn--sm" href="${f(t)}" target="_blank" rel="noopener">${i("open_in_new",{size:17})} مشاهده در گیت‌هاب</a>`:""}
      <button class="btn btn--filled btn--sm" type="button" data-close>باشه</button>
    `})}function oe(){if(!s.data)return;const e=new Date().toISOString().slice(0,10);pe(`${dt(s.data.store.name)}-store-${e}.json`,ue(s.data)),h("نسخه پشتیبان دانلود شد.",{type:"ok"})}function oa(){if(!s.data)return;const{data:e}=s,t=r=>e.categories.find(d=>d.id===r)?.title||"",a=[],o=[];for(const r of e.categories)for(const d of r.fields){const u=`${r.id}:${d.key}`;a.includes(u)||(a.push(u),o.push(`${r.title} — ${d.label}${d.unit?` (${d.unit})`:""}`))}const n=[["نام فروشگاه",e.store.name],["تلفن",e.store.phone],["آدرس",e.store.address],["آخرین به‌روزرسانی",ct(e.meta.updatedAt)],["توسط",e.meta.updatedBy],[]],l=["نام دستگاه","دسته","برند","وضعیت","موجودی",`قیمت (${e.settings.currency})`,"گارانتی",...o,"مشخصات اضافه","توضیح"],c=e.devices.map(r=>{const d=e.categories.find(u=>u.id===r.categoryId);return[r.name,d?.title||"",r.brand,r.condition,r.stock,r.priceOnRequest||!r.price?"استعلام":r.price,r.warranty,...a.map(u=>{const[m,x]=u.split(":");return m!==r.categoryId?"":r.specs?.[x]||""}),Ye(r).map(u=>`${u.label}: ${u.value}`).join(" | "),r.note]}),p=At([...n,l,...c]);pe(`${dt(e.store.name)}-inventory-${new Date().toISOString().slice(0,10)}.csv`,p,"text/csv"),h("خروجی CSV آماده شد؛ در اکسل قابل باز کردن است.",{type:"ok"})}function gt(){if(!D())return;const e=document.createElement("input");e.type="file",e.accept="application/json,.json",e.style.display="none",document.body.append(e),e.addEventListener("change",async()=>{const t=e.files?.[0];if(e.remove(),!!t)try{const a=await t.text(),o=tt(a);if(!await G({title:"بازیابی نسخه پشتیبان",message:"لیست فعلی با محتوای این فایل جایگزین می‌شود. تغییرات فعلی منتشرنشده از بین می‌رود.",confirmText:"بازیابی کن"}))return;rt(o),lt(),h("فایل بازیابی شد؛ برای اعمال روی سایت منتشر کنید.",{type:"ok"})}catch(a){h(a.message||"فایل معتبر نیست.",{type:"err"})}}),e.click()}function ya(){document.addEventListener("click",async e=>{const t=e.target.closest("[data-action]");if(!t)return;const a=t.dataset.action;if(Pt.has(a)){e.preventDefault();try{switch(a){case"login":D()?await J():await A();break;case"logout":case"lock":case"demo-exit":await he();break;case"admin-menu":Jt(t);break;case"add-menu":Kt(t);break;case"manage":await J();break;case"publish":await yt();break;case"discard":await $e();break;case"settings":ne();break;case"security":Y();break;case"add-device":B({categoryId:t.dataset.cat||""});break;case"edit-device":B({id:t.dataset.deviceId});break;case"device-menu":Wt(t,t.dataset.deviceId);break;case"add-category":W({});break;case"edit-category":W({id:t.dataset.cat});break;case"export-backup":oe();break;case"import-backup":gt();break;default:break}}catch(o){console.error("[admin]",o),h(o?.message||"عملیات ناموفق بود.",{type:"err"})}}}),document.addEventListener("ol:edit-device",e=>{B({id:e.detail?.id})}),document.addEventListener("ol:login",()=>{A()}),document.addEventListener("ol:history",()=>{}),window.addEventListener("beforeunload",e=>{D()&&s.dirty&&(ot(),e.preventDefault(),e.returnValue="")}),window.addEventListener("pagehide",()=>{D()&&s.dirty&&ot()}),document.addEventListener("keydown",e=>{if(D()&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){if(document.querySelector("dialog[open]"))return;if(e.preventDefault(),!s.dirty){h("تغییری برای اعمال نیست.",{type:"info"});return}J().then(()=>document.dispatchEvent(new CustomEvent("ol:apply-request"))).catch(t=>console.error("[manage]",t))}})}async function $e(){if(!s.dirty){h("تغییری برای بازگردانی نیست.",{type:"info"});return}await G({title:"بازگردانی تغییرات",message:"همه تغییرات منتشرنشده پاک می‌شود و لیست به نسخه‌ی روی مخزن برمی‌گردد.",confirmText:"بازگردانی",danger:!0})&&(Dt(),st(),h("تغییرات بازگردانی شد.",{type:"ok"}))}function Ne(){const e=new URL("help/",document.baseURI).href;window.open(e,"_blank","noopener")}export{ya as initAdmin,W as openCategoryEditor,B as openDeviceEditor,Ne as openHelp,A as openLogin,J as openManage,yt as openPublish,we as openResetSheet,Y as openSecurity,ne as openSettings};
