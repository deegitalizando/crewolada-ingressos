import wave, json, numpy as np
w=wave.open('clean.wav');sr=w.getframerate();x=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).astype(np.float32)/32768
K=[('K1',.70,2.70,0),('K2',2.95,4.12,.16),('K3',4.80,6.72,.22),('K4a',7.05,7.88,.25),('K4b',7.92,8.78,.14),('K5',9.33,10.12,.14),
   ('K6',11.22,12.52,.55),('K7',13.07,15.09,.35),('K8',16.05,18.43,.45),('K9',18.90,19.88,.35),('K10',20.37,21.60,.22),('K11',22.17,26.50,.3),
   ('K12',27.42,30.13,.45),('K13',30.33,32.09,.4),('K14',32.50,36.26,.35),('K15',39.45,42.23,.5),('K16',42.58,45.14,.45),('K17',45.39,50.68,.45),
   ('K18',51.23,54.55,.45),('K19',55.06,56.16,.3)]
out=[];t=0.0;tl={}
f=int(.012*sr)
for name,a,b,gap in K:
    if gap: out.append(np.zeros(int(gap*sr),np.float32)); t+=gap
    s=x[int(a*sr):int(b*sr)].copy(); s[:f]*=np.linspace(0,1,f); s[-f:]*=np.linspace(1,0,f)
    tl[name]=[round(t,3),round(t+len(s)/sr,3),a]; out.append(s); t+=len(s)/sr
out.append(np.zeros(int(1.6*sr),np.float32))
y=np.concatenate(out)
wave_out=wave.open('voice_edit.wav','w');wave_out.setnchannels(1);wave_out.setsampwidth(2);wave_out.setframerate(sr)
wave_out.writeframes((np.clip(y,-1,1)*32767).astype(np.int16).tobytes());wave_out.close()
json.dump({'total':round(len(y)/sr,3),'k':tl},open('timeline.json','w'),indent=0)
print('total',len(y)/sr)
# --- SFX bed (synthesized) ---
rng=np.random.default_rng(7);N=len(y);fx=np.zeros(N,np.float32)
def impact(t0,g=.9):
    n=int(.9*sr);tt=np.arange(n)/sr;fr=58*np.exp(-tt*2.2)+34;ph=2*np.pi*np.cumsum(fr)/sr
    s=np.sin(ph)*np.exp(-tt*4.5)*g; c=rng.standard_normal(int(.03*sr))*np.exp(-np.arange(int(.03*sr))/sr*120)*.25
    s[:len(c)]+=c; i=int(t0*sr); fx[i:i+n]+=s[:max(0,min(n,N-i))]
def whoosh(t_hit,dur=.45,g=.22):
    n=int(dur*sr);nz=rng.standard_normal(n).astype(np.float32);env=(np.linspace(0,1,n)**2.5)
    # crude low-pass sweep via moving average of decreasing width
    out=np.zeros(n,np.float32);
    for k in range(0,n,512):
        wdt=int(40-35*k/n)+1; seg=nz[max(0,k-wdt):k+512]; out[k:k+512]=np.convolve(seg,np.ones(wdt)/wdt,'same')[-len(out[k:k+512]):]
    s=out*env*g*3; i=int((t_hit-dur)*sr); fx[max(0,i):i+n]+=s[max(0,-i):][:len(fx[max(0,i):i+n])]
k=tl
for name,g in [('K1',1.0),('K4a',.8),('K4b',.8),('K5',.95),('K13',.7),('K17',.85)]: impact(max(0,k[name][0]-.01),g)
for name in ['K6','K8','K15','K16','K18']: whoosh(k[name][0]-.02)
wv=wave.open('sfx.wav','w');wv.setnchannels(1);wv.setsampwidth(2);wv.setframerate(sr);wv.writeframes((np.clip(fx,-1,1)*32767).astype(np.int16).tobytes());wv.close()
