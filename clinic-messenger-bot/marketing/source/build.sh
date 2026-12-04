set -e
G=gfx; ENC="-c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -r 30"
card () { # $1=png $2=dur $3=out $4=zoom-dir(in/out)
  F=$(python3 -c "print(int(round($2*30)))")
  if [ "$4" = out ]; then Z="1.08-0.0008*on"; else Z="1+0.0008*on"; fi
  ffmpeg -loglevel error -y -loop 1 -i $1 -vf "scale=2160:3840,zoompan=z='$Z':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=$F:s=1080x1920:fps=30" -frames:v $F $ENC $3
}
card $G/hook.png 3.2 s1.mp4 in
card $G/problem.png 3.2 s2.mp4 out
# المقطع الرئيسي: التسجيل داخل إطار مدوّر + عناوين متغيرة
ffmpeg -loglevel error -y -loop 1 -i $G/demobg.png -i in/rec.mp4 -loop 1 -i $G/mask.png \
  -loop 1 -i $G/cap0.png -loop 1 -i $G/cap1.png -loop 1 -i $G/cap2.png -loop 1 -i $G/cap3.png -loop 1 -i $G/cap4.png \
  -filter_complex "[1:v]scale=1000:821,setsar=1,format=rgba[r];[2:v]alphaextract[m];[r][m]alphamerge[rr];\
[0:v][rr]overlay=40:560:shortest=1[v0];\
[v0][3:v]overlay=0:300:enable='between(t,0,8.5)'[v1];[v1][4:v]overlay=0:300:enable='between(t,8.5,16.5)'[v2];\
[v2][5:v]overlay=0:300:enable='between(t,16.5,23.5)'[v3];[v3][6:v]overlay=0:300:enable='between(t,23.5,29.5)'[v4];\
[v4][7:v]overlay=0:300:enable='gte(t,29.5)'[v]" -map "[v]" -t 35.4 $ENC s3.mp4
card $G/table.png 5 s4.mp4 in
card $G/features.png 5.5 s5.mp4 in
card $G/cta.png 4.5 s6.mp4 out
