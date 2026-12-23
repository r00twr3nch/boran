"""Üretilen sesleri ölçer: seviye, kırpılma, döngü dikişi ve ezgi çalgılarının perdesi."""
import subprocess, sys, json, numpy as np, os
SR=44100; D='public/audio/'
def load(n):
    r=subprocess.run(['ffmpeg','-loglevel','error','-i',D+n+'.mp3','-f','f32le','-ac','1','-ar',str(SR),'-'],capture_output=True).stdout
    return np.frombuffer(r,np.float32)
exp=json.loads(subprocess.run(['node','--input-type=module','-e',"import {notes,KAVAL,MEY,EZGI,hz,LOOP} from './tools/audio/ezgi.mjs'; const f=(b,o)=>notes(b).map(n=>[n.t,n.d,hz(n.deg,o)]); console.log(JSON.stringify({baglama:f(EZGI,0),kaval:f(KAVAL,1),mey:f(MEY,-1),koro:f(EZGI,-1),LOOP}))"],capture_output=True,text=True).stdout)
L=exp.pop('LOOP'); bad=0
for n in ['dem','erbane','baglama','kaval','mey','koro','kovala','firtina']:
    x=load(n); rms=20*np.log10(np.sqrt((x**2).mean())); pk=np.abs(x).max(); off=int(0.25*SR); N=int(L*SR)
    # dikiş: dolgulu bölgeler birbirinin aynı olmalı
    best=min(range(0,3000),key=lambda k: np.abs(x[k:k+2000]-x[k+N:k+N+2000]).mean() if k+N+2000<len(x) else 9) if n in('dem','kaval') else 0
    a,b=x[4000:9000],x[4000+N:9000+N]; seam=np.corrcoef(a,b)[0,1]
    msg=''
    if n in exp:
        ok=tot=0; es=[]
        # kod çözücü gecikmesi ~1105 örnek
        for t,d,f in exp[n]:
            if d<0.55: continue
            s=int((t+d*0.3)*SR)+off+1105; w=x[s:s+8192]*np.hanning(8192)
            if len(w)<8192: continue
            S=np.abs(np.fft.rfft(w,65536)); fr=np.fft.rfftfreq(65536,1/SR)
            # harmonik toplam: beklenen perde çevresinde en iyi sapma
            c=np.arange(-300,301,5); sc=[sum(np.interp(f*2**(k/1200)*h,fr,S)/h for h in range(1,6)) for k in c]
            e=c[int(np.argmax(sc))]; es.append(e); tot+=1; ok+=abs(e)<=30
        msg=f'perde {ok}/{tot} doğru, ort sapma {np.mean(es):+.0f} sent'; bad+= ok/tot<0.8
    print(f'{n:9s} {len(x)/SR:6.2f}s rms {rms:6.1f} dB tepe {pk:.2f} dikiş r={seam:.3f} {msg}')
    bad+= seam<0.93
sys.exit(int(bad>0))
