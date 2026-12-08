import numpy as np, cv2
from PIL import Image, ImageDraw
def poly(size, pts):
    m=Image.new('L',size,0); ImageDraw.Draw(m).polygon(pts,fill=255); return np.array(m)>0
def split(name, pts, seed, keep_dark_below=None, out=None, extra=None):
    im=np.array(Image.open(name+'_cut.png')); H,W=im.shape[:2]
    rgb=im[...,:3].astype(float)/255; a=im[...,3]
    mx=rgb.max(2); mn=rgb.min(2); sat=(mx-mn)/(mx+1e-6)
    blueish=(rgb[...,2]>rgb[...,0]+0.07)&(sat>0.25)
    pm=poly((W,H),pts)
    cand=pm&(a>20)&~blueish
    if keep_dark_below is not None:
        yy=np.arange(H)[:,None]*np.ones((1,W)); cand|=pm&(a>20)&(yy>keep_dark_below)
    if extra is not None: cand|=extra(rgb,a)&pm
    m=cand.astype(np.uint8)
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    n,lab=cv2.connectedComponents(m); m=(lab==lab[seed[1],seed[0]]).astype(np.uint8)
    m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((7,7),np.uint8))
    # fill internal holes
    ff=m.copy()*255; h2=np.zeros((H+2,W+2),np.uint8); cv2.floodFill(ff,h2,(0,0),128); m=((ff!=128)).astype(np.uint8)
    soft=cv2.GaussianBlur(m.astype(np.float32),(5,5),0)
    layer=im.copy(); layer[...,3]=(a*np.clip(soft*1.3,0,1)).astype(np.uint8)
    hole=cv2.dilate(m,np.ones((7,7),np.uint8))
    # body: extend colours of remaining opaque pixels, inpaint rgb + alpha in hole
    rest=(a>200)&(hole==0)
    bgr=cv2.cvtColor(im[...,:3],cv2.COLOR_RGB2BGR)
    unknown=((~rest)&(hole>0)|(a<=200)&(hole>0)).astype(np.uint8)
    # treat transparent pixels near hole as known with their alpha
    rgbf=cv2.inpaint(bgr,hole,11,cv2.INPAINT_TELEA)
    af=cv2.inpaint(a,hole,11,cv2.INPAINT_TELEA)
    af=np.clip((af.astype(float)-90)*2.2,0,255).astype(np.uint8)
    body=im.copy(); body[...,:3]=cv2.cvtColor(rgbf,cv2.COLOR_BGR2RGB)
    body[...,3]=np.where(hole>0,af,a)
    o=out or name
    Image.fromarray(layer).save(o+'_layer.png'); Image.fromarray(body).save(o+'_body.png')
