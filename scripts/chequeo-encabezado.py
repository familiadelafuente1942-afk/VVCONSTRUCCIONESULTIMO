# Chequeo del encabezado de NEXO 2 (logo, píldora de rol, círculo, menú con Salir y Modo, render del Inicio).
# Uso: python3 scripts/chequeo-encabezado.py   (HDR_URL=https://nexoentorno.vercel.app/nexo2.html para producción)
# Sirve public/ del repo en el puerto 8777. Capturas en /tmp/hdr_<rol>_<ancho>.png. Exit 1 si algo falla.
import subprocess,time,sys,os
from playwright.sync_api import sync_playwright
RAIZ=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','public')
os.chdir(RAIZ)
URL=os.environ.get('HDR_URL','http://localhost:8777/nexo2.html')
srv=None if 'HDR_URL' in os.environ else subprocess.Popen(['python3','-m','http.server','8777'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
# El nombre del panel va grande y centrado (pedido #87): el cliente es «Propietario».
ROLES=(('dir','Dirección',"login('dir')",True),
       ('jefe','Jefatura',"S.mias=[OBRAS[0].id];login('jefe')",True),
       ('est','Estudio',"S.cons='Belfast';try{S.cons=CONSTRUCTORAS[0].id}catch(e){};login('est')",False),
       ('est','Estudio',"S.cons='Delta';login('est')",False),
       ('aud','Auditoría',"login('aud')",False),
       ('cli','Propietario',"S.cobra=OBRAS[0].id;login('cli')",False))
bad=[]
try:
  with sync_playwright() as p:
    b=p.chromium.launch()
    for role,nom,js,hero in ROLES:
      for w,h,tema in ((1300,850,'claro'),(390,800,'oscuro'),(360,740,'claro')):
        pg=b.new_page(viewport={'width':w,'height':h}); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.route('**/api/**',lambda r:r.fulfill(status=200,content_type='application/json',body='{"ok":false}'))
        pg.add_init_script("localStorage.setItem('nexo2_sync_t_nexo2_obras_cfg','1');localStorage.setItem('nexo2_dirauth','ABC123');document.cookie='nexo2_adm=ABC123;path=/'")
        pg.goto(URL); pg.wait_for_timeout(2200)
        try: pg.evaluate(js)
        except Exception as ex: errs.append('login: '+str(ex)[:60])
        pg.wait_for_timeout(1500)
        pg.evaluate("t=>{try{window.__tema(t)}catch(e){}}",'claro' if tema=='claro' else 'oscuro'); pg.wait_for_timeout(500)
        r=pg.evaluate("""()=>{const q=s=>document.querySelector(s);const vis=e=>{if(!e)return false;const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&b.right>0&&b.left<innerWidth};
          const pl=q('header.top .nx-pill'),ci=q('.car-img');
          const tt=pl?pl.getBoundingClientRect():null,mk=q('header.top .brand > span:first-child'),mr=mk?mk.getBoundingClientRect().right:0;
          return{pl_l:tt?Math.round(tt.left):0,mk_r:Math.round(mr),cen:tt?Math.abs((tt.left+tt.right)/2-innerWidth/2):99,logo:vis(q('header.top img'))||vis(q('header.top #brand-icon')),pill:vis(pl),pillT:pl?pl.textContent.trim():'',av:vis(q('.nx-av')),avSvg:!!q('.nx-av svg'),avTxt:(q('.nx-av')?q('.nx-av').textContent.trim():''),avW:q('.nx-av')?Math.round(q('.nx-av').getBoundingClientRect().width):0,iaCorta:(()=>{const t=q('#iarow .iarow-t');return t?t.scrollWidth>t.clientWidth+1:false})(),car:ci?Math.round(ci.getBoundingClientRect().height):-1,
                 tema:document.documentElement.getAttribute('data-tema')}}""")
        pg.click('.nx-av'); pg.wait_for_timeout(300)
        m=pg.evaluate("()=>{const d=document.getElementById('nx-dd');return d?d.innerText:''}")
        pg.screenshot(path='/tmp/hdr_%s_%d.png'%(role,w))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        cerro=pg.evaluate("()=>!document.getElementById('nx-dd')")
        f=[]
        if not r['logo']: f.append('falta logo')
        if not r['pill']: f.append('falta píldora de rol')
        elif r['pillT'] not in (nom,): f.append('píldora «%s» (esperaba %s)'%(r['pillT'],nom))
        if not r['av']: f.append('falta círculo')
        if not r['avSvg'] or r['avTxt']: f.append('el círculo debe ser un engranaje sin letra')
        if r['avW']<32: f.append('círculo chico (%s px)'%r['avW'])
        if r['iaCorta']: f.append('barra de IA con el texto cortado')
        if r['pl_l']<=r['mk_r']: f.append('el título se pisa con la marca (%s <= %s)'%(r['pl_l'],r['mk_r']))
        if r['cen']>2: f.append('título no centrado (%.1f px)'%r['cen'])
        if 'Salir' not in m: f.append('menú sin Salir')
        if 'Modo claro u oscuro' not in m: f.append('menú sin Modo claro u oscuro')
        if not cerro: f.append('menú no cierra')
        if hero:
            mn=250 if w>800 else 130
            if r['car']<mn: f.append('render finito (%s px, mín %s)'%(r['car'],mn))
        if errs: f.append('errores JS: '+errs[0][:80])
        print(role,w,tema,'OK' if not f else 'FALLA '+'; '.join(f),r)
        if f: bad.append('%s %d'%(role,w))
        pg.close()
    b.close()
finally:
  srv and srv.terminate()
print('ENCABEZADO OK' if not bad else 'ENCABEZADO ROTO en: '+', '.join(bad)); sys.exit(1 if bad else 0)
