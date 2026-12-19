import numpy as np, cv2, json
from scipy.interpolate import CubicSpline
REF=2212
def resample(pts,n):
    pts=np.array(pts,float);d=np.r_[0,np.cumsum(np.hypot(*np.diff(pts,axis=0).T))];d/=d[-1]
    cs=CubicSpline(d,pts,bc_type='natural');t=np.linspace(0,1,n);return cs(t)
def path_between(c,a,b):
    ia=np.argmin(np.hypot(*(c-a).T));ib=np.argmin(np.hypot(*(c-b).T));n=len(c)
    fw=[(ia+k)%n for k in range(((ib-ia)%n)+1)];bw=[(ia-k)%n for k in range(((ia-ib)%n)+1)]
    p=fw if len(fw)<len(bw) else bw
    return c[p]
def build(name,left,right,n=17):
    L=resample(left,n);R=resample(right,n)
    return L,R
def save(name,L,R,asp,extra=None):
    rows=[[[round(float(x)*REF/2400,1),round(float(y)*REF/2400,1)] for x,y in (l,r)] for l,r in zip(L,R)]
    # v param = average cumulative arclength fraction
    def cum(P): d=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))];return d/d[-1]
    v=((cum(L)+cum(R))/2).round(4).tolist()
    json.dump({'mesh':rows,'meshv':v,'q':[rows[0][0],rows[0][1],rows[-1][1],rows[-1][0]]},open(f'{name}_mesh.json','w'))
    return rows,v
def overlay(name,L,R,out):
    im=cv2.imread(f'{name}_up.png')
    for l,r in zip(L,R): cv2.line(im,tuple(np.round(l).astype(int)),tuple(np.round(r).astype(int)),(0,0,255),2)
    cv2.polylines(im,[np.round(L).astype(np.int32)],False,(0,200,0),3);cv2.polylines(im,[np.round(R).astype(np.int32)],False,(255,0,0),3)
    cv2.imwrite(out,cv2.resize(im,(1200,int(im.shape[0]/2))))
