/* nx-teclado.js · pedido #79. Con el teclado abierto, las hojas y el campo enfocado quedan a la vista.
   Publica --kb (alto del teclado), --vvh y --vvt (alto y borde superior de lo visible) y acomoda el campo. Sin dependencias. */
(function(){
  if(window.__nxTeclado)return;window.__nxTeclado=1;
  var d=document,root=d.documentElement,vv=window.visualViewport;
  var st=d.createElement('style');
  st.textContent='.scrim,.nxm-ov,#ctsh{top:var(--vvt,0px)!important;bottom:var(--kb,0px)!important;height:auto!important}'
    +'.scrim .sheet{max-height:min(88vh,calc(100% - 8px))!important}'
    +'#ctsh .ctsh-hoja{max-height:calc(100% - 8px);overflow-y:auto}';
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
  var tm=0;
  function acomodar(){
    var a=d.activeElement;if(!a||!a.matches||!a.matches(TXT))return;
    clearTimeout(tm);
    tm=setTimeout(function(){var e=d.activeElement;if(!e||!e.matches||!e.matches(TXT))return;try{e.scrollIntoView({block:'center',inline:'nearest'})}catch(x){try{e.scrollIntoView(false)}catch(y){}}},90);
  }
  function cambio(){medir();acomodar()}
  medir();
  if(vv){vv.addEventListener('resize',cambio);vv.addEventListener('scroll',cambio)}
  window.addEventListener('resize',cambio);
  window.addEventListener('orientationchange',function(){setTimeout(cambio,300)});
  d.addEventListener('focusin',function(e){if(e.target.matches&&e.target.matches(TXT)){medir();acomodar();setTimeout(acomodar,350)}});
  d.addEventListener('focusout',function(){setTimeout(medir,200)});
})();
