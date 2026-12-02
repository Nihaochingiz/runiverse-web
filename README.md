# Runiverse Web

Личный журнал пробежек на React, FastAPI и PostgreSQL. Вдохновлён [Android-версией Runiverse](https://github.com/Nihaochingiz/runiverse-android).

## Запуск в WSL

Требуется Docker с Compose и доступом из WSL.

```bash
cd ~/projects/runiverse-web
docker compose up --build -d --wait
```

- [Журнал](http://localhost:8090)
- [Документация API](http://localhost:8090/docs)

Compose публикует приложение на локальном интерфейсе. Порт можно указать в `RUNIVERSE_PORT`, пароль нового тома PostgreSQL — в `POSTGRES_PASSWORD` через файл `.env`. Данные сохраняются в Docker-томе `postgres_data`.

```bash
docker compose logs -f app
docker compose down
```

## Возможности

- Пробежки с датой, дистанцией, длительностью и заметкой. История, общий километраж, время и средний темп.
- Шесть рангов от Starter до Legend. Ранг зависит от общего километража.
- Личные награды с порогом в километрах. При включённом списании доступный баланс равен сумме всех пробежек за вычетом стоимости полученных наград. Удаление полученной награды освобождает её стоимость.
- Игровой режим можно отключить. Журнал и статистика останутся доступны.

Один экземпляр приложения обслуживает один личный журнал. Авторизации и синхронизации с Android нет.

React собирается через Vite. FastAPI раздаёт сборку и API с одного адреса, Python-зависимости фиксируются в `backend/uv.lock`. PostgreSQL создаёт таблицы при первом запуске приложения.
