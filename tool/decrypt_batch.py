import base64,json,subprocess,sys,time
from pathlib import Path
import pikepdf,requests,websocket
R=Path(__file__).parent;E=R/'KXReader/KXReader.exe';P=9333;C=2<<20
def sh(a,**k):return subprocess.run(['cmd','/c',*a],capture_output=True,text=True,encoding='utf8',errors='replace',**k)
def kill():sh(['taskkill','/F','/IM','KXReader.exe'])
class D:
 def __init__(s):
  t=[x for x in requests.get(f'http://127.0.0.1:{P}/json/list',timeout=3).json() if x['type']=='page'][0]
  s.w=websocket.create_connection(t['webSocketDebuggerUrl'],timeout=120,suppress_origin=True);s.i=0;s.c('Runtime.enable')
 def c(s,m,**p):
  s.i+=1;s.w.send(json.dumps({'id':s.i,'method':m,'params':p}))
  while 1:
   r=json.loads(s.w.recv())
   if r.get('id')==s.i:return r.get('result',{})
 def e(s,x):
  r=s.c('Runtime.evaluate',expression=x,returnByValue=True,awaitPromise=True)
  if 'exceptionDetails' in r:raise Exception(str(r['exceptionDetails'])[:300])
  return r['result'].get('value')
W='document.querySelectorAll("iframe")[1].contentWindow'
def open_(p):
 kill();time.sleep(2);subprocess.Popen([str(E),f'--remote-debugging-port={P}',str(p),'--window-position=-32000,-32000','--remote-allow-origins=*'],cwd=R)
 for _ in range(45):
  time.sleep(2)
  try:d=D()
  except:continue
  try:
   n=d.e(f'(async()=>{{const W={W};const x=W&&W.pdfui?await W.pdfui.getCurrentPDFDoc():null;return x?x.getPageCount():0}})()')
   if n and n>1:return d
  except:pass
  d.w.close()
 raise Exception('open timeout')
def dump(d,o):
 h=json.loads(d.e(f'(async()=>{{const W={W};const x=await W.pdfui.getCurrentPDFDoc(),a=[];await x.getStream(e=>a.push(e.arrayBuffer),{{p:994}});const h=new TextDecoder().decode(a[0]);W.__b=new Blob(a.slice(1));return h}})()'));n=h['len']
 with open(o,'wb') as f:
  for i in range(0,n,C):f.write(base64.b64decode(d.e(f'(async()=>{{const b=new Uint8Array(await {W}.__b.slice({i},{min(i+C,n)}).arrayBuffer());let s="";for(let j=0;j<b.length;j+=32768)s+=String.fromCharCode.apply(null,b.subarray(j,j+32768));return btoa(s)}})()')))
 return n
def qp(*a):return sh([str(R/'bin/qpdf/qpdf.exe'),*a])
def fin(t,f,title):
 z=t.with_name(t.stem+'_c.pdf');r=qp('--recompress-flate','--compression-level=9','--object-streams=generate','--compress-streams=y',str(t),str(z))
 if r.returncode:raise Exception(r.stderr[:200])
 with pikepdf.open(z) as x:
  with x.open_metadata() as m:m['dc:title']=title
  x.save(f)
 z.unlink()
def ver(f):
 i=sh([str(R/'bin/poppler/pdfinfo.exe'),str(f)]).stdout
 n=int(next((l.split(':')[1] for l in i.splitlines() if l.startswith('Pages:')),0))
 x=sh([str(R/'bin/poppler/pdftotext.exe'),'-f','5','-l','5',str(f),'-']).stdout
 if n<2 or any(l.startswith('Encrypted:') and 'no' not in l for l in i.splitlines()) or len(x.strip())<20:raise Exception(f'verify pages={n}')
 return n
def main():
 a=sys.argv[1:];force='--force' in a;a=[x for x in a if x[0]!='-']
 if '--pack' in sys.argv:kill();time.sleep(2);r=subprocess.run(['npx','--no-install','asar','pack',str(R/'edit'),str(R/'KXReader/resources/app.asar')],cwd=R);assert r.returncode==0
 bad=0
 for p in map(Path,a):
  f=p.with_name(p.stem+'_decrypted.pdf')
  if f.exists() and not force:print('skip',f.name);continue
  t=R/f'.tmp_{p.stem}.pdf';d=None;print('work',p.name)
  try:
   d=open_(p);n=dump(d,t);print(' dump',n);d.w.close();d=None;fin(t,f,p.stem);print(' done',f.name,ver(f),'pages');t.unlink()
  except Exception as e:print(' FAIL',e);bad+=1
  finally:
   if d:d.w.close()
 kill();print('fail',bad);return 1 if bad else 0
if __name__=="__main__":sys.exit(main())
