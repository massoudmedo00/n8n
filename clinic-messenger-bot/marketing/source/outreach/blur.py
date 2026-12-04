import cv2, numpy as np, subprocess, sys
src, dst = sys.argv[1], sys.argv[2]
f12 = cv2.imread('out2/f12.png'); tpl = f12[147:169, 694:799]
cv2.imwrite('out2/tpl.png', tpl)
cap = cv2.VideoCapture(src); fps = cap.get(5); w=int(cap.get(3)); h=int(cap.get(4))
p = subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}','-r',str(fps),'-i','-','-c:v','libx264','-crf','16','-pix_fmt','yuv420p',dst], stdin=subprocess.PIPE)
n=0; hits=0; last=[]
while True:
    ok, fr = cap.read()
    if not ok: break
    r = cv2.matchTemplate(fr, tpl, cv2.TM_CCOEFF_NORMED)
    ys, xs = np.where(r > 0.75)
    boxes = []
    for x, y in zip(xs, ys):
        if not any(abs(x-a)<20 and abs(y-b)<10 for a,b in boxes): boxes.append((x,y))
    if not boxes: boxes = last  # keep previous during fast scroll frames
    else: last = boxes
    for x, y in boxes:
        x0,y0,x1,y1 = max(0,x-6), max(0,y-5), min(w,x+tpl.shape[1]+6), min(h,y+tpl.shape[0]+5)
        roi = fr[y0:y1, x0:x1]; fr[y0:y1, x0:x1] = cv2.GaussianBlur(cv2.resize(cv2.resize(roi,(max(1,(x1-x0)//8),max(1,(y1-y0)//8))),(x1-x0,y1-y0),interpolation=cv2.INTER_NEAREST),(9,9),0)
    hits += len(boxes); n += 1
    p.stdin.write(fr.tobytes())
p.stdin.close(); p.wait(); print('frames', n, 'boxes', hits)
