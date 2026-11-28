# sodsod-translate

เว็บแอพเปิดกล้องมือถือส่องจอเกม แล้วแปลบทสนทนาภาษาอังกฤษเป็นภาษาไทย**ตามบริบทของเกม** แบบ realtime ด้วย Gemini
(เป้าหมายแรก: Zelda: Breath of the Wild)

## วิธีทำงาน

```
กล้องมือถือ → crop กรอบบทสนทนา (ROI) → เช็กว่าภาพ "เปลี่ยนแล้วนิ่ง" (บนเครื่อง ฟรี)
   → POST /api/translate (ภาพ JPEG เล็ก) → Cloud Run → Gemini (stream) → ซับไตเติลไทย
```

- **ไม่ส่งวิดีโอ** ส่งเฉพาะภาพ crop ตอนข้อความหยุดพิมพ์ (`src/web/framediff.ts`) จึงเสียเงินเฉพาะตอนมีบทสนทนาใหม่
- **แปลตามบริบท** (`src/server/prompt.ts`): system prompt คงที่ (เกม + กฎ + glossary + สไตล์การพูดของตัวละคร) + ประวัติ 8 บรรทัดล่าสุดของบทสนทนา (`history.ts`) ทำให้สรรพนาม/น้ำเสียงต่อเนื่อง
- **คุมงบ** (`budget.ts`): เพดานค่าใช้จ่ายต่อวัน (เวลาไทย) + rate limit ต่อ session + ปิด thinking + จำกัด output token

ข้อมูลเกมอยู่ที่ [`src/server/game/botw.ts`](src/server/game/botw.ts) แก้ glossary / สไตล์ตัวละครได้ตรงนั้น โมเดลทำตามรายการนี้

## รันในเครื่อง

```bash
npm install
npm test                      # 150+ tests
FAKE_LLM=1 npm run build && FAKE_LLM=1 npm start   # ทดลอง UI ทั้งระบบโดยไม่ต้องมี credentials
```

เปิด http://localhost:8080 (กล้องต้องใช้ HTTPS หรือ localhost) ช่อง "ทดสอบพิมพ์ข้อความ" ใช้ลองคุณภาพการแปลโดยไม่ต้องใช้กล้อง

## โหมดการแปล

| | บทสนทนา (`dialogue`) | ภารกิจ / ไอเทม (`screen`) |
|---|---|---|
| ใช้กับ | กล่องข้อความ NPC / ซับไตเติลคัตซีน | คำอธิบายภารกิจ, ชื่อ+คุณสมบัติไอเทม, เมนู, ทิวทอเรียล |
| การแปล | น้ำเสียงตามตัวละคร + ประวัติ 8 บรรทัด | บรรทัดต่อบรรทัด คงตัวเลข/ค่าสถานะ ใช้ glossary |
| ภาพ/ผลลัพธ์ | `MEDIA_RESOLUTION` ตามตั้งค่า, output ≤600 token | ความละเอียด high, output ≤1500 token (ช้ากว่า ~2 วิ ต้นทุน ~$0.001/ครั้ง) |
| ส่งอัตโนมัติ | เปิดเป็นค่าเริ่มต้น | ปิด (กด "แปลเลย") เพราะหน้าจอนิ่งอยู่แล้ว |
| ประวัติ | ใช้และบันทึก | ไม่ใช้ ไม่บันทึก ไม่ล้างบทสนทนา |

กรอบของแต่ละโหมดถูกจำแยกกัน: ลากมุม/ขอบเพื่อปรับขนาด, ลากข้างในเพื่อย้าย, ลากนอกกรอบเพื่อวาดใหม่, หรือกดปุ่มลัด "แถบล่าง / ใหญ่ / เต็มจอ"

## ชุดทดสอบโมเดลในเครื่อง (`/eval.html`)

ใช้ตัดสินว่าโมเดลที่รันบนมือถือ (เช่น Gemma 4 E2B/E4B ผ่าน Google AI Edge Gallery) แปลได้ดีพอแทน Gemini หรือไม่

1. เปิด `/eval.html` ใส่ชื่อโมเดลที่ทดสอบและรหัสผ่านแอพ
2. แต่ละเคส (33 เคส: ตัวละครหลักทุกคน, ประโยคต่อเนื่อง, ปุ่มกด, ภารกิจ/ไอเทม) กด **คัดลอก prompt** → วางในโมเดลบนเครื่อง → วางคำตอบกลับ → กด **ตรวจ**
3. ระบบตรวจ 2 ชั้น: **กฎตายตัว** (ศัพท์ glossary, สรรพนาม/หางเสียงต้องห้ามของตัวละคร เช่น Impa ห้าม ค่ะ, อังกฤษหลุด, จำนวนบรรทัดของหน้าเมนู) และ **เทียบแบบ blind A/B** กับคำแปลของ Gemini ต่อ prompt เดียวกัน (สลับลำดับสุ่มกันลำเอียง ให้คะแนน 1-5 ด้าน ความถูกต้อง/ลื่นไหล/น้ำเสียง/ศัพท์) คะแนนของ Gemini เป็นแค่ตัวช่วยคัดกรอง ให้ดูคำแปลเองและกด "ใช้ได้/พอได้/ไม่ผ่าน" ด้วย
4. ผลเก็บในเครื่องแยกตามชื่อโมเดล+รูปแบบ prompt มีสรุปรวม, เคสที่ควรดูก่อน และปุ่มคัดลอก JSON

รูปแบบ prompt: **เต็ม** (เหมือนที่ส่ง Gemini ~6.7k ตัวอักษร) หรือ **compact** (เลือกเฉพาะศัพท์/สไตล์ตัวละครที่เกี่ยวข้อง ตอบเป็นไทยล้วน ~1.4k ตัวอักษร) ใช้ compact เมื่อโมเดลในเครื่องมี context สั้นหรือ prefill ช้า ค่า Gemini ต่อเคส ~$0.001 (baseline ของเคสหนึ่งคิดครั้งเดียว) ปิด judge ได้

## ตัวแปร environment

| ชื่อ | ค่าเริ่มต้น | หมายเหตุ |
|---|---|---|
| `APP_SECRET` | – | รหัสที่หน้าเว็บต้องส่ง (`x-app-secret`) **บังคับบน Cloud Run** |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | ดูผลทดสอบด้านล่าง |
| `GOOGLE_CLOUD_PROJECT` / `GOOGLE_CLOUD_LOCATION` | – / `global` | ใช้ Vertex AI ผ่าน service account ของ Cloud Run (ไม่ต้องมี API key) |
| `GEMINI_API_KEY` | – | ถ้าตั้ง จะใช้ Gemini API key แทน Vertex |
| `DAILY_BUDGET_USD` | `1` | เพดานต่อวัน (เก็บใน RAM จึงใช้ `--max-instances 1`) |
| `MIN_INTERVAL_MS` | `800` | ระยะห่างต่ำสุดระหว่างการเรียกของ session เดียวกัน |
| `MEDIA_RESOLUTION` | `medium` | `low`/`medium`/`high` ยิ่งสูงยิ่งอ่านตัวเล็กได้ดี แต่กิน token |
| `NAME_STYLE` | `thai` | `thai` ทับศัพท์ไทย / `english` คงชื่อภาษาอังกฤษ |
| `PRICE_INPUT_PER_M` / `PRICE_OUTPUT_PER_M` | `0.30` / `2.50` | ใช้คำนวณเพดาน (ตั้งสูงกว่าจริงเล็กน้อยโดยตั้งใจ) |
| `MAX_TURNS`, `SESSION_IDLE_MS` | `8`, `90000` | ความยาวประวัติบทสนทนา / เวลาที่ถือว่าเริ่มบทสนทนาใหม่ |

## API

- `POST /api/translate` `{sessionId, image:{mimeType,data(base64)} | text, mode?: "dialogue"|"screen", reset?, nameStyle?}` → SSE `{speaker,en,th,noText,done,usage?}`
- `GET /api/eval/pack?variant=full|compact` · `POST /api/eval/score` `{caseId, output, variant?, judge?}` (ชุดทดสอบโมเดลในเครื่อง)
- `POST /api/reset` `{sessionId}` · `GET /api/usage` · `GET /api/health` (ไม่ต้องใช้รหัส)

## Deploy (Cloud Run)

```bash
gcloud run deploy sodsod-translate --source . --region asia-southeast1 \
  --allow-unauthenticated --max-instances 1 --cpu-boost \
  --env-vars-file .env.production.local   # ไฟล์ YAML ที่ gitignore ไว้ มี APP_SECRET ฯลฯ
```

## ผลทดสอบโมเดล (Vertex global endpoint, 2026-11-28)

`gemini-2.5-flash-lite` **ไม่มีแล้ว (404)**. ใช้ได้: `gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`, `gemini-3.5-flash`.

- **ความนิ่ง (ยิงตรง 10 ครั้ง)**: `3.5-flash-lite` 1.0–1.5 วิ ทุกครั้ง, `3.5-flash` 1.2–1.5 วิ ทุกครั้ง แต่ `3.1-flash-lite` ช้า 10–30 วิ + 429 เป็นพักๆ จึงไม่ใช้เป็น default (ถ้าภายหลังนิ่งขึ้นค่อยลองใหม่ ถูกกว่าเล็กน้อย)
- **คุณภาพ** (บรรทัด BOTW: Revali/Impa/Kass/Beedle ทั้งโหมดข้อความและภาพ): ทุกรุ่นอ่านภาพกล่องข้อความได้ถูกต้องแม้ `MEDIA_RESOLUTION=low` และเก็บ glossary ได้ครบ `3.5-flash-lite` ตามน้ำเสียงตัวละครได้ดีหลังเสริมกฎใน prompt
- ต้นทุนต่อครั้ง ~$0.0006 (input ~1.9k token ส่วนใหญ่คือ system prompt, output ~80 token)
- SDK มี retry เริ่มต้น 5 ครั้ง/backoff 60 วิ ซึ่งทำให้ค้างนานตอนเจอ 429 โค้ดนี้ตั้งเป็น 2 ครั้ง/≤1 วิ/timeout 10 วิ (`realtimeHttpOptions`)

## ต่อยอด

- ทดสอบกับกล้อง/จอจริงเพื่อจูน `stableMs`, ความไว, `MEDIA_RESOLUTION`
- ถ้า latency ยังไม่พอ: ทำ APK เนทีฟ (CameraX + ML Kit OCR) ส่งเฉพาะข้อความ และตัด glossary เฉพาะคำที่เจอใน prompt
- ตัด system prompt ให้สั้นลง / ตรวจว่า implicit caching ทำงานหรือไม่ (ตอนนี้ input ~1.8k token ต่อครั้ง)
- โหมดเมนู/ป้าย (ทั้งจอ), ปุ่มแก้คำลง glossary, ติดตั้งเป็น PWA
