'use strict';
const Cloud = (()=>{
  const host='https://zlruarcivpayeqcgwuka.supabase.co';
  const apiKey='sb_publishable_y0waVgOIMmNIjPjspt9uhw_HxAqS0Ge';
  const site='https://vol0shin.github.io/treniy/';
  const authKey='podhod.session.v1', verifierKey='podhod.confirm.v1';
  const originalKey='podhod.v1';
  let key=originalKey;
  const read=k=>JSON.parse(localStorage.getItem(k)||'null');
  const profile=el('#profile'), gear=el('[data-a=settings]');
  const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
  const localChanges=d=>d.folders?.length||d.active||d.history.length||d.templates.length!==templateNames.length||
    d.templates.some((t,i)=>t.name!==templateNames[i]);
  let session=null, meta=null, legacy=false, showing=false, status='', conflict=null;
  let running=false, again=false, leaving=false, retry=0, authBusy=false;
  const connected=()=>!!session&&meta?.uid===session.uid;
  const dirty=()=>!!meta&&meta.rev!==meta.base;
  const sameSession=()=>session&&read(authKey)?.login===session.login;
  const locked=fn=>navigator.locks?navigator.locks.request('podhod-cloud',fn):fn();
  // Keep the first device's existing key. Other accounts use separate caches.
  function loadProfile(uid){
    if(uid&&!uuid(uid))throw Error('profile');
    const original=read(originalKey);
    const other=original?._cloud&&original._cloud.uid!==uid;
    key=other&&uid?originalKey+'.'+uid:originalKey;
    const disk=other&&!uid?null:read(key);
    const m=disk?._cloud||null;
    if(m&&(!uid||m.uid!==uid||![m.rev,m.base].every(x=>x===null||uuid(x))))throw Error('metadata');
    state=disk?validate(disk):initial();
    meta=m;
    legacy=!!disk&&!meta&&!!localChanges(state);
    loadBackupSettings(key.slice(originalKey.length));
    importCopy=null;tab='work';selectedDay=null;month=new Date();
    el('#notice').textContent='';
  }
  function setStatus(s){
    status=s;
    const label=!session?'Войти':conflict?'Сверить':dirty()?'На телефоне':'Профиль';
    profile.innerHTML='<img src="./pod.webp" alt="" width="40" height="40">'+(label==='Профиль'?'':'<span>'+label+'</span>');
    profile.setAttribute('aria-label',label);
    document.querySelectorAll('[data-status]').forEach(n=>n.textContent=status);
  }
  function display(open){
    showing=open;
    profile.hidden=gear.hidden=el('#nav').hidden=!open;
    setStatus(status);
    if(open){ render();return; }
    el('#nav').replaceChildren();
    el('#screen').dataset.view='welcome';
    el('#screen').innerHTML='<div class="welcome"><div class="showcase"><div class="studio">'+artwork('pod')+'</div></div>'+
      '<div class="stack"><h1>Тренировки</h1><button class="primary" data-cloud="login">Войти</button>'+
      '<button class="secondary wide" data-cloud="signup">Регистрация</button>'+
      (legacy?'<button class="auth-help" data-cloud="later">Продолжить на телефоне</button>':'')+'</div></div>';
  }
  function settings(){
    return '<button class="list-item stack session-line" data-cloud="account"><strong>'+
      (session?escape(session.email):'Войти')+'</strong><small data-status>'+escape(status)+'</small></button>';
  }
  function account(){
    if(!session)return auth();
    if(conflict)return choose();
    openDialog('account','Профиль','<div class="stack"><div class="panel stack session-line"><strong>'+
      escape(session.email)+'</strong><small data-status role="status">'+escape(status)+'</small></div>'+
      '<button class="primary" data-cloud="sync">Синхронизировать</button>'+
      action('export','Выгрузить JSON','download','secondary wide')+
      '<button class="auth-help" data-cloud="logout">Выйти</button></div>');
  }
  function auth(signup=false,msg='',email=''){
    const title='Треня';
    openDialog('auth',title,'<form id="auth" class="stack auth-form" method="post">'+
      '<div class="auth-tabs"><button type="button" data-cloud="login" aria-pressed="'+(!signup)+'">Вход</button>'+
      '<button type="button" data-cloud="signup" aria-pressed="'+signup+'">Регистрация</button></div>'+
      '<div class="credential">'+icon('mail')+'<input aria-label="Почта" type="email" inputmode="email" name="email" autocomplete="email" autocapitalize="none" spellcheck="false" required placeholder="Почта" value="'+escape(email)+'"></div>'+
      '<div class="credential">'+icon('lock')+'<input aria-label="Пароль" type="password" name="password" required autocomplete="'+(signup?'new-password':'current-password')+'" '+(signup?'minlength="10" placeholder="Пароль от 10 символов"':'placeholder="Пароль"')+'>'+
      '<button class="icon bare" id="reveal" type="button" aria-label="Показать пароль">'+icon('eye')+'</button></div>'+
      '<p class="error" role="alert">'+escape(msg)+'</p>'+
      (signup?'<small id="capacity" role="status">Проверяем свободные места…</small>':'')+
      '<button type="submit" class="primary">'+(signup?'Зарегистрироваться':'Войти')+'</button></form>');
    el('#reveal').onclick=e=>{
      const field=el('#auth').elements.password,visible=field.type==='password';
      field.type=visible?'text':'password';
      e.currentTarget.setAttribute('aria-label',visible?'Скрыть пароль':'Показать пароль');
      e.currentTarget.innerHTML=icon(visible?'hide':'eye');
    };
    if(signup)checkCapacity(el('#auth'));
    el('#auth').onsubmit=e=>{
      e.preventDefault();
      const f=e.currentTarget;
      submit(f,signup,f.elements.email.value.trim().toLowerCase(),f.elements.password.value);
    };
  }
  async function checkCapacity(form){
    const hint=form.querySelector('#capacity'),btn=form.querySelector('[type=submit]');
    btn.disabled=true;
    try{
      const result=await request('/rest/v1/rpc/podhod_signup_status',{});
      if(result==='full')hint.textContent='Все 10 мест заняты. Если аккаунт уже есть, выбери «Вход».';
      else if(result==='open'){
        hint.textContent='Подтверди почту, чтобы получить место. Всего 10 аккаунтов.';
        btn.disabled=false;
      }else hint.textContent='Регистрация пока закрыта. Если аккаунт уже есть, выбери «Вход».';
    }catch{hint.textContent='Не удалось проверить места. Проверь интернет и открой регистрацию снова.'}
    for(const input of form.querySelectorAll('input'))input.disabled=btn.disabled;
  }
  function message(e,signup=false){
    if(e.status===429)return 'Слишком много попыток. Попробуй позже.';
    if(e.code==='email_not_confirmed')return 'Сначала подтверди почту по ссылке из письма.';
    if(e.code==='weak_password')return 'Выбери более сложный пароль.';
    if(e.code==='user_already_exists')return 'Почта уже зарегистрирована. Открой «Вход».';
    if(e.code==='invalid_credentials')return 'Проверь почту и пароль.';
    if(e.name==='QuotaExceededError')return 'На телефоне не хватает места.';
    if(e.code==='email_address_not_authorized')return 'Отправка писем на этот адрес пока недоступна.';
    if(signup&&e.status>=500)return 'Не удалось отправить письмо подтверждения. Попробуй позже.';
    if(signup&&e.status)return 'Не удалось зарегистрироваться. Проверь почту и повтори.';
    if(e.status)return 'Не удалось войти. Проверь адрес и подтверждение почты.';
    return 'Не удалось подключиться. Проверь интернет и повтори.';
  }
  async function request(path,body,token,method='POST',extra={}){
    const headers={apikey:apiKey,'Content-Type':'application/json',...extra};
    if(token)headers.Authorization='Bearer '+token;
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),18000);
    try{
      const response=await fetch(host+path,{method,headers,cache:'no-store',credentials:'omit',
        body:body==null?undefined:JSON.stringify(body),signal:controller.signal});
      const result=await response.json().catch(()=>null);
      if(!response.ok)throw Object.assign(Error('Supabase'),{status:response.status,code:result?.error_code||result?.code});
      return result;
    }finally{clearTimeout(timeout)}
  }
  const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  async function submit(form,signup,email,password){
    if(authBusy||form.querySelector('[type=submit]').disabled)return;
    authBusy=true;
    const submitButton=form.querySelector('[type=submit]');
    submitButton.disabled=true;
    const err=form.querySelector('.error');err.textContent='';
    try{
      let token;
      if(signup){
        if(await request('/rest/v1/rpc/podhod_signup_status',{})!=='open'){
          await checkCapacity(form);return;
        }
        const verifier=b64(crypto.getRandomValues(new Uint8Array(48)));
        const challenge=b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
        localStorage.setItem(verifierKey,verifier);
        token=await request('/auth/v1/signup?redirect_to='+encodeURIComponent(site),
          {email,password,code_challenge:challenge,code_challenge_method:'s256'});
        if(!token?.access_token){
          if(!form.isConnected)return;
          confirmation(email);
          return;
        }
      }else token=await request('/auth/v1/token?grant_type=password',{email,password});
      await signIn(token);
    }catch(e){if(form.isConnected)err.textContent=message(e,signup);else note(message(e,signup))}
    finally{authBusy=false;submitButton.disabled=form.elements.email.disabled}
  }
  function confirmation(email){
    openDialog('confirm-email','Подтверди почту','<form id="verify" class="stack auth-form" method="post">'+
      '<p class="session-line">Скопируй адрес кнопки подтверждения из письма на '+escape(email)+'.</p>'+
      '<label class="field">Ссылка из письма<input type="url" autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="Вставь ссылку" required></label>'+
      '<p role="alert" class="error"></p><button class="primary" type="submit">Подтвердить</button>'+
      '<small>Если уже нажал ссылку в письме, вернись ко входу и введи пароль.</small>'+
      '<button class="secondary" type="button" data-cloud="login">Ко входу</button></form>');
    el('#verify').onsubmit=async e=>{
      e.preventDefault();
      if(authBusy)return;
      const f=e.currentTarget,button=f.querySelector('[type=submit]'),err=f.querySelector('.error');
      try{
        const url=new URL(f.querySelector('input').value);
        const hash=url.searchParams.get('token');
        if(url.origin!==host||url.pathname!=='/auth/v1/verify'||url.searchParams.get('type')!=='signup'||!hash)throw TypeError();
        authBusy=true;button.disabled=true;err.textContent='';
        const token=await request('/auth/v1/verify',{token_hash:hash,type:'signup'});
        f.reset();
        await signIn(token);
      }catch(e){
        err.textContent=!authBusy?'Нужна ссылка подтверждения из письма Supabase.':
          e.status?'Ссылка истекла или уже использована. Попробуй войти с паролем.':message(e);
      }finally{authBusy=false;button.disabled=false}
    };
  }
  function sessionData(token,login=id()){
    if(!token?.access_token||!token.refresh_token||!uuid(token.user?.id)||!token.user.email)throw Error('session');
    return {login,uid:token.user.id,email:token.user.email,access:token.access_token,refresh:token.refresh_token,
      expires:Date.now()+Number(token.expires_in||3600)*1000};
  }
  async function fetchEntry(s){
    const data=await request('/rest/v1/rpc/podhod_read',{},s.access);
    if(data?.owner!==s.uid||!('entry' in data))throw Error('owner');
    if(data.entry){
      if(!uuid(data.entry.revision))throw Error('revision');
      data.entry.journal=validate(data.entry.journal);
    }
    return data.entry;
  }
  async function signIn(token){
    const next=sessionData(token),entry=await fetchEntry(next);
    loadProfile(next.uid);
    if(!meta&&!legacy){
      store(entry?.journal||state,{uid:next.uid,rev:entry?.revision||null,base:entry?.revision||null});
      if(entry)state=entry.journal;
    }
    localStorage.setItem(authKey,JSON.stringify(next));session=next;
    localStorage.removeItem(verifierKey);
    close();el('#modal').replaceChildren();setStatus('Синхронизация…');
    if(!meta&&legacy){
      conflict={entry,first:true};display(false);choose();return;
    }
    display(true);sync();
  }
  async function fresh(force=false){
    if(!sameSession())throw Error('session');
    session=read(authKey);
    if(!force&&session.expires>Date.now()+60000)return;
    const token=await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh});
    if(!sameSession()||token.user?.id!==session.uid)throw Error('session');
    session=sessionData(token,session.login);
    localStorage.setItem(authKey,JSON.stringify(session));
  }
  function store(data,m){
    localStorage.setItem(key,JSON.stringify({...data,_cloud:m}));
    meta=m;legacy=false;storageIssue=false;
  }
  function save(data){
    try{
      if(!session&&legacy){
        if(read(key)?._cloud)return false;
        localStorage.setItem(key,JSON.stringify(data));return true;
      }
      if(!connected()||!sameSession())return false;
      const before=read(key)?._cloud;
      if(before?.rev!==meta.rev||before?.uid!==meta.uid)return false;
      store(data,{...meta,rev:crypto.randomUUID()});
      setStatus(navigator.onLine?'Синхронизация…':'Без сети. Записано на телефоне.');
      queueMicrotask(sync);return true;
    }catch{
      storageIssue=true;
      saveError('Изменения не сохранены. Освободи место и повтори действие.');
      return false;
    }
  }
  function invalidateDialog(){
    if(!el('#modal').open||['account','auth','settings'].includes(dialogMode))return;
    importCopy=null;
    close();
    el('#modal').replaceChildren();
    note('Дневник обновлён. Открой действие заново.');
  }
  function adopt(entry){
    const data=validate(entry.journal);
    store(data,{uid:session.uid,rev:entry.revision,base:entry.revision});
    if(showing)invalidateDialog();
    state=data;
    if(showing)render();
  }
  function choose(){
    const {entry,first}=conflict;
    const desc=d=>d.history.length+' в истории'+(d.active?', есть активная тренировка':'')+', шаблонов '+d.templates.length;
    openDialog('compare',entry?'Две версии дневника':'Перенести тренировки?',
      '<div class="stack"><div class="panel"><h3>На телефоне</h3><small>'+desc(state)+'</small></div>'+
      '<small class="session-line">Аккаунт '+escape(session.email)+'</small>'+
      (entry?'<div class="panel"><h3>В облаке</h3><small>'+desc(entry.journal)+'</small><br><small>'+escape(when(entry.updated_at))+'</small></div>'+
      '<p class="muted">Выбранная версия заменит другую. Сначала можно скачать обе копии.</p>':
      '<p class="muted">История, шаблоны и текущая тренировка сохранятся в личном аккаунте.</p>')+
      '<button class="primary" data-cloud="local">'+(entry?'Оставить с телефона':'Перенести в облако')+'</button>'+
      (entry?'<button class="secondary" data-cloud="remote">Загрузить из облака</button>':'')+
      action('export','Скачать с телефона','download','secondary wide')+
      (entry?'<button class="secondary" data-cloud="backup">Скачать из облака</button>':'')+
      (first?'<button class="auth-help" data-cloud="logout">Выйти</button>':'')+'</div>');
  }
  function resolveChoice(local,confirmed){
    if(!conflict||!sameSession())return;
    const disk=read(key);
    if(meta ? disk?._cloud?.rev!==meta.rev||disk?._cloud?.uid!==meta.uid : !!disk?._cloud){
      location.reload();return;
    }
    const {entry}=conflict;
    if(entry&&!confirmed){
      openDialog('compare','Заменить дневник?','<div class="stack"><p>'+
        (local?'В облаке останутся только записи с этого телефона.':'На телефоне останутся только записи из облака.')+
        '</p><button class="primary" data-cloud="'+(local?'confirm-local':'confirm-remote')+'">Заменить</button>'+
        '<button class="secondary" data-cloud="account">Назад</button></div>');return;
    }
    if(local)store(state,{uid:session.uid,rev:crypto.randomUUID(),base:entry?.revision||null});
    else adopt(entry);
    conflict=null;close();display(true);sync();
  }
  function reconcile(entry){
    const remote=entry?.revision||null;
    if(remote===meta.rev){
      if(dirty())store(state,{...meta,base:remote});
      return;
    }
    if(!dirty()&&entry){
      if((el('#modal').open&&!['account','settings'].includes(dialogMode))||document.activeElement?.closest('[data-form=set]')){
        setStatus('В облаке новая версия. Заверши ввод и обнови дневник.');return;
      }
      adopt(entry);return;
    }
    conflict={entry,first:false};setStatus('Выбери версию дневника');
    if(!el('#modal').open||['account','settings'].includes(dialogMode))choose();
  }
  async function exchange(){
    await fresh();
    if(!dirty()){
      const entry=await fetchEntry(session);
      if(!sameSession()||leaving||dirty()||read(key)?._cloud?.rev!==meta.rev)return;
      reconcile(entry);
      if(!conflict&&entry?.revision==meta.rev)setStatus('Синхронизировано');
      return;
    }
    const {rev,base}=meta;
    const path='/rest/v1/podhod_journal'+(base?'?revision=eq.'+base:'');
    let result;
    try{
      result=await request(path,{revision:rev,journal:validate(state)},session.access,base?'PATCH':'POST',{Prefer:'return=representation'});
    }catch(e){if(e.status!==409)throw e}
    if(!sameSession()||leaving)return;
    if(result?.[0]?.revision===rev){
      const disk=read(key);
      if(disk?._cloud?.uid!==session.uid||disk._cloud.base!==base)return;
      if(meta.rev!==disk._cloud.rev){invalidateDialog();state=validate(disk);render()}
      store(state,{...disk._cloud,base:rev});
      if(rev!==meta.rev)again=true;
      else setStatus('Синхронизировано');
      return;
    }
    const entry=await fetchEntry(session);
    if(!sameSession()||leaving)return;
    if(meta.rev!==rev||read(key)?._cloud?.rev!==rev){again=true;return;}
    if(entry?.revision===rev){
      if(read(key)?._cloud?.rev!==meta.rev)return;
      store(state,{...meta,base:rev});
      if(dirty())again=true;else setStatus('Синхронизировано');
    }else reconcile(entry);
  }
  function expire(){
    if(sameSession())localStorage.removeItem(authKey);
    session=null;conflict=null;loadProfile();close();el('#modal').replaceChildren();display(false);
    auth(false,'Войди снова. Записи остались на телефоне.');
  }
  async function sync(){
    if(!connected()||leaving||conflict)return;
    if(running){again=true;return}
    clearTimeout(retry);
    if(!navigator.onLine){setStatus(dirty()?'Без сети. Записано на телефоне.':'Без сети');return}
    running=true;setStatus('Синхронизация…');
    try{
      await locked(async()=>{
        if(!sameSession()||leaving)return;
        if(read(key)?._cloud?.rev!==meta.rev)return;
        try{await exchange()}catch(e){
          if(e.status!==401)throw e;
          await fresh(true);await exchange();
        }
      });
    }catch(e){
      if(!session||leaving)return;
      if(e.status===403){setStatus('Облако отклонило запрос. Записи остались на телефоне.');return;}
      if(e.status===401||['refresh_token_not_found','refresh_token_already_used','session_not_found'].includes(e.code)){
        expire();return;
      }
      setStatus(dirty()?'Пока только на телефоне. Повторим позже.':'Не удалось обновить дневник');
      retry=setTimeout(sync,30000);
    }finally{
      running=false;
      if(again){again=false;queueMicrotask(sync)}
    }
  }
  async function logout(){
    if(leaving)return;
    leaving=true;
    try{
      await locked(async()=>{
        if(!sameSession())return;
        try{await fresh();await request('/auth/v1/logout?scope=local',null,session.access)}
        catch{note('Выход на этом устройстве. Сервер недоступен.')}
        if(sameSession())localStorage.removeItem(authKey);
      });
    }finally{
      localStorage.removeItem(verifierKey);
      session=null;conflict=null;leaving=false;loadProfile();
      close();el('#modal').replaceChildren();display(false);
    }
  }
  async function click(a){
    if(authBusy||leaving)return;
    if(a==='later'&&legacy&&!session){close();display(true);return}
    if(a==='login'||a==='signup'){
      if(session)return account();
      return auth(a==='signup','',el('#auth')?.elements.email.value||'');
    }
    if(a==='account')return account();
    if(a==='sync')return sync();
    if(a==='logout')return logout();
    if(a==='backup'&&conflict?.entry){
      const url=URL.createObjectURL(new Blob([JSON.stringify(conflict.entry.journal,null,2)],{type:'application/json'}));
      const link=document.createElement('a');link.href=url;link.download='podhod-cloud-'+dateKey(new Date())+'.json';
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    }
    if(['local','remote','confirm-local','confirm-remote'].includes(a))resolveChoice(a.endsWith('local'),a.startsWith('confirm-'));
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest('button[data-cloud]');
    if(button)click(button.dataset.cloud).catch(()=>note('Не удалось выполнить действие. Проверь подключение и память телефона.'));
  });
  el('#modal').addEventListener('close',()=>{
    if(conflict?.first&&!el('#modal').open&&!leaving)choose();
  });
  window.addEventListener('storage',e=>{
    if(e.key===null||e.key===authKey&&read(authKey)?.login!==session?.login){location.reload();return}
    if(e.key!==key)return;
    const disk=read(key);
    if(!disk||!connected()||disk._cloud?.uid!==session.uid){location.reload();return}
    const changed=disk._cloud.rev!==meta.rev;
    meta=disk._cloud;
    if(changed){
      invalidateDialog();state=validate(disk);conflict=null;render();
    }
    setStatus(dirty()?'На телефоне':'Синхронизировано');
  });
  window.addEventListener('online',sync);
  window.addEventListener('offline',()=>setStatus(connected()?'Без сети':'Только на телефоне'));
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'){
      if(session&&!sameSession()){location.reload();return}
      sync();
    }
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  async function start(){
    if(storageIssue)throw Error('storage');
    session=read(authKey);
    loadProfile(session?.uid);
    const url=new URL(location.href),code=url.searchParams.get('code');
    if(code||url.hash.includes('access_token=')||url.hash.includes('error=')){
      history.replaceState(null,'',url.pathname);
      const verifier=localStorage.getItem(verifierKey);
      if(!session&&code&&verifier){
        try{
          await signIn(await request('/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:verifier}));
          return;
        }catch{note('Войди с почтой и паролем.')}
      }
    }
    if(connected()){
      display(true);sync();return;
    }
    display(false);
    if(session){
      try{await signIn(await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh}));return}
      catch{session=null;localStorage.removeItem(authKey)}
    }
    if(!legacy)auth();else setStatus('Только на телефоне');
  }
  const beforeImportKey=()=>originalKey+'.before-import.'+(session?.uid||'local');
  function saveBeforeImport(data){
    if(session&&(!connected()||!sameSession())){saveError('Обнови дневник перед импортом.');return false;}
    try {
      localStorage.setItem(beforeImportKey(),JSON.stringify(validate(data)));
      return true;
    }catch{
      saveError('Нет места для копии. Импорт остановлен.');
      return false;
    }
  }
  function importBackupAction(){
    try {
      if(localStorage.getItem(beforeImportKey()))return action('before-import','Копия до импорта','download','secondary wide');
    }catch{}
    return '';
  }
  function downloadBeforeImport(){
    if(session&&!sameSession())return;
    const json=localStorage.getItem(beforeImportKey());
    if(!json)return;
    const name='trenya-before-import-'+dateKey(new Date())+'.json';
    if(window.PodhodNative){window.PodhodNative.saveBackup(name,json);return;}
    const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;link.download=name;
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  return {start,save,visible:()=>showing,settings,connected,saveBeforeImport,importBackupAction,downloadBeforeImport};
})();
Cloud.start().catch(()=>{
  el('#screen').innerHTML='<div class="panel stack"><h2>Память недоступна</h2><p>Проверь доступ к памяти браузера. Не удаляй данные сайта.</p></div>';
});
