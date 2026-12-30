# Vide Tasks AI — To'liq Texnik Audit va Bug Hisoboti

**Loyiha:** `VideTasks` (`Next.js 16.2.6` + `React 19.2.4` + `pg 8.21.0` + Vanilla JS/HTML/CSS gibrid ilova)  
**Audit sanasi:** 2026-12-29  
**Tekshiruv qamrovi:** `app/`, `lib/`, `db/`, `public/`, `main/`, konfiguratsiya fayllari (`package.json`, `next.config.ts`, `vercel.json`, `tsconfig.json`, `eslint.config.mjs`, `.github/workflows/static.yml`), shuningdek avtomatlashtirilgan statik va runtime testlar (`npm run lint`, `npm run typecheck`, `npm run build`, DOM/HTML transformatsiya auditi, `pg` driver testi va `script.js` VM runtime testi).

---

## 1. Qisqacha Xulosa (Executive Summary)

Statik tekshiruvlar (`npm run lint` va `npm run typecheck`) xatosiz o'tsa-da, **ilova hozirgi holatida ishga tushmaydigan (broken at startup) darajada kritik muammolarga ega** va production muhitida jiddiy **xavfsizlik (security)** hamda **ma'lumot yo'qotish (data loss)** xavflarini tug'diradi.

| Daraja | Soni | Asosiy muammolar |
| :--- | :---: | :--- |
| **P0 — Kritik (Blocker)** | **5** | HTML atribut/ID/class buzilishi sababli ishga tushishda `TypeError` crash, Next.js `afterInteractive` + `DOMContentLoaded` poygasi, `/api/chat` autentifikatsiyasiz OpenRouter proksisi (moliyaviy zarar), `/api/tasks` autentifikatsiyasiz to'liq jadvalni o'chirish (`DELETE FROM tasks`), `pg` `DATE` serializatsiyasi sababli barcha `dueDate` larning o'chib ketishi. |
| **P1 — Yuqori (Security & Data Loss)** | **5** | `lib/db.ts` da TLS sertifikat tekshiruvining o'chirilganligi (`rejectUnauthorized: false`) va pool oqishi, `marked.parse` orqali `javascript:` XSS xavfi + CSP yo'qligi + unpinned CDN, Omnibar (`Ctrl+K`) ning umuman ishlamasligi, takrorlanuvchi (recurring) vazifalarning `todos.map()` ichida yo'qolib ketishi, multi-tab/multi-user sinxronizatsiya poygasi. |
| **P2 — O'rta (Funksional / Mantiqiy)** | **8** | AI chatda har bir foydalanuvchi xabarining 2 marta yuborilishi, chat tarixining UI ga yuklanmasligi va `Regenerate` crashi, Zen Skip cheksiz sikli, Zen Complete da 2 baravar XP, 11 joyda UTC/lokal vaqt zonasi (`toISOString()`) xatosi, `deleteTodo` ning `transitionend` ga bog'lanib o'chmay qolishi, inline tahrir va Kanban/Drag-Drop mantiqiy xatolari, oylik takrorlanishda sana oshib ketishi. |
| **P3 — Past (Arxitektura / Samaradorlik)** | **6** | `render()` ichida har safar butun DOM ni `TreeWalker` bilan aylanish (va foydalanuvchi vazifa nomlarini buzish), Windows da incremental `next build` Turbopack junction panikasi, `globals.css` (4 328 qator, 6 ta `:root`, 44 ta `!important`), 39 MB MP3 fayllarning `main/` va `public/` da ikki baravar nusxalanishi (78 MB), `lang="en"` mos kelmasligi va keraksiz starter fayllar. |

---

## 2. O'tkazilgan Testlar Natijalari

| Tekshiruv / Test | Natija | Izoh |
| :--- | :---: | :--- |
| `npm run lint` | O'tdi (0 xato) | `main/**` e'tiborsiz qoldirilgan; runtime DOM va `public/*.js` mantiqiy xatolarini tutmaydi. |
| `npm run typecheck` | O'tdi (0 xato) | Faqat `.ts/.tsx` fayllarni tekshiradi; `public/script.js` va `app/static/vide-tasks.html` qamrab olinmagan. |
| `npm run build` | **XATO (Exit 1)** | Windows da mavjud `.next` ustidan qayta build qilganda Turbopack `pg` junction point yaratishda `os error 80` bilan panikaga tushdi. |
| HTML/DOM transformatsiya auditi (`app/page.tsx`) | **KRITIK XATO** | **12 ta HTML `id`**, **4 ta `data-view`**, **11 ta CSS `class`** o'zbekcha matn almashtirish (`split().join()`) oqibatida buzilgan. |
| `public/script.js` VM runtime testi | **CRASH** | `TypeError: Cannot set properties of null (setting 'textContent') at updateBadges (public/script.js:1708:32)` — `bindEvents()` va `loadTasksFromServer()` ga yetib bormaydi. |
| `pg` OID 1082 (`DATE`) serializatsiya testi | **MA'LUMOT YO'QOTISH** | `"2026-12-29"` -> JS `Date` -> JSON `"2026-12-28T19:00:00.000Z"` -> `script.js` regex tekshiruvidan o'tmay `null` ga aylanadi. |
| Mantiqiy unit testlar (Recurrence, Chat, Zen Skip) | **4/4 BUG TASDIQLANDI** | Recurring task yo'qolishi, 31-yanvar -> 3-mart overflow, duplicate user prompt, Zen Skip cheksiz sikli amalda isbotlandi. |

---

## 3. P0 — Kritik (Blocker) Xatolar

### [BUG-01] `app/page.tsx` dagi xom matn almashtirish (`split/join`) HTML `id`, `class` va `data-view` atributlarini buzib, butun ilovani ishdan chiqaradi
- **Fayllar:** `app/page.tsx:5-127`, `app/static/vide-tasks.html`, `public/script.js:9-105, 526-582, 1561-1563, 1708`, `app/globals.css`
- **Sababi:** `getStaticAppHtml()` funksiyasi `STATIC_TEXT_REPLACEMENTS` ro'yxatidagi so'zlarni (`"today"`, `"upcoming"`, `"completed"`, `"insights"`, `"menu"`, `"schedule"`, ...) HTML teglari va atributlarini ajratmasdan butun xom HTML matni bo'ylab `html.split(from).join(to)` bilan almashtiradi.
- **Amalda tasdiqlangan buzilishlar:**
  - **12 ta HTML `id` buzilgan** (barchasi `public/script.js` da `getElementById()` orqali ishlatiladi):
    - `#badge-today` -> `#badge-bugun`
    - `#badge-upcoming` -> `#badge-yaqinlashayotgan`
    - `#badge-completed` -> `#badge-bajarilgan`
    - `#mobile-menu-btn` -> `#mobile-menyu-btn`
    - `#clear-completed-btn` -> `#clear-bajarilgan-btn`
    - `#insights-view` -> `#tahlillar-view`
    - `#nav-schedule` -> `#nav-jadval`
    - `#schedule-overlay`, `#schedule-close`, `#schedule-generate`, `#schedule-date`, `#schedule-timeline` -> `#jadval-*`
  - **4 ta `data-view` buzilgan:** `today` -> `bugun`, `upcoming` -> `yaqinlashayotgan`, `completed` -> `bajarilgan`, `insights` -> `tahlillar`.
  - **11 ta CSS klassi buzilgan:** `.mobile-menu-btn`, `.insights-view`, `.insights-grid`, `.schedule-overlay`, `.schedule-panel`, `.schedule-header`, `.schedule-title`, `.schedule-toolbar`, `.schedule-date`, `.schedule-timeline`, `.schedule-empty` -> barchasi `app/globals.css` bilan mos kelmay qolgan. Natijada `.schedule-overlay` yashirin (`display: none`) bo'lmaydi va sahifa pastida buzilgan holda ko'rinib qoladi.
- **Tasdiqlangan runtime crash (Stack Trace):**
  ```text
  TypeError: Cannot set properties of null (setting 'textContent')
      at updateBadges (public/script.js:1708:32)
      at render (public/script.js:1672:9)
      at public/script.js:526:5
  ```
  `render()` 526-qatorda yiqilgani sababli **527-qatordagi `bindEvents()` va 528-qatordagi `loadTasksFromServer()` umuman ishga tushmaydi**. Hatto `updateBadges()` tuzatilsa ham, `bindEvents()` 534-qatorda (`mobileMenuBtn.addEventListener`) va 582-qatorda (`clearCompletedBtn.addEventListener`) yana `null` crash beradi.
- **Yechim:** `STATIC_TEXT_REPLACEMENTS` ni `app/page.tsx` dan butunlay olib tashlash va o'zbekcha matnlarni to'g'ridan-to'g'ri `app/static/vide-tasks.html` ichidagi faqat ko'rinadigan matn tugunlariga (yoki React komponentlariga) yozish.

---

### [BUG-02] Next.js `strategy="afterInteractive"` va `DOMContentLoaded` poygasi sababli `public/script.js` brauzerda umuman ishga tushmasligi mumkin
- **Fayllar:** `app/page.tsx:137-138`, `public/script.js:4`
- **Sababi:**
  1. `app/page.tsx` da `/ai.js` va `/script.js` Next.js `<Script strategy="afterInteractive" />` bilan yuklanadi. Next.js bunday skriptlarni React hydration tugagandan keyin, ya'ni `DOMContentLoaded` hodisasi **allaqachon sodir bo'lib bo'lgandan keyin** DOM ga qo'shadi.
  2. `public/script.js:4` esa butun ilova kodini `document.addEventListener('DOMContentLoaded', () => { ... })` ichiga olgan va `document.readyState !== 'loading'` holatini tekshirmaydi. Natijada real brauzerda `DOMContentLoaded` hech qachon qayta chaqirilmaydi va ilova butunlay "o'lik" (interaktivsiz) holatda qoladi.
  3. Bundan tashqari, `/ai.js` va `/script.js` ikkalasi ham `afterInteractive` (async) bo'lgani uchun yuklanish tartibi kafolatlanmagan — `script.js` `ai.js` dan oldin ishga tushsa, `window.TaskFlowAI` `undefined` bo'ladi.
- **Yechim:** `public/script.js` da `if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }` patternidan foydalanish va `/script.js` ni `/ai.js` yuklangandan keyin ishga tushirish (yoki yagona modulga birlashtirish).

---

### [BUG-03] `/api/chat` — Autentifikatsiyasiz ochiq OpenRouter proksisi va cheksiz moliyaviy xarajat (Cost Drain) zaifligi
- **Fayl:** `app/api/chat/route.ts:19-61`
- **Sababi:**
  1. Endpointda **hech qanday autentifikatsiya, sessiya tekshiruvi, Origin/CSRF tekshiruvi va rate-limiting yo'q**.
  2. Eng xavflisi — 51-qatorda `body: JSON.stringify(body)` orqali foydalanuvchidan kelgan **butun JSON tanasi filtrsiz to'g'ridan-to'g'ri OpenRouter API ga uzatiladi**.
  3. Hujumchi serverning `OPENROUTER_API_KEY` kaliti hisobidan istalgan qimmat modelni (masalan, `anthropic/claude-opus-4`, `openai/o1-pro`), `max_tokens: 100000`, `n: 10` yoki boshqa parametrlarni yuborib, balansni bir necha daqiqada tugatishi mumkin.
  4. 58-qatorda `details: errorText` upstream xato tafsilotlarini foydalanuvchiga oshkor qiladi; 30-qatorda noto'g'ri JSON kelganda `400` o'rniga `500` qaytaradi.
- **Yechim:**
  - Serverda qat'iy `ALLOWED_MODELS` ro'yxatini (faqat ruxsat etilgan free/arzon modellar) majburiy qilish;
  - Faqat `messages`, `model`, `stream`, `temperature` (0..1.2), `max_tokens` (masalan `<= 1500`) maydonlarini qayta yig'ib (whitelist) uzatish;
  - IP/sessiya bo'yicha rate-limiting va `messages` uzunligi / hajmi bo'yicha cheklov qo'yish;
  - Malformed JSON uchun `400 Bad Request` qaytarish va raw upstream `errorText` ni foydalanuvchiga yubormaslik.

---

### [BUG-04] `/api/tasks` — Autentifikatsiyasiz global jadval va bitta so'rov bilan butun bazani o'chirib yuborish (`DELETE FROM tasks`)
- **Fayl:** `app/api/tasks/route.ts:100-162`, `db/schema.sql:1-15`
- **Sababi:**
  1. `tasks` jadvalida `user_id` yo'q va `/api/tasks` endpointida autentifikatsiya mavjud emas — saytga kirgan **barcha foydalanuvchilar bitta umumiy ma'lumotlar bazasini ko'radi va o'zgartiradi**.
  2. `PUT /api/tasks` (115-125-qatorlar) `body.tasks` mavjud bo'lmasa yoki bo'sh bo'lsa ham `tasks = []` deb oladi va tranzaksiya ichida `DELETE FROM tasks` bajaradi. Ya'ni internetdagi istalgan kishi `PUT /api/tasks` ga `{}` yuborib **butun ma'lumotlar bazasini 1 soniyada tozalab tashlashi mumkin**.
  3. **Tranzaksiya xavflari:** `createdAt` va `completedAt` sanalari `typeof === "string"` bilan tekshiriladi, lekin haqiqiy sana ekanligi (`!Number.isNaN(Date.parse(...))`) tekshirilmaydi — noto'g'ri sana Postgres `TIMESTAMPTZ` xatosi berib butun `PUT` ni rollback qiladi. Xuddi shunday, massivda bir xil `id` takrorlansa `PRIMARY KEY` xatosi butun saqlashni bekor qiladi.
  4. Payload hajmi cheklanmagan (DoS xavfi) va har bir vazifa alohida `INSERT` siklida (N+1 query) yoziladi.
- **Yechim:** Foydalanuvchi autentifikatsiyasi (`user_id` ustuni) qo'shish; to'liq jadvalni `DELETE FROM tasks` qilish o'rniga RESTful `POST /api/tasks`, `PATCH /api/tasks/[id]`, `DELETE /api/tasks/[id]` amallariga o'tish; `body.tasks` array ekanini qat'iy tekshirish (`400` qaytarish) va barcha maydonlarni (jumladan ISO sanalarni va dublikat ID larni) validatsiya qilish.

---

### [BUG-05] `pg` driverining `DATE` ustunini JS `Date` obyektiga aylantirishi sababli barcha `dueDate` lar jimjitlik bilan `null` ga aylanib o'chib ketadi
- **Fayllar:** `db/schema.sql:7`, `app/api/tasks/route.ts:45, 66`, `public/script.js:414, 433-439`
- **Sababi:**
  1. `db/schema.sql` da `due_date DATE` qilib belgilangan.
  2. `node-postgres` (`pg` 8.21.0) sukut bo'yicha `DATE` (OID 1082) ustunini `"YYYY-MM-DD"` satri emas, **JavaScript `Date` obyekti** sifatida qaytaradi.
  3. `GET /api/tasks` `NextResponse.json()` chaqirganda `Date` obyekti `"2026-12-28T19:00:00.000Z"` ko'rinishidagi ISO timestampga aylanadi (ustiga-ustak server vaqt zonasiga qarab 1 kunga siljishi ham mumkin).
  4. `public/script.js:414` da `normalizeTodoRecord()` faqat `/^\d{4}-\d{2}-\d{2}$/` formatini qabul qiladi — ISO timestamp bu regexdan o'tmaydi va **`dueDate: null`** ga aylanadi!
  5. Keyingi har qanday o'zgarishda `syncTasksToServer()` (`PUT /api/tasks`) bazaga `dueDate: null` yuborib, **PostgreSQL dagi barcha vazifa muddatlarini butunlay o'chirib yuboradi**.
- **Amalda tasdiqlangan test natijasi:**
  ```text
  DB value: "2026-12-29"
  pg parsed type: [object Date]
  JSON serialized (sent by GET /api/tasks): 2026-12-28T19:00:00.000Z
  Passes script.js regex /^\d{4}-\d{2}-\d{2}$/: false -> WIPED TO NULL: true
  ```
- **Yechim:** SQL so'rovida `TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date` ishlatish yoki `pg.types.setTypeParser(1082, (val) => val)` orqali `DATE` ustunini satr sifatida qaytarish.

---

## 4. P1 — Yuqori Darajali Xavfsizlik va Ma'lumot Yo'qotish Xatolari

### [BUG-06] `lib/db.ts` da TLS sertifikat tekshiruvi o'chirilgan va connection pool oqishi (leak) mavjud
- **Fayl:** `lib/db.ts:3-19`
- **Sababi:**
  - `ssl: { rejectUnauthorized: false }` PostgreSQL ulanishida TLS sertifikat tekshiruvini o'chiradi (MITM hujumiga ochiq).
  - `const connectionString = process.env.DATABASE_URL` modul yuklanganda bir marta o'qiladi.
  - `let pool: Pool | null = null` `globalThis` da keshlanmagan va `max`, `idleTimeoutMillis`, `connectionTimeoutMillis` cheklovlari yo'q — Next.js dev HMR va serverless muhitda ulanishlar tugab qolishi (`too many clients`) mumkin.
- **Yechim:** Neon uchun `sslmode=require` bilan sertifikat tekshiruvini yoqish (`rejectUnauthorized: true` yoki default TLS), `globalThis` singleton va serverless uchun past `max` (masalan `max: 5`) hamda timeout sozlamalarini qo'shish.

---

### [BUG-07] `marked.parse()` orqali `javascript:` XSS zaifligi, CSP yo'qligi va unpinned CDN skripti
- **Fayllar:** `public/script.js:1973-1979`, `app/page.tsx:133-136`, `vercel.json:9-27`
- **Sababi:**
  1. `renderMarkdown()` `marked.parse(escapeHTML(safeText))` chaqiradi. `escapeHTML` `<script>` teglarini zararsizlantirsa-da, Markdown havola sintaksisi (`[Bosing](javascript:alert(1))`) `escapeHTML` dan o'tadi va `marked.parse` uni haqiqiy `<a href="javascript:alert(1)">Bosing</a>` tegiga aylantiradi. Prompt injection orqali AI javobiga zararli `javascript:` havola kiritilishi mumkin.
  2. `vercel.json` da `Content-Security-Policy` (CSP) sarlavhasi umuman yo'q.
  3. `app/page.tsx:134` da `https://cdn.jsdelivr.net/npm/marked/marked.min.js` **versiyasiz (unpinned) va SRI (`integrity`) xeshisiz** yuklangan — CDN dagi har qanday breaking update yoki supply-chain hujumi ilovani to'g'ridan-to'g'ri buzadi.
- **Yechim:** `marked` ni npm dependency sifatida o'rnatish (yoki aniq versiya + SRI ishlatish), `DOMPurify` (yoki `marked` rendererda faqat `http://` va `https://` protokollarga ruxsat berish) bilan sanitizatsiya qilish va `Content-Security-Policy` qo'shish.

---

### [BUG-08] Omnibar (`Ctrl+K`) buyruqlari hech qachon bajarilmaydi (Silent No-Op)
- **Fayl:** `public/script.js:2153-2184`
- **Sababi:**
  ```js
  await TaskFlowAI.chatWithAI(cmd, ctx, [], {
      onChunk: (chunk, full) => { ... }
  });
  ```
  `options` obyektida **`stream: true` berilmagan**! `public/ai.js:41` da `stream` sukut bo'yicha `false`, shuning uchun `onChunk` **hech qachon chaqirilmaydi**. `chatWithAI()` ning qaytargan natijasi esa o'zgaruvchiga olinmagan va tashlab yuborilgan. Bundan tashqari, agar `stream: true` qo'shilsa ham, `onChunk` ichida `executeAiActions(actions)` ni chaqirish har bir keyingi chunkda bir xil amalni **qayta-qayta bajarib yuboradi** (masalan, bitta vazifani 10 marta qo'shadi).
- **Yechim:** `const reply = await TaskFlowAI.chatWithAI(cmd, ctx, []);` dan qaytgan yakuniy matnni `extractAiActionsFromReply(reply)` orqali bir marta parse qilib, `await executeAiActions(actions)` ni bajarish va foydalanuvchiga natija/xato haqida xabar ko'rsatish.

---

### [BUG-09] Takrorlanuvchi (Recurring) vazifalar `todos.map()` ichida yaratilib, darhol yo'qolib ketadi
- **Fayl:** `public/script.js:765-815`
- **Sababi:**
  - `toggleTodo()` 767-qatorda `todos = todos.map(...)` bajarayotganda 781-qatorda `generateRecurringTask(nextTodo)` ni chaqiradi.
  - `generateRecurringTask()` 814-qatorda `todos.push(nextTask)` qilib **eski `todos` massiviga** yangi vazifani qo'shadi.
  - `.map()` tugagach, `todos = ...` tayinlovi **yangi yaratilgan massiv bilan `todos` ni ustidan yozib yuboradi va yangi takrorlanuvchi vazifa butunlay yo'qoladi**! Shunga qaramay 793-qatorda foydalanuvchiga *"Takrorlanuvchi vazifa keyingi muddat uchun yaratildi"* degan yolg'on `alert()` chiqadi.
  - Qo'shimcha: 779-qatorda `addXP(10)` -> `save()` `.map()` tugamasdan turib chaqiriladi, ya'ni `localStorage` va serverga hali yangilanmagan eski `todos` yoziladi.
- **Yechim:** `generateRecurringTask()` yangi obyekt qaytarsin (`return nextTask`), uni `.map()` tugagandan keyin `todos.push(...)` bilan qo'shish va `addXP`/`save` ni `.map()` dan tashqarida bir marta chaqirish.

---

### [BUG-10] Multi-tab / Multi-user sinxronizatsiya poygasi va demo vazifalarning bazaga yozilib ketishi
- **Fayl:** `public/script.js:423-477`
- **Sababi:**
  - Yangi brauzerda `localStorage` bo'sh bo'lsa, 465-477-qatorlar darhol 6 ta demo vazifani (`d1..d6`) `todos` ga yozadi. Agar server bazasi bo'sh bo'lsa (`data.tasks.length === 0`), 439-qator `syncTasksToServer()` ni chaqirib, **demo vazifalarni haqiqiy production bazasiga yozib qo'yadi**.
  - `PUT /api/tasks` butun ro'yxatni almashtirgani uchun ikki tab ochiq bo'lganda bitta tabda qilingan o'zgarish ikkinchi tabdagi barcha yangi vazifalarni o'chirib yuboradi.
  - `localStorage.setItem` 5 joyda `try/catch` siz chaqirilgan (`QuotaExceededError` yoki private mode da ilova qulaydi).

---

## 5. P2 — O'rta Darajali Funksional va Mantiqiy Xatolar

### [BUG-11] AI Chatda har bir foydalanuvchi xabari OpenRouter ga 2 marta yuboriladi
- **Fayllar:** `public/script.js:1234, 1259, 1445, 1481-1488`, `public/ai.js:302-306`
- **Sababi:** `script.js` `chatHistory.push({ role: 'user', content: msg })` qilganidan keyin `TaskFlowAI.chatWithAI(userMsg, ctx, chatHistory)` ni chaqiradi. `ai.js:304-305` esa `...chatHistory.slice(-10)` dan keyin yana `{ role: 'user', content: userMessage }` ni qo'shadi. Natijada har bir so'rovda oxirgi xabar ketma-ket ikki marta yuboriladi (`["system:...", "user:Salom", "user:Salom"]`), bu token sarfini oshiradi va LLM javob sifatini pasaytiradi.

### [BUG-12] Saqlangan chat tarixi sahifa qayta yuklanganda ko'rinmaydi va `Regenerate` tugmasi crash berishi mumkin
- **Fayl:** `public/script.js:479, 1376-1390`
- **Sababi:** `chatHistory` `localStorage` dan yuklanadi (`taskflow_chat`), lekin `#ai-chat-messages` ga render qilinmaydi. Bundan tashqari, `regenBtn.onclick` `const lastUser = chatHistory.pop()` qilganda `lastUser` mavjudligini tekshirmaydi (`undefined.content` TypeError) va `aiChatMessages.removeChild(aiChatMessages.lastChild)` salomlashish xabarini o'chirib yuborishi mumkin.

### [BUG-13] Zen Flow "Skip Task" tugmasi vazifani o'tkazmaydi (cheksiz sikl)
- **Fayl:** `public/script.js:1754-1772, 1852-1865`
- **Sababi:** `zenSkipTask()` joriy vazifani `todos` oxiriga suradi, lekin `openZenFlow()` ichidagi `getNextZenTask()` barcha vazifalarni qaytadan ball (overdue/today/priority) bo'yicha saralaydi va **yana o'sha eng yuqori balli vazifani** tanlaydi (test orqali tasdiqlangan).

### [BUG-14] Zen Flow "Mark Complete" tugmasi 2 baravar XP (+20 XP) beradi
- **Fayl:** `public/script.js:1867-1871`
- **Sababi:** `zenMarkComplete()` avval `toggleTodo(zenCurrentTask.id)` ni chaqiradi (+10 XP beradi), keyin esa darhol `addXP(10)` ni yana chaqiradi (+10 XP).

### [BUG-15] 11 joyda UTC sana (`toISOString().split('T')[0]`) ishlatilgan — O'zbekiston (UTC+5) va boshqa mintaqalarda sana 1 kunga xato chiqadi
- **Fayllar:** `public/script.js:294, 301, 466, 467, 804, 1958`, `public/ai.js:191, 195, 282, 321, 380`
- **Sababi:** `toISOString()` UTC vaqtini qaytaradi. UTC+5 mintaqasida tun soat `00:00` dan `04:59` gacha `getTodayStr()` **kechagi sanani** qaytaradi. Bu "Bugun", "Muddati o'tgan", "Yaqinlashayotgan", Heatmap va AI jadval funksiyalarini buzadi.
- **Qo'shimcha (`public/ai.js:392`):** Soat `23:xx` da `generateSchedule()` AI ga `${currentHour + 1}:00` -> `"24:00 dan 22:00 gacha jadval tuz"` deb yuboradi.

### [BUG-16] `deleteTodo()` CSS `transitionend` hodisasi ishlamasa vazifani hech qachon o'chirmaydi
- **Fayl:** `public/script.js:817-824`
- **Sababi:** O'chirish faqat `transitionend` eventiga bog'langan, fallback `setTimeout` yo'q. `prefers-reduced-motion: reduce` yoqilgan foydalanuvchilarda yoki `.removing` klassida transition bo'lmaganda vazifa hech qachon o'chmaydi.

### [BUG-17] Oylik takrorlanishda sana oshib ketishi (Date Overflow)
- **Fayl:** `public/script.js:802`
- **Sababi:** `new Date("2026-01-31")` ga `d.setMonth(d.getMonth() + 1)` qilinganda JavaScript uni `2026-03-03` ga o'tkazib yuboradi (28/29-fevral o'rniga).

### [BUG-18] Inline tahrir, Kanban va List Drag-and-Drop holatlarining mos kelmasligi
- **Fayl:** `public/script.js:874-885, 1522-1535, 2109-2120`
- **Sababi:**
  - `handleEditBlur()`: foydalanuvchi vazifa sarlavhasini bo'shatib chiqsa, vazifa `todos` dan o'chiriladi, lekin `render()` chaqirilmagani uchun DOM da bo'sh qator qolib ketadi.
  - `moveTaskToStatus()` (Kanban): vazifani `Done` ustuniga olib o'tganda XP berilmaydi va takrorlanuvchi vazifa yaratilmaydi (`toggleTodo` dan farqli).
  - `enableDragAndDrop()` (List): foydalanuvchi tartibni sudrab o'zgartiradi, lekin `render()` har doim `sortMode` (sukut bo'yicha `newest` — `createdAt DESC`) bo'yicha qayta saralagani uchun qo'lda o'zgartirilgan tartib keyingi renderda yo'qoladi.

---

## 6. P3 — Past Darajali (Arxitektura, Samaradorlik va Gigiyena) Muammolar

1. **`render()` har safar butun `document.body` bo'ylab `TreeWalker` (`localizeUzUI`) yuritadi (`public/script.js:249-258, 1677`):**
   - Har bir qidiruv harfi yoki checkbox bosilganda butun sahifa matn tugunlari qayta skanerlanadi.
   - Bundan yomoni: agar foydalanuvchi `"Work"`, `"Health"`, `"Today"`, `"Done"`, `"Low"`, `"High"`, `"Cancel"` kabi inglizcha nomli vazifa yaratsa, `localizeUzUI()` foydalanuvchining o'z vazifa matnini o'zbekchaga o'zgartirib yuboradi!
2. **Windows da `npm run build` incremental Turbopack xatosi:**
   - Eski `.next` papkasi mavjud bo'lganda `npm run build` `TurbopackInternalError: failed to create junction point ... pg ... (os error 80)` bilan yiqiladi. Build skriptida `.next` ni tozalash (`rimraf .next` / `prebuild`) yoki `next.config.ts` ni tekshirish tavsiya etiladi.
3. **Katta hajmli takroriy audio fayllar (78 MB):**
   - `main/FocusSongs/` (39.02 MB, 7 ta MP3) va `public/FocusSongs/` (39.02 MB, 7 ta MP3) bir xil fayllarning to'liq dublikati. Bu Git repozitoriysi va deploy hajmini 2 baravar kattalashtiradi.
4. **`app/globals.css` murakkabligi (4 328 qator, 110.1 KB):**
   - 6 ta alohida `:root` bloki va 44 ta `!important` qoidasi mavjud — bu ustma-ust yozilgan va bir-birini bosib ketuvchi patchlar belgisidir.
5. **6 ta bloklovchi `window.alert()` chaqiruvi (`public/script.js:793, 970, 1111, 1777, 2246, 2249`):**
   - Zamonaviy toast bildirishnomalar o'rniga brauzer oqimini to'xtatuvchi `alert()` ishlatilgan.
6. **Til atributi, keraksiz fayllar va hujjat ziddiyati:**
   - `app/layout.tsx:31` da `<html lang="en">` turibdi, garchi interfeys o'zbek tilida bo'lsa (`lang="uz"` bo'lishi kerak).
   - `public/` da ishlatilmaydigan Next.js starter SVG fayllari (`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`), bo'sh `next-app/` papkasi va ildizda `build.log` fayli qolib ketgan.
   - `README.md:69` da faqat bitta kompyuterga xos WSL yo'li (`/mnt/d/PROJECTS/VideTasks/db/schema.sql`) qolib ketgan va 3-qator (`localStorage`) 65-qator (`Neon PostgreSQL`) bilan ziddiyatda.

---

## 7. Tavsiya Etiladigan Tuzatish Tartibi (Fix Roadmap)

1. **1-bosqich (Ilovani ishga tushirish — P0):**
   - `app/page.tsx` dan `STATIC_TEXT_REPLACEMENTS` ni olib tashlab, tarjimalarni to'g'ridan-to'g'ri `app/static/vide-tasks.html` matn tugunlariga ko'chirish.
   - `public/script.js` da `document.readyState` tekshiruvini qo'shish va `ai.js` -> `script.js` yuklanish tartibini kafolatlash.
   - `app/api/tasks/route.ts` da `TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date` bilan `dueDate` yo'qolishini to'xtatish.
2. **2-bosqich (Xavfsizlikni yopish — P0/P1):**
   - `/api/chat` da model whitelist, `max_tokens` cheklovi, payload filtrlash va rate-limiting joriy etish.
   - `/api/tasks` ga autentifikatsiya (`user_id`), strict validatsiya va `DELETE FROM tasks` o'rniga atomik CRUD endpointlar kiritish.
   - `lib/db.ts` da TLS sertifikat tekshiruvini yoqish va `globalThis` pool keshini qo'shish.
   - `renderMarkdown()` ga `DOMPurify` (yoki URL protokol filtri), `vercel.json` ga `CSP` qo'shish va `marked` versiyasini mahkamlash.
3. **3-bosqich (Funksional buglarni tuzatish — P1/P2):**
   - `toggleTodo` / `generateRecurringTask` (`todos.map` ichidagi `push` va oylik overflow), Omnibar (`stream`/natija qayta ishlash), duplicate chat xabari, Zen Skip/XP, lokal sana (`YYYY-MM-DD`), `deleteTodo` fallback timer va Kanban/inline-edit sinxronizatsiyasini tuzatish.
4. **4-bosqich (Tozalash va barqarorlashtirish — P3):**
   - `localizeUzUI()` ni `render()` dan olib tashlash, `main/FocusSongs` dublikatini tozalash, `html lang="uz"`, keraksiz starter SVG va `build.log` ni o'chirish, hamda asosiy oqimlar uchun avtomatlashtirilgan testlar (Playwright/Vitest) qo'shish.
