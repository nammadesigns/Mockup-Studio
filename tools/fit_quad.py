import cv2, numpy as np, json, sys
REF=2212
def line_fit(pts):
    vx,vy,x0,y0=cv2.fitLine(pts.astype(np.float32),cv2.DIST_HUBER,0,0.01,0.01).ravel()
    return np.array([x0,y0]),np.array([vx,vy])
def inter(l1,l2):
    p1,d1=l1;p2,d2=l2
    A=np.array([[d1[0],-d2[0]],[d1[1],-d2[1]]]);t=np.linalg.solve(A,p2-p1)
    return p1+t[0]*d1
def white_mask(g,seed,thr):
    m=(g>=thr).astype(np.uint8)
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
    n,lab=cv2.connectedComponents(m)
    l=lab[seed[1],seed[0]]
    assert l>0,'seed not in mask'
    return (lab==l).astype(np.uint8)
def fit_quad(mask,rough,manual=None,band=7,trim=.14):
    """rough: 4 approx corners TL,TR,BR,BL (2400 space). manual: {edge_index:(pA,pB)} override edges (0=top,1=right,2=bottom,3=left)"""
    cs,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
    c=max(cs,key=cv2.contourArea).reshape(-1,2).astype(np.float64)
    rough=np.array(rough,float);lines=[]
    for i in range(4):
        a,b=rough[i],rough[(i+1)%4]
        if manual and i in manual:
            a,b=np.array(manual[i][0],float),np.array(manual[i][1],float)
            lines.append((a,(b-a)/np.linalg.norm(b-a)));continue
        d=(b-a);L=np.linalg.norm(d);u=d/L;nrm=np.array([-u[1],u[0]])
        t=(c-a)@u;dist=np.abs((c-a)@nrm)
        sel=(dist<band*3)&(t>trim*L)&(t<(1-trim)*L)
        p=c[sel]
        # iterate refine
        for _ in range(3):
            P,D=line_fit(p);n2=np.array([-D[1],D[0]])
            dd=np.abs((c-P)@n2);tt=(c-a)@u
            p=c[(dd<band)&(tt>trim*L)&(tt<(1-trim)*L)]
        lines.append(line_fit(p))
    q=[inter(lines[3],lines[0]),inter(lines[0],lines[1]),inter(lines[1],lines[2]),inter(lines[2],lines[3])]
    return np.array(q)
def keep_polys(g,q,thr=140,minarea=40,eps=1.3,grow=0):
    qm=np.zeros(g.shape,np.uint8);cv2.fillConvexPoly(qm,np.round(q).astype(np.int32),1)
    nw=((g<thr)&(qm>0)).astype(np.uint8)
    if grow: nw=cv2.dilate(nw,np.ones((grow,grow),np.uint8))
    cs,_=cv2.findContours(nw,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
    out=[]
    for c in cs:
        if cv2.contourArea(c)<minarea: continue
        ap=cv2.approxPolyDP(c,eps,True).reshape(-1,2)
        out.append(ap)
    return out
def to_ref(p,W=2400): return [round(float(v)*REF/W,1) for v in p]
def run(name,seed,thr,rough,manual=None,keep=True,kthr=140,grow=0,minarea=40,eps=1.3):
    im=cv2.imread(f'{name}_up.png');g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
    m=white_mask(g,seed,thr)
    q=fit_quad(m,rough,manual)
    ks=keep_polys(g,q,kthr,minarea,eps,grow) if keep else []
    dbg=im.copy()
    cv2.polylines(dbg,[np.round(q).astype(np.int32)],True,(0,0,255),2)
    for k in ks: cv2.polylines(dbg,[k.astype(np.int32)],True,(0,255,0),2)
    cv2.imwrite(f'{name}_fit.jpg',dbg)
    res={'q':[to_ref(p) for p in q],'keep':[[to_ref(p) for p in k] for k in ks]}
    print(name,'q',res['q'],'keep polys',[len(k) for k in res['keep']])
    json.dump(res,open(f'{name}.json','w'))
    return res
