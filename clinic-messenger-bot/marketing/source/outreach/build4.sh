set -e
G=gfx2; ENC="-c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -r 30"
card () { F=$(python3 -c "print(int(round($2*30)))"); if [ "$4" = out ]; then Z="1.08-0.0006*on"; else Z="1+0.0006*on"; fi
  ffmpeg -loglevel error -y -loop 1 -i $1 -vf "scale=2160:3840,zoompan=z='$Z':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=$F:s=1080x1920:fps=30" -frames:v $F $ENC $3; }
# نقاط القطع حسب التعليق الصوتي: 3.5 9.1 15.3 37.8 44.8 50.6 / النهاية 58.0
card $G/hello.png 3.7 v1.mp4 in
card $G/pain.png 6.0 v2.mp4 out
card $G/solution.png 6.6 v3.mp4 in
# المحادثة: كل مقطع بسرعة تناسب الكلام
ffmpeg -loglevel error -y -i out2/rec_blur.mp4 -filter_complex "\
[0:v]trim=0:8.5,setpts=(PTS-STARTPTS)*8.2/8.5[a];[0:v]trim=8.5:16.5,setpts=(PTS-STARTPTS)*3.4/8[b];\
[0:v]trim=16.5:23.5,setpts=(PTS-STARTPTS)*2.7/7[c];[0:v]trim=23.5:29.5,setpts=(PTS-STARTPTS)*4.9/6[d];\
[0:v]trim=29.5:35.4,setpts=(PTS-STARTPTS)*3.7/5.9[e];[a][b][c][d][e]concat=n=5:v=1,fps=30[v]" -map "[v]" $ENC recfit.mp4
ffmpeg -loglevel error -y -loop 1 -i $G/demobg.png -i recfit.mp4 -loop 1 -i $G/mask.png \
  -loop 1 -i $G/cap0.png -loop 1 -i $G/cap1.png -loop 1 -i $G/cap2.png -loop 1 -i $G/cap3.png -loop 1 -i $G/cap4.png \
  -filter_complex "[1:v]scale=1000:821,setsar=1,format=rgba[r];[2:v]alphaextract[m];[r][m]alphamerge[rr];\
[0:v][rr]overlay=40:560:eof_action=repeat[v0];\
[v0][3:v]overlay=0:300:enable='between(t,0,8.2)'[v1];[v1][4:v]overlay=0:300:enable='between(t,8.2,11.6)'[v2];\
[v2][5:v]overlay=0:300:enable='between(t,11.6,14.3)'[v3];[v3][6:v]overlay=0:300:enable='between(t,14.3,19.2)'[v4];\
[v4][7:v]overlay=0:300:enable='gte(t,19.2)'[v]" -map "[v]" -t 22.9 $ENC v4.mp4
card $G/report.png 7.4 v5.mp4 in
card $G/benefits.png 6.2 v6.mp4 in
card $G/cta.png 5.3 v7.mp4 out
ffmpeg -loglevel error -y -i v1.mp4 -i v2.mp4 -i v3.mp4 -i v4.mp4 -i v5.mp4 -i v6.mp4 -i v7.mp4 -i vo_cut.wav -filter_complex \
"[0][1]xfade=transition=fade:duration=0.4:offset=3.3[a];[a][2]xfade=transition=slideleft:duration=0.4:offset=8.9[b];[b][3]xfade=transition=fade:duration=0.4:offset=15.1[c];[c][4]xfade=transition=slideleft:duration=0.4:offset=37.6[d];[d][5]xfade=transition=fade:duration=0.4:offset=44.6[e];[e][6]xfade=transition=fade:duration=0.4:offset=50.4[v];\
[7:a]adelay=300|300,aresample=44100,loudnorm=I=-15:TP=-1.5:LRA=11,apad,atrim=0:55.7,afade=t=out:st=55.2:d=0.5[au]" \
-map "[v]" -map "[au]" -c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 128k -ac 1 -t 55.7 outreach_vo.mp4
