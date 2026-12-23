import cv2, numpy as np
SRC='/private/tmp/claude-501/-Users-tejxshrivastava-Claude/57056ac7-2266-4d5c-a5ca-1c19ec6db55d/images/169.jpg'
POLY=[(160,1033),(380,841),(461,742),(530,667),(586,614),(630,577),(674,536),(686,530),(972,323),(1097,470),(920,627),(850,689),(820,698),(780,724),(730,774),(680,811),(642,849),(592,905),(561,942),(549,974),(524,983),(499,983),(298,1180)]
if __name__=='__main__':
    im=cv2.imread(SRC)
    v=im.copy()
    cv2.polylines(v,[np.array(POLY,np.int32)],True,(0,255,0),2)
    x0,y0,x1,y1=120,300,1140,1210
    cv2.imwrite('poly.jpg',v[y0:y1,x0:x1])
