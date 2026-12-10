# Запуск QazQuantum на сервере

Инструкция для чистого сервера с Ubuntu 22.04 или 24.04. Все команды выполняются на сервере, если не сказано иначе.

## Что получится

```
Интернет ──443──> caddy ──┬── /api/v1/*  ──> backend (FastAPI)
                          └── всё остальное ──> frontend (Next.js, вход)

внутри сети Docker: db (PostgreSQL), redis, s3 (файлы), worker, sim-worker, mail
```

Наружу открыты только порты 80 и 443. HTTPS-сертификат выпускается и продлевается сам.

| Файл | Назначение |
|---|---|
| `docker-compose.prod.yml` | состав сервисов для сервера |
| `infra/prod/Caddyfile` | HTTPS и разбор адресов |
| `.env.production.example` | образец настроек |
| `frontend/Dockerfile` | сборка фронтенда |

Обычный `docker-compose.yml` и `make up` на сервере **не использовать**: это режим разработки, он открывает базу в интернет и не отправляет настоящие письма.

## 0. Что подготовить

| Что | Требование |
|---|---|
| Сервер | 2 ядра, 4 ГБ памяти, 30 ГБ диска, публичный IP, доступ по SSH |
| Домен | например `quantum.example.kz`. Без домена HTTPS не заработает |
| Почтовый ящик для отправки | адрес SMTP-сервера, порт 587, логин и пароль |
| Репозиторий | файлы из таблицы выше должны быть закоммичены и отправлены в GitHub |

В покое сервисы занимают около 1,1 ГБ памяти, при сборке нужно заметно больше. Если памяти только 2 ГБ, добавьте файл подкачки:

```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 1. Домен

В панели регистратора домена создайте запись:

| Тип | Имя | Значение |
|---|---|---|
| A | `quantum` (или `@` для корня) | IP сервера |

Проверка (должен показать IP сервера, обновление занимает от минут до нескольких часов):

```bash
getent hosts quantum.example.kz
```

## 2. Сервер

```bash
ssh root@IP_СЕРВЕРА

apt update && apt upgrade -y
apt install -y git ufw

# Docker вместе с docker compose
curl -fsSL https://get.docker.com | sh

# брандмауэр
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
```

Проверка: `docker compose version`.

## 3. Код

Для закрытого репозитория серверу нужен ключ:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```

Скопируйте строку в GitHub: репозиторий → Settings → Deploy keys → Add deploy key. Право на запись не включайте.

```bash
git clone git@github.com:Quantum-ai-l/quantum_course.git /opt/quantum
cd /opt/quantum
```

## 4. Настройки

```bash
cp .env.production.example .env.production
chmod 600 .env.production
```

Сгенерируйте четыре разных секрета (команду выполните для каждого):

```bash
openssl rand -hex 32
```

Откройте файл (`nano .env.production`) и заполните:

| Переменная | Что вписать |
|---|---|
| `DOMAIN` | `quantum.example.kz`, без `https://` |
| `SITE_URL` | `https://quantum.example.kz`, без `/` в конце |
| `POSTGRES_PASSWORD` | секрет 1 |
| `BETTER_AUTH_SECRET` | секрет 2 |
| `S3_SECRET_KEY` | секрет 3 |
| `SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD` | секрет 4 и ещё один; нужны только для варианта Б в разделе 6 |

`POSTGRES_PASSWORD` после первого запуска в файле просто так не поменять: пароль уже записан в базу. `BETTER_AUTH_SECRET` тоже не меняйте: им зашифрованы ключи входа. Сохраните копию `.env.production` в надёжном месте.

### Почта

Без работающей почты никто не сможет зарегистрироваться: нужно подтверждение адреса. Приложение отдаёт письма сервису `mail`, а он пересылает их через ваш SMTP-сервер.

| Переменная | Пример для Gmail |
|---|---|
| `MAIL_FROM` | `you@gmail.com` |
| `MAIL_DOMAIN` | `gmail.com` (домен из `MAIL_FROM`) |
| `SMTP_RELAY_HOST` | `[smtp.gmail.com]:587` (скобки обязательны) |
| `SMTP_RELAY_USER` | `you@gmail.com` |
| `SMTP_RELAY_PASSWORD` | пароль приложения (Аккаунт Google → Безопасность → Пароли приложений, нужна двухэтапная проверка) |

Gmail подходит для запуска и небольшого числа пользователей. Для постоянной работы лучше ящик на своём домене или почтовый сервис, с записями SPF и DKIM из его инструкции, иначе письма будут попадать в спам.

## 5. Первый запуск

Чтобы не писать длинную команду каждый раз, добавьте сокращение `dc`:

```bash
echo "alias dc='docker compose --env-file .env.production -f docker-compose.prod.yml'" >> ~/.bashrc
source ~/.bashrc
cd /opt/quantum
```

Соберите образы (первый раз 5–15 минут):

```bash
dc build
```

Предупреждение `Compiled with warnings` про `jose` и `Edge Runtime` сборке не мешает. Если сборка оборвалась на `pip install` или `pnpm install`, запустите её ещё раз: чаще всего это сбой сети.

## 6. Данные

Выберите **один** вариант.

### Вариант А. Перенести базу и файлы с компьютера (всё, что вы там вносили)

**На компьютере** с нужными данными, в папке проекта:

```bash
docker compose up -d db
docker compose exec -T db sh -c 'pg_dump -Fc -U $POSTGRES_USER $POSTGRES_DB -f /tmp/quantum.dump'
docker compose cp db:/tmp/quantum.dump quantum.dump

# загруженные файлы: обложки, аватары, PDF
docker compose stop s3
docker run --rm -v quantum-course_s3data:/data:ro -v "${PWD}:/backup" alpine tar czf /backup/files.tar.gz -C /data .
docker compose start s3
```

Команды подходят для macOS, Linux и PowerShell. Если тома `quantum-course_s3data` нет, посмотрите его имя в `docker volume ls`: оно зависит от названия папки проекта.

Отправьте оба файла на сервер:

```bash
scp quantum.dump files.tar.gz root@IP_СЕРВЕРА:/opt/quantum/
```

**На сервере.** Команды удаляют базу и файлы на сервере, поэтому выполняйте их только при первом запуске или восстановлении из копии:

```bash
cd /opt/quantum
dc up -d db s3
sleep 15

# база
dc exec -T db sh -c 'dropdb -U quantum --force quantum && createdb -U quantum quantum && pg_restore -U quantum -d quantum --no-owner' < quantum.dump

# ключи и сессии зашифрованы секретом компьютера: удаляем, они создадутся заново
dc exec -T db psql -U quantum -d quantum -c 'TRUNCATE auth_sessions, auth_jwks;'

# файлы
dc stop s3
docker run --rm -v qazquantum_s3data:/data -v "$PWD:/backup" alpine sh -c 'rm -rf /data/* && tar xzf /backup/files.tar.gz -C /data'

# довести базу до версии кода и запустить всё
dc up -d
dc exec backend alembic upgrade head

rm quantum.dump files.tar.gz
```

Пользователи переносятся вместе с паролями, войти нужно заново.

### Вариант Б. Начать с данных из репозитория

Курс QC 101 из 14 занятий, устройства, глоссарий и демо-пользователи:

```bash
dc up -d
dc exec backend alembic upgrade head
dc exec backend python -m app.seed
dc exec backend sh -c 'for f in app/content/qc101/*.json; do python -m app.import_lesson "$f" || exit 1; done'
```

## 7. Администратор

1. Откройте `https://quantum.example.kz`.
2. Зарегистрируйтесь своей почтой и перейдите по ссылке из письма. Если аккаунт уже перенесён с компьютера (вариант А), этот шаг не нужен.
3. Выдайте себе роль:

```bash
dc exec backend python -m app.make_admin ваша@почта
```

4. **Обязательно** заблокируйте демо-аккаунты, у них общие тестовые пароли:

```bash
dc exec -T db psql -U quantum -d quantum -c "UPDATE users SET banned_at = now() WHERE email LIKE '%@digitalem.kz'; DELETE FROM auth_sessions WHERE user_id IN (SELECT id FROM users WHERE banned_at IS NOT NULL);"
```

Если среди адресов `@digitalem.kz` есть настоящие сотрудники, перечислите демо-адреса по одному: `admin@`, `user@`, `user2@`, `teacher@`.

## 8. Проверка

```bash
dc ps                                             # все сервисы в состоянии Up
curl https://quantum.example.kz/api/v1/ready      # {"db":"ok","redis":"ok","s3":"ok"}
```

В браузере:

- [ ] главная открывается по HTTPS, замок в адресной строке без предупреждений;
- [ ] каталог и страница курса показывают занятия;
- [ ] регистрация присылает письмо (проверьте и папку «Спам»);
- [ ] вход по паролю и по ссылке из письма работает;
- [ ] конструктор схем считает схему;
- [ ] меню админки видно под вашим аккаунтом;
- [ ] загрузка аватара работает.

## 9. Вход через Google, GitHub, Microsoft, Apple (по желанию)

Кнопка появляется, только если заданы оба ключа. В кабинете провайдера укажите адрес возврата:

```
https://quantum.example.kz/api/auth/callback/google
https://quantum.example.kz/api/auth/callback/github
https://quantum.example.kz/api/auth/callback/microsoft
https://quantum.example.kz/api/auth/callback/apple
```

Впишите ключи в `.env.production` и выполните `dc up -d`.

## 10. Резервные копии

Скрипт копирует базу и файлы, хранит 14 дней:

```bash
cat > /opt/quantum-backup.sh <<'EOF'
#!/bin/sh
set -e
cd /opt/quantum
mkdir -p backups
day=$(date +%F)
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T db pg_dump -Fc -U quantum quantum > backups/db-$day.dump
docker run --rm -v qazquantum_s3data:/data:ro -v /opt/quantum/backups:/backup alpine tar czf /backup/files-$day.tar.gz -C /data .
find backups -type f -mtime +14 -delete
EOF
chmod +x /opt/quantum-backup.sh
/opt/quantum-backup.sh && ls -lh /opt/quantum/backups

# каждый день в 03:00
(crontab -l 2>/dev/null; echo "0 3 * * * /opt/quantum-backup.sh >> /var/log/quantum-backup.log 2>&1") | crontab -
```

Копии на том же сервере не спасут при потере диска. Раз в неделю скачивайте их к себе: `scp -r root@IP_СЕРВЕРА:/opt/quantum/backups .`

Восстановление: команды из раздела 6, вариант А, с нужными файлами копии.

## 11. Обновление

Сначала на компьютере: коммит и `git push`. Затем на сервере:

```bash
cd /opt/quantum
/opt/quantum-backup.sh
git pull
dc build
dc run --rm backend alembic upgrade head
dc up -d
docker image prune -f
```

Если в обновлении изменились занятия в `backend/app/content/`, загрузите их отдельно:

```bash
dc exec backend python -m app.import_lesson app/content/qc101/05-single-gates.json
```

Загрузка заменяет все шаги этого занятия, включая правки через админку и прогресс студентов по нему.

### Откат

```bash
git log --oneline -5          # найти прежний коммит
git checkout КОММИТ
dc build && dc up -d
```

Если обновление включало миграции, восстановите также базу из копии, сделанной перед ним. Вернуться к последней версии: `git checkout main`.

## 12. Если что-то не работает

Логи: `dc logs -f --tail 100 ИМЯ`, где имя — `caddy`, `frontend`, `backend`, `worker`, `sim-worker`, `mail`, `db`.

| Признак | Где смотреть и что делать |
|---|---|
| Сайт не открывается или ошибка сертификата | `dc logs caddy`. Проверьте DNS (раздел 1) и открытые порты 80, 443, в том числе в брандмауэре хостинга |
| 502 | `dc ps`: какой сервис не запущен, затем его логи |
| Ошибка 500 на страницах, `column ... does not exist` в логах backend | не применены миграции: `dc exec backend alembic upgrade head` |
| Письма не приходят | `dc logs mail` (строки `status=` и `authentication failed`), `dc logs frontend` (строки `[mail]`), `dc exec mail postqueue -p` |
| Вход не работает, `403 Invalid origin` | `SITE_URL` не совпадает с адресом в браузере (`www`, `http`) |
| После смены `SITE_URL` фронтенд ходит по старому адресу | адрес вшит в сборку: `dc build frontend && dc up -d` |
| Симуляция висит в очереди | `dc logs sim-worker` |
| Сборка обрывается, `Killed` | не хватает памяти: добавьте подкачку (раздел 0) |
| Кончается место | `docker system df`, `docker image prune -f`, `docker builder prune -f` |

`dc down` останавливает сервисы, данные сохраняются. **`dc down -v` удаляет базу, файлы и сертификаты** — не выполняйте без свежей копии.
