import numpy as np, cv2
from PIL import Image
from rig2 import poly
im=np.array(Image.open('hat_cut.png')); H,W=im.shape[:2]
rgb=im[...,:3].astype(float)/255; a=im[...,3]; mx=rgb.max(2); mn=rgb.min(2); sat=(mx-mn)/(mx+1e-6)
yy,xx=np.mgrid[:H,:W]
region=(xx<470)&(yy<365)&(a>20)
dark=mx<0.45
gold=(rgb[...,0]>rgb[...,2]+0.2)&(rgb[...,1]>rgb[...,2]+0.1)
blueish=(rgb[...,2]>rgb[...,0]+0.07)&(sat>0.25)&(mx>0.45)
hatm=region&(dark|gold)&~blueish
pawp=poly((W,H),[(150,320),(280,320),(278,350),(272,478),(185,480),(160,330)])
paw=pawp&(a>20)&~blueish
m=(hatm|paw).astype(np.uint8)
m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
n,lab=cv2.connectedComponents(m); m=(lab==lab[200,250]).astype(np.uint8)
m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8))
ff=m*255; h2=np.zeros((H+2,W+2),np.uint8); cv2.floodFill(ff,h2,(0,0),128); m=(ff!=128).astype(np.uint8)
m&=(a>20).astype(np.uint8)
soft=cv2.GaussianBlur(m.astype(np.float32),(5,5),0)
layer=im.copy(); layer[...,3]=(a*np.clip(soft*1.3,0,1)).astype(np.uint8)
hole=cv2.dilate(m,np.ones((7,7),np.uint8))
bgr=cv2.cvtColor(im[...,:3],cv2.COLOR_RGB2BGR)
rgbf=cv2.inpaint(bgr,hole,11,cv2.INPAINT_TELEA); af=cv2.inpaint(a,hole,11,cv2.INPAINT_TELEA)
af=np.clip((af.astype(float)-90)*2.2,0,255).astype(np.uint8)
body=im.copy(); body[...,:3]=cv2.cvtColor(rgbf,cv2.COLOR_BGR2RGB); body[...,3]=np.where(hole>0,af,a)
Image.fromarray(layer).save('hat_layer.png'); Image.fromarray(body).save('hat_body.png')
L=Image.open('hat_layer.png').crop((80,40,480,560)); c=Image.new('RGBA',L.size,(200,30,30,255)); c.alpha_composite(L)
B=Image.open('hat_body.png').crop((80,40,480,560)); d=Image.new('RGBA',L.size,(4,28,52,255)); d.alpha_composite(B)
e=Image.new('RGBA',L.size,(4,28,52,255)); e.alpha_composite(B); e.alpha_composite(L.rotate(-8,center=(150,438),resample=Image.BICUBIC))
o=Image.new('RGB',(1200,520)); [o.paste(x.convert('RGB'),(i*400,0)) for i,x in enumerate([c,d,e])]; o.resize((900,390)).save('hat_zoom3.png')
