/* ===================================
   TASKFLOW AI - OpenRouter API Module
   Uses the server-side proxy (/api/chat)
   =================================== */

const TaskFlowAI = (() => {
    const PROXY_API_URL = '/api/chat';

    const MODELS = {
        fast: 'stepfun/step-3.5-flash:free',
        reasoning: 'nvidia/nemotron-3-super-120b-a12b:free',
        chat: 'z-ai/glm-4.5-air:free',
        planner: 'nvidia/nemotron-3-super-120b-a12b:free',
    };

    const FALLBACK_CHAIN = [
        'nvidia/nemotron-3-super-120b-a12b:free',
        'stepfun/step-3.5-flash:free',
        'z-ai/glm-4.5-air:free',
    ];

    function getLocalDateStr(date = new Date()) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function normalizePriority(value) {
        const priority = String(value || '').toLowerCase();
        return ['low', 'medium', 'high'].includes(priority) ? priority : 'medium';
    }

    function normalizeCategory(value) {
        const category = String(value || '').toLowerCase();
        return ['personal', 'work', 'shopping', 'health'].includes(category) ? category : 'personal';
    }

    function normalizeDate(value) {
        return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? value : null;
    }

    async function callAPI(model, messages, options = {}) {
        if (typeof window !== 'undefined' && window.__VIDE_STATIC_MODE__) {
            throw new Error('AI xizmatlari GitHub Pages statik saytida mavjud emas. AI uchun server-side hosting talab qilinadi.');
        }

        const body = {
            model,
            messages,
            temperature: options.temperature ?? 0.7,
            max_tokens: options.max_tokens ?? 1024,
            stream: options.stream ?? false,
        };

        const externalSignal = options.signal || null;
        const internalController = new AbortController();
        const timeoutMs = options.timeout || 30000;
        const abortForwarder = () => internalController.abort();

        if (externalSignal) {
            externalSignal.addEventListener('abort', abortForwarder, { once: true });
        }

        const timeoutId = setTimeout(() => internalController.abort(), timeoutMs);

        try {
            const response = await fetch(PROXY_API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(body),
                signal: internalController.signal,
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                const errText = await response.text().catch(() => 'Unknown error');
                if (response.status === 401 || response.status === 403) {
                    throw new Error('AI provayder kaliti noto\'g\'ri yoki serverda sozlanmagan.');
                }
                if (response.status === 429) {
                    throw new Error('Juda ko\'p so\'rov yuborildi. Bir daqiqadan keyin qayta urinib ko\'ring.');
                }
                throw new Error(`API Error (${response.status}): ${errText}`);
            }

            if (options.stream) {
                if (!response.body) {
                    throw new Error('Streaming is not available for this response.');
                }

                const reader = response.body.getReader();
                const decoder = new TextDecoder('utf-8');
                let fullText = '';
                let buffer = '';

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;

                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split('\n');
                    buffer = lines.pop() || '';

                    for (const line of lines) {
                        if (line.trim() === 'data: [DONE]') {
                            return fullText;
                        }

                        if (!line.startsWith('data: ')) {
                            continue;
                        }

                        try {
                            const data = JSON.parse(line.slice(6));
                            const content = data.choices?.[0]?.delta?.content;
                            if (!content) continue;
                            fullText += content;
                            if (typeof options.onChunk === 'function') {
                                options.onChunk(content, fullText);
                            }
                        } catch {
                            // Ignore partial SSE frames.
                        }
                    }
                }

                return fullText;
            }

            const data = await response.json();
            return data.choices?.[0]?.message?.content || '';
        } catch (err) {
            clearTimeout(timeoutId);

            if (err.name === 'AbortError') {
                if (externalSignal?.aborted) {
                    throw new DOMException('Request aborted', 'AbortError');
                }
                throw new Error('AI so\'rovi vaqti tugadi. Qayta urinib ko\'ring.');
            }

            throw err;
        } finally {
            if (externalSignal) {
                externalSignal.removeEventListener('abort', abortForwarder);
            }
        }
    }

    async function callWithFallback(primaryModel, messages, options = {}) {
        const modelsToTry = [primaryModel, ...FALLBACK_CHAIN.filter(model => model !== primaryModel)];

        for (const model of modelsToTry) {
            try {
                return await callAPI(model, messages, options);
            } catch (err) {
                if (
                    err.name === 'AbortError' ||
                    /configured on the server|GitHub Pages/i.test(err.message) ||
                    /401|403|404|405|429|503/.test(err.message)
                ) {
                    throw err;
                }

                console.warn(`Model ${model} failed:`, err.message);
            }
        }

        throw new Error('AI modellari hozircha mavjud emas. Keyinroq qayta urinib ko\'ring.');
    }

    function parseAIJSON(text) {
        if (!text) throw new Error('Empty response');

        const cleaned = String(text)
            .replace(/```json\s*/gi, '')
            .replace(/```\s*/g, '')
            .trim();

        const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
        if (arrayMatch) {
            try {
                return JSON.parse(arrayMatch[0]);
            } catch {
                // Fall through.
            }
        }

        const objectMatch = cleaned.match(/\{[\s\S]*\}/);
        if (objectMatch) {
            try {
                return JSON.parse(objectMatch[0]);
            } catch {
                // Fall through.
            }
        }

        return JSON.parse(cleaned);
    }

    async function smartParseTask(userInput, options = {}) {
        const now = new Date();
        const today = getLocalDateStr(now);
        const dayOfWeek = now.toLocaleDateString('en-US', { weekday: 'long' });
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const tomorrowStr = getLocalDateStr(tomorrow);

        const messages = [
            {
                role: 'system',
                content: `Siz vazifalar ilovasi uchun o'zbek tilida ishlaydigan aqlli yordamchisiz. Bugun: ${dayOfWeek}, ${today}. Ertaga: ${tomorrowStr}.

Vazifangiz:
1. Bir nechta vazifali matnni alohida vazifalarga ajrating.
2. Har bir sarlavhani qisqa va aniq o'zbekcha amalga aylantiring.
3. Toifani aniqlang: personal, work, shopping yoki health.
4. Muhimlikni aniqlang: low, medium yoki high.
5. Muddat aniq aytilgan bo'lsa, sanani belgilang.
6. Bir jumlalik o'zbekcha tavsif qo'shing.

Faqat valid JSON qaytaring:
[{"title":"...","description":"...","category":"personal|work|shopping|health","priority":"low|medium|high","dueDate":"YYYY-MM-DD or null"}]`
            },
            { role: 'user', content: userInput }
        ];

        try {
            const result = await callWithFallback(MODELS.reasoning, messages, {
                temperature: 0.3,
                max_tokens: 800,
                ...options,
            });

            let parsed = parseAIJSON(result);
            if (!Array.isArray(parsed)) parsed = [parsed];
            if (parsed.length === 0) throw new Error('AI vazifa qaytarmadi.');

            return parsed.map(task => ({
                title: (task.title || '').trim() || userInput,
                description: (task.description || '').trim(),
                category: normalizeCategory(task.category),
                priority: normalizePriority(task.priority),
                dueDate: normalizeDate(task.dueDate),
            }));
        } catch (err) {
            console.warn('Smart parse failed:', err.message, '- using fallback');
            return [{
                title: userInput,
                description: '',
                category: 'personal',
                priority: 'medium',
                dueDate: null,
            }];
        }
    }

    async function breakdownTask(taskTitle, taskDescription = '', options = {}) {
        const messages = [
            {
                role: 'system',
                content: 'Siz vazifalarni o\'zbek tilida aniq kichik qadamlar ro\'yxatiga ajratasiz. Faqat 3-6 ta qisqa subtaskdan iborat valid JSON array qaytaring.'
            },
            {
                role: 'user',
                content: `Bu vazifani kichik qadamlarga ajrating: "${taskTitle}"${taskDescription ? `\nTafsilot: ${taskDescription}` : ''}`
            }
        ];

        try {
            const result = await callWithFallback(MODELS.reasoning, messages, {
                temperature: 0.5,
                max_tokens: 512,
                ...options,
            });

            let subtasks = parseAIJSON(result);
            if (!Array.isArray(subtasks)) subtasks = [subtasks];

            if (subtasks.length === 0) {
                throw new Error('Invalid subtask format');
            }

            return subtasks
                .map(item => typeof item === 'string' ? item : item.title || String(item))
                .slice(0, 8);
        } catch (err) {
            console.warn('Task breakdown failed:', err.message);
            throw new Error('Vazifani kichik qismlarga ajratib bo\'lmadi. Qayta urinib ko\'ring.');
        }
    }

    async function chatWithAI(userMessage, taskContext, chatHistory = [], options = {}) {
        const now = new Date();
        const today = getLocalDateStr(now);
        const dayOfWeek = now.toLocaleDateString('en-US', { weekday: 'long' });

        const systemPrompt = `Siz Vide Tasks AI yordamchisisiz. Har doim o'zbek tilida, qisqa va amaliy javob bering. Bugun: ${dayOfWeek}, ${today}.

Siz vazifalar ustida amal bajarishingiz mumkin. Amal kerak bo'lsa, javob oxiriga bitta JSON blok qo'shing:
[ACTIONS: [{"cmd":"add_task","data":{"title":"Buy milk","category":"shopping","priority":"high","dueDate":null}}]]

Qo'llab-quvvatlanadigan buyruqlar:
1. add_task -> {title, category, priority, dueDate, description}
2. delete_task -> {id}
3. toggle_task -> {id}
4. clear_completed -> {}
5. search_tasks -> {query}

Joriy vazifalar:
${taskContext}

Avval foydalanuvchiga o'zbekcha javob bering. Javobni ixcham saqlang.`;

        // Deduplicate trailing user message if caller already pushed it into chatHistory.
        const recentHistory = Array.isArray(chatHistory) ? chatHistory.slice(-10) : [];
        const lastEntry = recentHistory[recentHistory.length - 1];
        const alreadyIncludesCurrentUserMsg =
            lastEntry && lastEntry.role === 'user' && lastEntry.content === userMessage;

        const messages = [
            { role: 'system', content: systemPrompt },
            ...recentHistory,
            ...(alreadyIncludesCurrentUserMsg ? [] : [{ role: 'user', content: userMessage }]),
        ];

        try {
            return await callWithFallback(MODELS.reasoning, messages, {
                temperature: 0.6,
                max_tokens: 1200,
                ...options,
            });
        } catch (err) {
            if (err.name === 'AbortError') throw err;
            throw new Error(err.message || 'AI yordamchi vaqtincha ishlamayapti. Qayta urinib ko\'ring.');
        }
    }

    async function suggestDailyPlan(taskContext, options = {}) {
        const now = new Date();
        const today = getLocalDateStr(now);
        const dayOfWeek = now.toLocaleDateString('en-US', { weekday: 'long' });

        const messages = [
            {
                role: 'system',
                content: `Siz o'zbek tilida javob beradigan unumdorlik rejalashtiruvchisiz. Bugun: ${dayOfWeek}, ${today}. Qisqa kirish, vaqt taxmini bor 3-6 bandli ro'yxat va bitta yakuniy jumladan iborat kun rejasini tuzing. Muddati o'tgan va yuqori muhimlikdagi ishlarni ustuvor qiling.`
            },
            {
                role: 'user',
                content: `Joriy vazifalarim:\n${taskContext}\n\nKunimni rejalashtiring.`
            }
        ];

        try {
            return await callWithFallback(MODELS.planner, messages, {
                temperature: 0.6,
                max_tokens: 600,
                ...options,
            });
        } catch (err) {
            throw new Error(err.message || 'Kun rejasi yaratilmadi. Qayta urinib ko\'ring.');
        }
    }

    async function suggestTasks(taskContext, options = {}) {
        const messages = [
            {
                role: 'system',
                content: 'Foydalanuvchining joriy vazifalariga qarab 3-5 ta foydali qo\'shimcha vazifani o\'zbek tilida taklif qiling. Faqat valid JSON qaytaring: [{"title":"...","category":"personal|work|shopping|health","priority":"low|medium|high"}]'
            },
            {
                role: 'user',
                content: `Joriy vazifalarim:\n${taskContext}\n\nYoddan chiqqan bo'lishi mumkin bo'lgan tegishli vazifalarni taklif qiling.`
            }
        ];

        try {
            const result = await callWithFallback(MODELS.reasoning, messages, {
                temperature: 0.7,
                max_tokens: 512,
                ...options,
            });

            const parsed = parseAIJSON(result);
            const suggestions = Array.isArray(parsed) ? parsed : [parsed];

            return suggestions.map(task => ({
                title: (task.title || '').trim(),
                category: normalizeCategory(task.category),
                priority: normalizePriority(task.priority),
            })).filter(task => task.title);
        } catch (err) {
            throw new Error(err.message || 'Takliflar yaratilmadi. Qayta urinib ko\'ring.');
        }
    }

    async function generateSchedule(taskContext, options = {}) {
        const now = new Date();
        const isLateNight = now.getHours() >= 21;
        const targetDate = new Date(now);
        if (isLateNight) {
            targetDate.setDate(targetDate.getDate() + 1);
        }
        const targetDateStr = getLocalDateStr(targetDate);
        const dayOfWeek = targetDate.toLocaleDateString('en-US', { weekday: 'long' });
        const startHour = isLateNight ? 9 : Math.min(now.getHours() + 1, 20);
        const endHour = 22;

        const messages = [
            {
                role: 'system',
                content: `Siz o'zbek tilida javob beradigan tajribali kun rejalashtiruvchisiz. Sana: ${dayOfWeek}, ${targetDateStr}${isLateNight ? ' (ertangi kun)' : ''}.

${isLateNight ? 'Ertangi kun' : 'Bugunning qolgan qismi'} uchun real time-block jadval yarating.

Qoidalar:
1. ${String(startHour).padStart(2, '0')}:00 dan boshlang va taxminan ${endHour}:00 gacha tugating.
2. 30min, 1h, 1.5h yoki 2h kabi davomiyliklardan foydalaning.
3. Yuqori muhimlikdagi vazifalarni ustuvor qiling.
4. Qisqa tanaffuslar qo'shing.
5. O'xshash toifalarni imkon qadar guruhlang.
6. Kerak bo'lsa ovqatlanish tanaffusini qo'shing.

Faqat valid JSON qaytaring:
[{"time":"09:00","endTime":"10:00","title":"...","category":"work|personal|shopping|health|break","priority":"high|medium|low","duration":"1h","notes":"brief tip"}]`
            },
            {
                role: 'user',
                content: `Kutilayotgan vazifalarim:\n${taskContext}\n\nJadvalimni yarating.`
            }
        ];

        try {
            const result = await callWithFallback(MODELS.planner, messages, {
                temperature: 0.5,
                max_tokens: 1200,
                ...options,
            });

            let parsed = parseAIJSON(result);
            if (!Array.isArray(parsed)) parsed = [parsed];

            return parsed.map(block => ({
                time: block.time || '??:??',
                endTime: block.endTime || '',
                title: block.title || 'Nomsiz',
                category: block.category || 'personal',
                priority: normalizePriority(block.priority),
                duration: block.duration || '30min',
                notes: block.notes || '',
            }));
        } catch (err) {
            throw new Error(err.message || 'Jadval yaratilmadi. Qayta urinib ko\'ring.');
        }
    }

    function buildTaskContext(todos) {
        if (!Array.isArray(todos) || todos.length === 0) {
            return 'Hali vazifalar yo\'q.';
        }

        return todos.map(todo => {
            const status = todo.completed ? 'Bajarilgan' : (todo.inProgress ? 'Jarayonda' : 'Kutilmoqda');
            const description = todo.description || 'Tavsif yo\'q';
            const dueDate = todo.dueDate || 'Muddat yo\'q';
            const category = normalizeCategory(todo.category);
            const priority = normalizePriority(todo.priority);
            const subtaskCount = Array.isArray(todo.subtasks) ? todo.subtasks.length : 0;

            return `${todo.id} | ${status} | ${todo.title} | Toifa: ${category} | Muhimlik: ${priority} | Muddat: ${dueDate} | Kichik vazifalar: ${subtaskCount} | Tafsilot: ${description}`;
        }).join('\n');
    }

    return {
        smartParseTask,
        breakdownTask,
        chatWithAI,
        suggestDailyPlan,
        suggestTasks,
        generateSchedule,
        buildTaskContext,
    };
})();

window.TaskFlowAI = TaskFlowAI;
