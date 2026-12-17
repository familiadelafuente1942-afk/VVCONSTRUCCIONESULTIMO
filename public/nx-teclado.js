/* nx-teclado.js · pedido #79. Con el teclado abierto, las hojas y el campo enfocado quedan a la vista.
   Publica --kb (alto del teclado), --vvh y --vvt (alto y borde superior de lo visible). Sin teclado (kb=0) no cambia nada. Sin dependencias. */
(function(){
  if(window.__nxTeclado)return;window.__nxTeclado=1;
  var d=document,root=d.documentElement,vv=window.visualViewport,kbPrev=0;
  var st=d.createElement('style');
  st.textContent='.nx-kb .scrim,.nx-kb .nxm-ov,.nx-kb #ctsh{top:var(--vvt,0px);bottom:var(--kb,0px);height:auto}'
    +'.nx-kb .scrim .sheet{max-height:min(88vh,calc(100% - 8px))}'
    +'.nx-kb #ctsh .ctsh-hoja{max-height:calc(100% - 8px);overflow-y:auto}';
  (d.head||root).appendChild(st);
  var TXT='input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]):not([type=submit]):not([type=range]):not([type=color]),textarea,select,[contenteditable=true]';
  function medir(){
    var h=window.innerHeight,top=0,kb=0;
    if(vv){top=Math.max(0,Math.round(vv.offsetTop));kb=Math.max(0,Math.round(h-vv.height-vv.offsetTop));h=Math.round(vv.height)}
    if(kb<80){kb=0;top=0}
    root.style.setProperty('--kb',kb+'px');root.style.setProperty('--vvt',top+'px');root.style.setProperty('--vvh',h+'px');
    root.classList.toggle('nx-kb',kb>0);
    return kb;
  }
  /* solo con teclado abierto y si el campo no se ve entero en la zona visible */
  function acomodar(){
    if(!kbPrev)return;
    var e=d.activeElement;if(!e||!e.matches||!e.matches(TXT))return;
    var r=e.getBoundingClientRect(),top=vv?vv.offsetTop:0,h=vv?vv.height:window.innerHeight;
    if(r.top>=top&&r.bottom<=top+h)return;
    try{e.scrollIntoView({block:'center',inline:'nearest'})}catch(x){try{e.scrollIntoView(false)}catch(y){}}
  }
  var tm=0;
  function luego(ms){clearTimeout(tm);tm=setTimeout(acomodar,ms)}
  function cambio(){var k=medir();if(k!==kbPrev){kbPrev=k;if(k)luego(90)}}
  kbPrev=medir();
  if(vv){vv.addEventListener('resize',cambio);vv.addEventListener('scroll',medir)}
  window.addEventListener('resize',cambio);
  window.addEventListener('orientationchange',function(){setTimeout(cambio,300)});
  d.addEventListener('focusin',function(e){if(e.target.matches&&e.target.matches(TXT)){kbPrev=medir();if(kbPrev){luego(90);setTimeout(acomodar,350)}}});
  d.addEventListener('focusout',function(){setTimeout(function(){kbPrev=medir()},200)});
})();
