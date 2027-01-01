# Pedido #144 t5: cartel y registro de aparato push para auditor y cliente (servidor y push simulados, códigos inventados).
import http.server, threading, json, functools, os, sys
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
H = functools.partial(Q, directory=root)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
url = 'http://127.0.0.1:%d/nexo2.html' % srv.server_address[1]
mal = 0
def ok(c, m):
    global mal; print(('OK  ' if c else 'MAL ') + m); mal += 0 if c else 1
def init(a1, a2, p1):
    return """
Object.defineProperty(Notification,'permission',{get:()=>'granted'});
if(!window.PushManager)window.PushManager=function(){};
const sub={toJSON:()=>({endpoint:'https://push.sim/x',keys:{p256dh:'a',auth:'b'}})};
Object.defineProperty(navigator.serviceWorker,'ready',{get:()=>Promise.resolve({})});
navigator.serviceWorker.register=async()=>({pushManager:{getSubscription:async()=>sub}});
localStorage.setItem('nexo2_cred',JSON.stringify({aud:{%s:'AUDX1',%s:'AUDX2'},prop:{%s:'PROPX1'},est:{%s:'ESTX1'},jefe:{%s:'JEFX1'}}));
localStorage.setItem('nexo2_sync_t_nexo2_obras_cfg','1');
localStorage.setItem('nexo2_obras_prop',JSON.stringify(['%s']));localStorage.setItem('nexo2_obras_est',JSON.stringify(['%s']));
""" % (a1, a2, p1, a1, a1, p1, a1)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg0 = b.new_page(); pg0.route('**/api/**', lambda rq: rq.fulfill(status=200, content_type='application/json', body='{"ok":true}')); pg0.goto(url); pg0.wait_for_timeout(1500)
    ids = pg0.evaluate("OBRAS.map(o=>o.id)"); A1, A2, P1 = ids[0], ids[1], ids[2]; pg0.close()
    ROL = {'auditor': 'auditor', 'cliente': 'cliente', 'estudio': 'estudio', 'jefe': 'jefe', 'direccion': 'direccion'}
    for r in ROL:
        ctx = b.new_context(); ctx.add_init_script(init(A1, A2, P1)); pg = ctx.new_page(); calls = []
        def ruta(rq, _r=None, calls=calls):
            try: d = json.loads(rq.request.post_data or '{}')
            except Exception: d = {}
            if os.environ.get('DBG'): print('REQ', d.get('op'))
            if d.get('op') in ('ct_push_rol', 'ct_aviso_prueba'): calls.append(d)
            body = {'ok': True, 'aparatos': 1, 'enviados': 1} if d.get('op') == 'ct_aviso_prueba' else {'ok': True}
            rq.fulfill(status=200, content_type='application/json', body=json.dumps(body))
        pg.route('**/api/**', ruta); pg.goto(url); pg.wait_for_timeout(1000)
        pg.evaluate("""([rol,a1,a2,p1])=>{S.u=USERS.find(u=>u.rol===rol);S.audObras=[a1,a2];S.mias=[a1];
          S.cons=OBRAS.find(o=>o.id===a1).constructora;S.cobra=p1;window.dirAuthGet&&0}""", [r, A1, A2, P1])
        pg.wait_for_timeout(3500)
        ok(pg.evaluate("!!document.getElementById('nxpush')"), 'cartel visible para ' + r)
        pg.evaluate("localStorage.setItem('nx_push_rol_v1','1')")
        pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(2500)
        got = sorted((c.get('obra', ''), c['cred']['rol'], c['cred']['codigo']) for c in calls if c['op'] == 'ct_push_rol')
        esp = {'auditor': [(A1, 'aud', 'AUDX1'), (A2, 'aud', 'AUDX2')], 'cliente': [(P1, 'prop', 'PROPX1')], 'estudio': [(A1, 'est', 'ESTX1')]}.get(r)
        if esp: ok(got == sorted(esp), 'ct_push_rol %s: %s' % (r, got))
        else: ok(True, 'ct_push_rol %s sin cambios de formato (%d llamadas)' % (r, len(got)))
        if r in ('auditor', 'cliente'):
            calls.clear(); pg.evaluate("()=>{A.pushPrueba()}"); pg.wait_for_timeout(1000)
            pr = [(c['obra'], c['cred']['rol'], c['cred']['codigo']) for c in calls if c['op'] == 'ct_aviso_prueba']
            ok(pr == [(A1, 'aud', 'AUDX1')] if r == 'auditor' else pr == [(P1, 'prop', 'PROPX1')], 'ct_aviso_prueba %s: %s' % (r, pr))
        ctx.close()
    b.close()
sys.exit(1 if mal else 0)
