/* Micrófono en los campos de texto: apretás 🎤, hablás y se escribe solo. Revisás antes de enviar. */
(function(){
var SR=window.SpeechRecognition||window.webkitSpeechRecognition,ACT=null,ST=document.createElement('style');
ST.textContent='.nxmic{display:inline-flex;align-items:center;justify-content:center;gap:6px;margin:4px 0 0;padding:6px 12px;border:1px solid var(--line,#ccc);border-radius:999px;background:var(--card,#fff);color:var(--ink,#222);font:600 13px/1 inherit;cursor:pointer}.nxmic.on{background:#d9605a;color:#fff;border-color:#d9605a}.nxmic svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}';
document.head.appendChild(ST);
var IC='<svg viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
function sirve(e){
  if(e.dataset.mic||e.readOnly||e.disabled)return false;
  if(e.tagName==='TEXTAREA')return true;
  if(e.tagName!=='INPUT')return false;
  var t=(e.getAttribute('type')||'text').toLowerCase();if(t!=='text'&&t!=='')return false;
  var ml=+e.getAttribute('maxlength')||0;
  return ml>=100||/^(p-que|p-tar|n-tit|n-tar|p-desc|n-desc)$/.test(e.id||'');
}
function poner(){
  var L=document.querySelectorAll('textarea,input');
  for(var i=0;i<L.length;i++){var e=L[i];if(!sirve(e))continue;e.dataset.mic='1';
    var b=document.createElement('button');b.type='button';b.className='nxmic';b.innerHTML=IC+'Hablar';b.setAttribute('aria-label','Hablar para escribir');
    e.insertAdjacentElement('afterend',b)}
}
var T=0;function pronto(){if(T)return;T=requestAnimationFrame(function(){T=0;try{poner()}catch(x){}})}
new MutationObserver(pronto).observe(document.documentElement,{childList:true,subtree:true});pronto();
function aviso(t){try{if(window.toast){window.toast(t);return}}catch(x){}alert(t)}
function parar(){if(ACT){try{ACT.rec.stop()}catch(x){}ACT.b.classList.remove('on');ACT=null}}
document.addEventListener('click',function(ev){
  var b=ev.target.closest&&ev.target.closest('.nxmic');if(!b)return;ev.preventDefault();ev.stopPropagation();
  var e=b.previousElementSibling;if(!e)return;
  if(ACT&&ACT.b===b){parar();return}parar();
  if(!SR){aviso('Para hablar, usá el micrófono del teclado de tu aparato');try{e.focus()}catch(x){}return}
  var rec=new SR();rec.lang='es-AR';rec.interimResults=false;rec.continuous=true;
  rec.onresult=function(r){var t='';for(var i=r.resultIndex;i<r.results.length;i++)if(r.results[i].isFinal)t+=r.results[i][0].transcript+' ';t=t.trim();if(!t)return;
    var v=e.value||'';e.value=(v&&!/\s$/.test(v)?v+' ':v)+t;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};
  rec.onend=function(){if(ACT&&ACT.rec===rec){b.classList.remove('on');ACT=null}};
  rec.onerror=function(){if(ACT&&ACT.rec===rec){b.classList.remove('on');ACT=null}};
  try{rec.start();ACT={rec:rec,b:b};b.classList.add('on')}catch(x){aviso('No se pudo usar el micrófono')}
},true);
})();
