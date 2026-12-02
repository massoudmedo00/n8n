H=http://127.0.0.1:5678/webhook/messenger
SECRET=REAL_TEST_APP_SECRET
msg() {
  local B="{\"object\":\"page\",\"entry\":[{\"id\":\"PAGE1\",\"time\":1,\"messaging\":[$1]}]}"
  local SIG=$(printf '%s' "$B" | openssl dgst -sha256 -hmac "$SECRET" -hex | sed 's/^.* //')
  curl -s -o /dev/null -X POST $H -H 'content-type: application/json' -H "x-hub-signature-256: sha256=$SIG" --data-binary "$B"
}
txt() { echo "{\"sender\":{\"id\":\"$1\"},\"recipient\":{\"id\":\"PAGE1\"},\"timestamp\":1,\"message\":{\"mid\":\"$3\",\"text\":\"$2\"}}"; }
att() { echo "{\"sender\":{\"id\":\"$1\"},\"recipient\":{\"id\":\"PAGE1\"},\"timestamp\":1,\"message\":{\"mid\":\"$4\",\"attachments\":[{\"type\":\"$2\",\"payload\":{\"url\":\"$3\"}}]}}"; }
for i in 01 02 03 04 05 06 07 08 09 10; do msg "$(txt b$i 'احجز لي' bk$i)" & done
msg "$(att v1 audio http://127.0.0.1:5798/voice1.mp4 vc1)" &
msg "$(att v2 audio http://127.0.0.1:5798/voice2.mp4 vc2)" &
msg "$(att img1 image http://127.0.0.1:5798/lab.jpg im1)" &
msg "$(txt loc1 'وين راكم' lc1)" &
msg "$(txt u1 'واش راك' a2)" &
msg "$(txt x1 'سلام' bt1),$(txt x2 'سلام' bt2),{\"sender\":{\"id\":\"PAGE1\"},\"recipient\":{\"id\":\"x1\"},\"message\":{\"mid\":\"e1\",\"is_echo\":true,\"text\":\"echo\"}}" &
wait
