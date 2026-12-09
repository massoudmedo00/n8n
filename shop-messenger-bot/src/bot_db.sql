-- قاعدة البوت في Postgres الداخلي تاع n8n: صندوق رسائل لكل زبون + قفل + حالة الطلبية
-- الهدف: رسائل نفس الزبون تتعالج وحدة بعد وحدة (ماشي بالتوازي)، والحالة ما تضيعش ولا تتكتب فوقها
CREATE TABLE IF NOT EXISTS bot_inbox (
  id bigserial PRIMARY KEY,
  psid text NOT NULL,
  msg jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bot_inbox_psid_id ON bot_inbox (psid, id);
-- كل رسالة خرجت من الصفحة: by = 'bot' (البوت) ولا 'human' (صاحب المتجر جاوب بيدو)
-- نستعملوها باش: البوت يسكت كي يدخل صاحب المتجر، نعرفو على واش الزبون راهو يرد، والتدريب ما يتعلمش من ردود البوت
CREATE TABLE IF NOT EXISTS bot_msgs (
  mid text PRIMARY KEY,
  psid text NOT NULL,
  by text NOT NULL,
  text text,
  app text,
  t timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bot_msgs_psid_t ON bot_msgs (psid, by, t);
CREATE TABLE IF NOT EXISTS bot_state (
  psid text PRIMARY KEY,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  busy_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- نحطو الرسالة في الصندوق، ونحاولو ناخذو الدور. إذا زبون هذا راهو يتعالج: نرجعو والو (التنفيذ الحالي يكمل بيها من بعد)
-- إذا خذينا الدور: نرجعو أقدم رسالة (والرسائل المكتوبة اللي جات وراها ملصوقين معاها) + حالة الزبون
-- نحطو الرسالة في الصندوق برك (بلا ما ناخذو الدور): من بعد نستناو شوية باش الزبون يكمل يكتب
CREATE OR REPLACE FUNCTION bot_put(p_psid text, p_msg jsonb)
RETURNS TABLE (ok boolean) LANGUAGE plpgsql AS $f$
#variable_conflict use_column
DECLARE v_state jsonb;
BEGIN
  IF coalesce(p_psid, '') = '' OR p_msg IS NULL OR coalesce(p_msg->>'target_wf', '') <> '' THEN RETURN QUERY SELECT true; RETURN; END IF;
  INSERT INTO bot_state (psid) VALUES (p_psid) ON CONFLICT (psid) DO NOTHING;
  SELECT s.state INTO v_state FROM bot_state s WHERE s.psid = p_psid FOR UPDATE;
  IF coalesce(p_msg->>'mid', '') = '' OR NOT (
       EXISTS (SELECT 1 FROM bot_inbox i WHERE i.psid = p_psid AND i.msg->>'mid' = p_msg->>'mid')
       OR coalesce(v_state->'mids', '[]'::jsonb) ? (p_msg->>'mid')) THEN
    INSERT INTO bot_inbox (psid, msg) VALUES (p_psid, p_msg);
  END IF;
  RETURN QUERY SELECT true;
END $f$;

-- p_quiet: إذا الزبون بعث رسالة في آخر p_quiet ثواني راهو مازال يكتب → ما ناخذوش الدور (التنفيذ تاع رسالتو الأخيرة ياخذها كامل)
DROP FUNCTION IF EXISTS bot_take(text, jsonb);
CREATE OR REPLACE FUNCTION bot_take(p_psid text, p_msg jsonb, p_quiet int DEFAULT 0)
RETURNS TABLE (msg jsonb, state jsonb) LANGUAGE plpgsql AS $f$
#variable_conflict use_column
DECLARE
  v_busy timestamptz; v_state jsonb; v_first bot_inbox%ROWTYPE; r bot_inbox%ROWTYPE;
  v_text text; v_ids bigint[]; v_mids jsonb;
BEGIN
  IF coalesce(p_psid, '') = '' THEN RETURN; END IF;
  IF p_msg IS NOT NULL AND coalesce(p_msg->>'target_wf', '') <> '' THEN RETURN; END IF;
  INSERT INTO bot_state (psid) VALUES (p_psid) ON CONFLICT (psid) DO NOTHING;
  -- نقفلو سطر الزبون حتى لآخر العملية: هكا bot_done يشوف الرسالة اللي دخلت هنا
  SELECT s.busy_until, s.state INTO v_busy, v_state FROM bot_state s WHERE s.psid = p_psid FOR UPDATE;
  IF p_msg IS NOT NULL AND (coalesce(p_msg->>'mid', '') = '' OR NOT (
       EXISTS (SELECT 1 FROM bot_inbox i WHERE i.psid = p_psid AND i.msg->>'mid' = p_msg->>'mid')
       OR coalesce(v_state->'mids', '[]'::jsonb) ? (p_msg->>'mid'))) THEN
    INSERT INTO bot_inbox (psid, msg) VALUES (p_psid, p_msg);
  END IF;
  IF v_busy IS NOT NULL AND v_busy > now() THEN RETURN; END IF;
  IF coalesce(p_quiet, 0) > 0 AND EXISTS (SELECT 1 FROM bot_inbox i WHERE i.psid = p_psid AND i.created_at > clock_timestamp() - make_interval(secs => p_quiet)) THEN RETURN; END IF;
  SELECT * INTO v_first FROM bot_inbox i WHERE i.psid = p_psid ORDER BY i.id LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE bot_state s SET busy_until = now() + interval '180 seconds' WHERE s.psid = p_psid;
  v_ids := ARRAY[v_first.id];
  v_text := coalesce(v_first.msg->>'text', '');
  v_mids := jsonb_build_array(coalesce(v_first.msg->>'mid', ''));
  IF coalesce(v_first.msg->>'att_type', '') = '' THEN
    FOR r IN SELECT * FROM bot_inbox i WHERE i.psid = p_psid AND i.id > v_first.id ORDER BY i.id LOOP
      EXIT WHEN coalesce(r.msg->>'att_type', '') <> '';
      v_ids := v_ids || r.id;
      v_text := v_text || E'\n' || coalesce(r.msg->>'text', '');
      v_mids := v_mids || jsonb_build_array(coalesce(r.msg->>'mid', ''));
    END LOOP;
  END IF;
  DELETE FROM bot_inbox i WHERE i.id = ANY (v_ids);
  RETURN QUERY SELECT v_first.msg || jsonb_build_object('text', left(v_text, 1500), 'mids', v_mids, 'batch', array_length(v_ids, 1)),
    coalesce(v_state, '{}'::jsonb);
END $f$;

-- نحفظو حالة الزبون ونطلقو الدور. نرجعو more=true إذا كاين رسائل جديدة تستنى
CREATE OR REPLACE FUNCTION bot_done(p_psid text, p_state jsonb)
RETURNS TABLE (more boolean) LANGUAGE plpgsql AS $f$
#variable_conflict use_column
BEGIN
  UPDATE bot_state s SET state = coalesce(p_state, s.state), busy_until = NULL, updated_at = now() WHERE s.psid = p_psid;
  DELETE FROM bot_inbox i WHERE i.created_at < now() - interval '1 day';
  RETURN QUERY SELECT EXISTS (SELECT 1 FROM bot_inbox i WHERE i.psid = p_psid);
END $f$;
