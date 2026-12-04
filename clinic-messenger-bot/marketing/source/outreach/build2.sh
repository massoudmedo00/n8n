set -e
G=gfx2; ENC="-c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -r 30"
card () { F=$(python3 -c "print(int(round($2*30)))"); if [ "$4" = out ]; then Z="1.08-0.0008*on"; else Z="1+0.0008*on"; fi
  ffmpeg -loglevel error -y -loop 1 -i $1 -vf "scale=2160:3840,zoompan=z='$Z':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=$F:s=1080x1920:fps=30" -frames:v $F $ENC $3; }
card $G/hello.png 3.2 o1.mp4 in
card $G/pain.png 4.2 o2.mp4 out
card $G/solution.png 3.4 o3.mp4 in
ffmpeg -loglevel error -y -loop 1 -i $G/demobg.png -i out2/rec_blur.mp4 -loop 1 -i $G/mask.png \
  -loop 1 -i $G/cap0.png -loop 1 -i $G/cap1.png -loop 1 -i $G/cap2.png -loop 1 -i $G/cap3.png -loop 1 -i $G/cap4.png \
  -filter_complex "[1:v]setpts=PTS/2,fps=30,scale=1000:821,setsar=1,format=rgba[r];[2:v]alphaextract[m];[r][m]alphamerge[rr];\
[0:v][rr]overlay=40:560:shortest=1[v0];\
[v0][3:v]overlay=0:300:enable='between(t,0,4.25)'[v1];[v1][4:v]overlay=0:300:enable='between(t,4.25,8.25)'[v2];\
[v2][5:v]overlay=0:300:enable='between(t,8.25,11.75)'[v3];[v3][6:v]overlay=0:300:enable='between(t,11.75,14.75)'[v4];\
[v4][7:v]overlay=0:300:enable='gte(t,14.75)'[v]" -map "[v]" -t 17.7 $ENC o4.mp4
card $G/table.png 5 o45.mp4 in
card $G/report.png 5 o5.mp4 in
card $G/benefits.png 5 o6.mp4 in
card $G/cta.png 5.5 o7.mp4 out
ffmpeg -loglevel error -y -i o1.mp4 -i o2.mp4 -i o3.mp4 -i o4.mp4 -i o45.mp4 -i o5.mp4 -i o6.mp4 -i o7.mp4 -f lavfi -t 46.2 -i anullsrc=r=44100:cl=stereo -filter_complex \
"[0][1]xfade=transition=fade:duration=0.4:offset=2.8[a];[a][2]xfade=transition=slideleft:duration=0.4:offset=6.6[b];[b][3]xfade=transition=fade:duration=0.4:offset=9.6[c];[c][4]xfade=transition=slideleft:duration=0.4:offset=26.9[d];[d][5]xfade=transition=fade:duration=0.4:offset=31.5[e];[e][6]xfade=transition=fade:duration=0.4:offset=36.1[f];[f][7]xfade=transition=fade:duration=0.4:offset=40.7[v]" \
-map "[v]" -map 8:a -c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p -movflags +faststart -c:a aac -shortest outreach.mp4
