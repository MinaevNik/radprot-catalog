# RadProt Catalog

Каталог радиопротекторов на Node.js, Express и PostgreSQL. Данные импортируются из SQL-таблиц, которые лежат в `db/seed`.

## Быстрый старт

1. Создай PostgreSQL-базу, например `radprot`.
2. Скопируй `.env.example` в `.env` и поправь `DATABASE_URL`.
3. Установи зависимости:

```powershell
npm.cmd install
```

4. Создай таблицы и импортируй данные:

```powershell
npm.cmd run db:setup
```

5. Запусти сайт:

```powershell
npm.cmd run dev
```

Сайт будет доступен на `http://localhost:3000`.

Чтобы прогнать AI-проверку для уже существующих заявок без результата:

```powershell
npm.cmd run ai:review
```

## Ollama

AI-проверка заявок опциональна. Для включения:

1. Установи и запусти Ollama.
2. Загрузи модель, например:

```powershell
ollama pull qwen3:8b
```

3. В `.env` поставь:

```env
OLLAMA_ENABLED=true
OLLAMA_MODEL=qwen3:8b
```

Модель не публикует записи сама. Она добавляет проверку в `ai_reviews`, а финальное решение остается за модератором.
