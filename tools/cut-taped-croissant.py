# Cuts the taped-croissant photo into two transparent layers (the croissant, with the part hidden under the tape filled in, and the tape) so the
# croissant can wobble while the tape stays put. Needs poly.py next to it (the hand-drawn outline of the tape). Writes PNGs to the current folder.
import cv2, numpy as np
from poly import POLY, SRC
im=cv2.imread(SRC)                         # BGR
Hh,Ww=im.shape[:2]
hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV)
S=hsv[...,1].astype(np.float32); V=hsv[...,2].astype(np.float32); Hue=hsv[...,0].astype(np.float32)
poly=np.array(POLY,np.int32)

def poly_mask(shrink=0, ss=4):
    big=np.zeros((Hh*ss,Ww*ss),np.uint8)
    cv2.fillPoly(big,[(poly*ss)],255)
    m=cv2.resize(big,(Ww,Hh),interpolation=cv2.INTER_AREA).astype(np.float32)/255
    if shrink>0:
        k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*shrink+1,2*shrink+1))
        m=cv2.erode(m,k)
    return m
Pm=poly_mask()                                # exact polygon, antialiased
Pexact=(Pm>0.5).astype(np.uint8)

# ---------- croissant (visible part) ----------
core0=(S>150).astype(np.uint8)*255
core0=cv2.morphologyEx(core0,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
n,lab,st,_=cv2.connectedComponentsWithStats(core0)
keep=np.zeros_like(core0)
for i in range(1,n):
    if st[i,cv2.CC_STAT_AREA]>4000: keep[lab==i]=255
core=cv2.morphologyEx(keep,cv2.MORPH_CLOSE,np.ones((15,15),np.uint8))
core[Pexact>0]=0
Pgrow=cv2.dilate(Pexact,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))
# the full croissant: anything fairly saturated within reach of the core (pale crust included), holes filled, shadows further out ignored
reach=cv2.dilate(core,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(25,25)))
full=(((S>62)&(Hue>=13)&(reach>0))|(core>0)).astype(np.uint8)*255
full[Pgrow>0]=0
full=cv2.morphologyEx(full,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8))
full=cv2.morphologyEx(full,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
cs,_=cv2.findContours(full,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
solid=np.zeros_like(full)
for c in cs:
    if cv2.contourArea(c)>4000: cv2.drawContours(solid,[c],-1,255,-1)
solid[Pgrow>0]=0
# soft edge: slightly eroded solid, blurred
edge=cv2.erode(solid,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(3,3)))
alpha=cv2.GaussianBlur(edge.astype(np.float32)/255,(0,0),1.1)
alpha[Pgrow>0]=0
wallpix=im[(S<22)&(V>215)]
wall=np.median(wallpix,axis=0).astype(np.float32)
imf=im.astype(np.float32)
# edge pixels are part wall: un-mix a little so no white halo shows on the dark footer
ring=((alpha>0.02)&(alpha<0.98))
a3=np.clip(alpha,0.35,1)[...,None]
col=np.where(ring[...,None],np.clip((imf-(1-a3)*wall)/a3,0,255),imf)
# pull the colour of the outermost pixels from just inside, so the rim has no white
inner=cv2.erode(solid,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))
dil=cv2.dilate(col*(inner[...,None]>0),np.ones((1,1),np.uint8))
core=np.where(solid>0,255,0).astype(np.uint8)

# ---------- filler under the tape ----------
pts=cv2.findNonZero(core)
hull=cv2.convexHull(pts)
hullm=np.zeros((Hh,Ww),np.uint8);cv2.fillConvexPoly(hullm,hull,255)
fill_region=((hullm>0)&(Pgrow>0)).astype(np.uint8)
fill_region=cv2.dilate(fill_region,np.ones((3,3),np.uint8))
# make everything that is not croissant look croissant-coloured so the wall cannot bleed in
mean_c=imf[core>0].mean(axis=0)
tmp=im.copy()
notc=(core==0)&(fill_region==0)
tmp[notc]=mean_c.astype(np.uint8)
inp=cv2.inpaint(tmp,(Pgrow*255).astype(np.uint8),18,cv2.INPAINT_TELEA)
# soften the filler a little so it reads as shaded croissant
inp=cv2.GaussianBlur(inp,(0,0),1.6)
M=cv2.GaussianBlur(cv2.dilate((fill_region>0).astype(np.uint8),np.ones((3,3),np.uint8)).astype(np.float32),(0,0),0.8)
# ---------- compose croissant layer ----------
A_total=np.maximum(alpha,M)
rgb=np.where((alpha[...,None]>0.02),col,inp.astype(np.float32))
# where the visible croissant is partly there (edge), keep its own colour; filler elsewhere
croissant=np.dstack([np.clip(rgb,0,255),A_total*255]).astype(np.uint8)

# ---------- tape layer ----------
Tm=poly_mask(shrink=1)
tape=np.dstack([im.astype(np.float32),Tm*255]).astype(np.uint8)

# crop to the union bounding box
ys,xs=np.where((croissant[...,3]>8)|(tape[...,3]>8))
pad=12
x0,x1,y0,y1=max(0,xs.min()-pad),min(Ww,xs.max()+pad),max(0,ys.min()-pad),min(Hh,ys.max()+pad)
print('box',x0,y0,x1,y1)
cv2.imwrite('croissant.png',croissant[y0:y1,x0:x1])
cv2.imwrite('tape.png',tape[y0:y1,x0:x1])
# preview on black and on a warm background, with the tape on top
def comp(bg):
    c=croissant[y0:y1,x0:x1].astype(np.float32);t=tape[y0:y1,x0:x1].astype(np.float32)
    out=np.zeros(c.shape[:2]+(3,),np.float32)+np.array(bg,np.float32)
    for L in (c,t):
        a=L[...,3:4]/255;out=out*(1-a)+L[...,:3]*a
    return out.astype(np.uint8)
cv2.imwrite('prev_black.png',comp((0,0,0)))
cv2.imwrite('prev_brown.png',comp((40,60,90)))
cv2.imwrite('croissant_only.png',np.dstack([croissant[y0:y1,x0:x1,:3]]))  # just rgb
c=croissant[y0:y1,x0:x1].astype(np.float32);a=c[...,3:4]/255
cv2.imwrite('croissant_on_blue.png',(c[...,:3]*a+np.array((120,60,20),np.float32)*(1-a)).astype(np.uint8))
