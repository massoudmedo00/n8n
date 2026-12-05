set -e
G=gfx3; ENC="-c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -r 30"
card () { F=$(python3 -c "print(int(round($2*30)))"); if [ "$4" = out ]; then Z="1.08-0.0006*on"; else Z="1+0.0006*on"; fi
  ffmpeg -loglevel error -y -loop 1 -i $1 -vf "scale=2160:3840,zoompan=z='$Z':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=$F:s=1080x1920:fps=30" -frames:v $F $ENC $3; }
card $G/hello.png 5.8 x1.mp4 in
card $G/pain.png 3.0 x2.mp4 out
card $G/solution.png 6.7 x3.mp4 in
ffmpeg -loglevel error -y -i out2/rec_blur.mp4 -filter_complex "\
[0:v]trim=0:8.5,setpts=(PTS-STARTPTS)*6.85/8.5[a];[0:v]trim=8.5:16.5,setpts=(PTS-STARTPTS)*3.1/8[b];\
[0:v]trim=16.5:23.5,setpts=(PTS-STARTPTS)*2.25/7[c];[0:v]trim=23.5:29.5,setpts=(PTS-STARTPTS)*4.3/6[d];\
[0:v]trim=29.5:35.4,setpts=(PTS-STARTPTS)*3.3/5.9[e];[a][b][c][d][e]concat=n=5:v=1,fps=30[v]" -map "[v]" $ENC recfit3.mp4
ffmpeg -loglevel error -y -loop 1 -i $G/demobg.png -i recfit3.mp4 -loop 1 -i $G/mask.png \
  -loop 1 -i $G/cap0.png -loop 1 -i $G/cap1.png -loop 1 -i $G/cap2.png -loop 1 -i $G/cap3.png -loop 1 -i $G/cap4.png \
  -filter_complex "[1:v]scale=1000:821,setsar=1,format=rgba[r];[2:v]alphaextract[m];[r][m]alphamerge[rr];\
[0:v][rr]overlay=40:560:eof_action=repeat[v0];\
[v0][3:v]overlay=0:300:enable='between(t,0,6.85)'[v1];[v1][4:v]overlay=0:300:enable='between(t,6.85,9.95)'[v2];\
[v2][5:v]overlay=0:300:enable='between(t,9.95,12.2)'[v3];[v3][6:v]overlay=0:300:enable='between(t,12.2,16.5)'[v4];\
[v4][7:v]overlay=0:300:enable='gte(t,16.5)'[v]" -map "[v]" -t 19.8 $ENC x4.mp4
card $G/table.png 8.5 x5.mp4 in
card $G/report.png 5.3 x6.mp4 in
card $G/benefits.png 6.2 x7.mp4 in
card $G/cta.png 8.45 x8.mp4 out
ffmpeg -loglevel error -y -i x1.mp4 -i x2.mp4 -i x3.mp4 -i x4.mp4 -i x5.mp4 -i x6.mp4 -i x7.mp4 -i x8.mp4 -i vo3.wav -filter_complex \
"[0][1]xfade=transition=fade:duration=0.4:offset=5.4[a];[a][2]xfade=transition=slideleft:duration=0.4:offset=8.0[b];[b][3]xfade=transition=fade:duration=0.4:offset=14.3[c];[c][4]xfade=transition=slideleft:duration=0.4:offset=33.7[d];[d][5]xfade=transition=fade:duration=0.4:offset=41.8[e];[e][6]xfade=transition=fade:duration=0.4:offset=46.7[f];[f][7]xfade=transition=fade:duration=0.4:offset=52.5[v];\
[8:a]adelay=300|300,aresample=44100,loudnorm=I=-15:TP=-1.5:LRA=11,apad,atrim=0:60.95,afade=t=out:st=60.5:d=0.45[au]" \
-map "[v]" -map "[au]" -c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 128k -ac 1 -t 60.95 general_vo.mp4
