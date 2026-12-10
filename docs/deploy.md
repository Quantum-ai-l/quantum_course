# Запуск QazQuantum на сервере

Инструкция для сервера, где уже работает Docker и другие сайты. QazQuantum не занимает порты 80 и 443 и не трогает чужие контейнеры: он слушает один внутренний порт, а ваш общий прокси (Nginx, Nginx Proxy Manager, Traefik или Caddy) направляет на него домен и выдаёт HTTPS.

## Как это устроено

```
Интернет ──443──> ваш общий прокси (HTTPS) ──> web :8090 ──┬── /api/v1/*  ──> backend (FastAPI)
                                                         └── остальное  ──> frontend (Next.js, вход)

внутри своей сети Docker: db (PostgreSQL), redis, s3 (файлы), worker, sim-worker, mail
```

- Все контейнеры в проекте Docker `qazquantum`, тома называются `qazquantum_*`. С другими сайтами ничего не пересекается.
- Порт `8090` открыт только для самого сервера (`127.0.0.1`), из интернета он недоступен.
- База, Redis и хранилище файлов наружу не открыты.

| Файл | Назначение |
|---|---|
| `docker-compose.prod.yml` | сервисы для сервера |
| `docker-compose.proxy.yml` | подключение к сети прокси, если прокси работает в Docker |
| `infra/prod/Caddyfile` | внутренний разбор адресов (не HTTPS) |
| `.env.production.example` | образец настроек |

Обычный `docker-compose.yml` и `make up` на сервере **не использовать**: это режим разработки, он открывает базу в интернет и не отправляет настоящие письма.

Ниже `quantum.duckdns.org` — пример, везде подставляйте свой домен из DuckDNS.

## 1. Проверить сервер

```bash
ssh ВАШ_ПОЛЬЗОВАТЕЛЬ@IP_СЕРВЕРА

# домен смотрит на этот сервер: оба IP должны совпасть
getent hosts quantum.duckdns.org
curl -4 -s ifconfig.me; echo

# свободная память и диск: нужно около 1,5 ГБ памяти и 10 ГБ диска
free -h
df -h /

# порт 8090 свободен: команда ничего не должна вывести
ss -ltn | grep ':8090 '
```

Если порт 8090 занят, возьмите любой свободный (например 8091) и впишите его в `HTTP_PORT` в разделе 3.

Если у сервера постоянный IP, обновлять DuckDNS по расписанию не нужно: запись, которую вы уже поменяли, сохранится.

**Узнайте, какой у вас общий прокси.** От этого зависит раздел 7:

```bash
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Ports}}' | grep -E ':80->|:443->'
sudo ss -ltnp | grep -E ':(80|443) '
```

| Что увидели | Ваш прокси |
|---|---|
| контейнер с образом `jc21/nginx-proxy-manager` | Nginx Proxy Manager, раздел 7.2 |
| контейнер `traefik` | Traefik, раздел 7.3 |
| контейнер `caddy` | Caddy, раздел 7.4 |
| контейнеров на 80/443 нет, порт держит процесс `nginx` | Nginx на самом сервере, раздел 7.1 |

## 2. Код

Для закрытого репозитория серверу нужен ключ (если ключа ещё нет):

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```

Скопируйте строку в GitHub: репозиторий → Settings → Deploy keys → Add deploy key. Право на запись не включайте.

```bash
sudo mkdir -p /opt/quantum && sudo chown $USER: /opt/quantum
git clone git@github.com:Quantum-ai-l/quantum_course.git /opt/quantum
cd /opt/quantum
```

## 3. Настройки

```bash
cp .env.production.example .env.production
chmod 600 .env.production
```

Сгенерируйте три разных секрета (команду выполните для каждого):

```bash
openssl rand -hex 32
```

Откройте файл (`nano .env.production`) и заполните:

| Переменная | Что вписать |
|---|---|
| `SITE_URL` | `https://quantum.duckdns.org`, без `/` в конце |
| `HTTP_PORT` | `8090` или другой свободный порт из раздела 1 |
| `PROXY_NETWORK` | только для прокси в Docker, см. раздел 7; иначе оставить пустым |
| `POSTGRES_PASSWORD` | секрет 1 |
| `BETTER_AUTH_SECRET` | секрет 2 |
| `S3_SECRET_KEY` | секрет 3 |
| `SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD` | любые длинные пароли; нужны только для варианта Б в разделе 6 |

`POSTGRES_PASSWORD` после первого запуска в файле просто так не поменять: пароль уже записан в базу. `BETTER_AUTH_SECRET` тоже не меняйте: им зашифрованы ключи входа. Сохраните копию `.env.production` в надёжном месте.

### Почта

Сайт сам отправляет письма: подтверждение почты при регистрации, сброс пароля, ссылку для входа. Без работающей почты никто не сможет зарегистрироваться. Отправитель — `mrera000@gmail.com`.

| Переменная | Значение |
|---|---|
| `MAIL_FROM` | `mrera000@gmail.com` |
| `MAIL_DOMAIN` | `gmail.com` |
| `SMTP_RELAY_HOST` | `[smtp.gmail.com]:587` (скобки обязательны) |
| `SMTP_RELAY_USER` | `mrera000@gmail.com` |
| `SMTP_RELAY_PASSWORD` | пароль приложения, без пробелов |

Пароль приложения — не пароль от почты, а отдельный код из 16 букв:

1. Войдите в этот аккаунт Google и включите двухэтапную проверку: myaccount.google.com → Безопасность.
2. Откройте myaccount.google.com/apppasswords и создайте пароль с названием `QazQuantum`.
3. Впишите его только в `.env.production` на сервере, никуда больше.

## 4. Сокращение для команд

Все команды проекта длинные, поэтому заведём сокращение `qq`. Если прокси работает в Docker (разделы 7.2–7.4), добавляется второй файл:

```bash
# прокси на самом сервере (раздел 7.1)
echo "alias qq='docker compose --project-directory /opt/quantum --env-file /opt/quantum/.env.production -f /opt/quantum/docker-compose.prod.yml'" >> ~/.bashrc

# ИЛИ прокси в Docker (разделы 7.2–7.4)
echo "alias qq='docker compose --project-directory /opt/quantum --env-file /opt/quantum/.env.production -f /opt/quantum/docker-compose.prod.yml -f /opt/quantum/docker-compose.proxy.yml'" >> ~/.bashrc

source ~/.bashrc
```

Выполните **одну** из двух строк `echo`. Дальше `qq ps`, `qq logs` и так далее работают из любой папки и затрагивают только QazQuantum.

## 5. Сборка

```bash
qq build
```

Первый раз 5–15 минут. Сборка нагружает процессор, другие сайты в это время могут отвечать медленнее, поэтому лучше собирать, когда посетителей мало.

Предупреждение `Compiled with warnings` про `jose` и `Edge Runtime` сборке не мешает. Если сборка оборвалась на `pip install` или `pnpm install`, запустите её ещё раз: чаще всего это сбой сети. Если в выводе `Killed`, не хватает памяти, см. раздел 12.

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
scp quantum.dump files.tar.gz ВАШ_ПОЛЬЗОВАТЕЛЬ@IP_СЕРВЕРА:/opt/quantum/
```

**На сервере.** Команды удаляют базу и файлы QazQuantum на сервере, поэтому выполняйте их только при первом запуске или восстановлении из копии. Другие сайты они не затрагивают.

```bash
cd /opt/quantum
qq up -d db s3
sleep 15

# база
qq exec -T db sh -c 'dropdb -U quantum --force quantum && createdb -U quantum quantum && pg_restore -U quantum -d quantum --no-owner' < quantum.dump

# ключи и сессии зашифрованы секретом компьютера: удаляем, они создадутся заново
qq exec -T db psql -U quantum -d quantum -c 'TRUNCATE auth_sessions, auth_jwks;'

# файлы
qq stop s3
docker run --rm -v qazquantum_s3data:/data -v "$PWD:/backup" alpine sh -c 'rm -rf /data/* && tar xzf /backup/files.tar.gz -C /data'

# довести базу до версии кода и запустить всё
qq up -d
qq exec backend alembic upgrade head

rm quantum.dump files.tar.gz
```

Пользователи переносятся вместе с паролями, войти нужно заново.

### Вариант Б. Начать с данных из репозитория

Курс QC 101 из 14 занятий, устройства, глоссарий и демо-пользователи:

```bash
qq up -d
qq exec backend alembic upgrade head
qq exec backend python -m app.seed
qq exec backend sh -c 'for f in app/content/qc101/*.json; do python -m app.import_lesson "$f" || exit 1; done'
```

### Проверка без домена

```bash
qq ps                                           # все сервисы в состоянии Up
curl -s http://127.0.0.1:8090/api/v1/ready; echo # {"db":"ok","redis":"ok","s3":"ok"}
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8090/ru   # 200
```

Для прокси в Docker вместо этого: `docker run --rm --network ИМЯ_СЕТИ curlimages/curl -s http://qazquantum-web/api/v1/ready`.

## 7. Подключить домен к общему прокси

Выполните **один** подраздел, по таблице из раздела 1. Во всех вариантах прокси должен передавать заголовки `Host`, `X-Forwarded-For` и `X-Forwarded-Proto`. Без них не работает вход и не считаются лимиты запросов.

### 7.1. Nginx на самом сервере

`PROXY_NETWORK` оставьте пустым, сокращение `qq` — первый вариант из раздела 4.

```bash
sudo tee /etc/nginx/sites-available/qazquantum >/dev/null <<'EOF'
server {
    listen 80;
    server_name quantum.duckdns.org;

    # аватары, обложки, PDF занятий — до 20 МБ
    client_max_body_size 25m;

    location / {
        proxy_pass http://127.0.0.1:8090;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
EOF
sudo ln -s /etc/nginx/sites-available/qazquantum /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# сертификат Let's Encrypt; certbot сам допишет HTTPS в этот файл
sudo certbot --nginx -d quantum.duckdns.org
```

Если `certbot` не установлен: `sudo apt install -y certbot python3-certbot-nginx`. Если на сервере sites-enabled не используется, положите файл в `/etc/nginx/conf.d/qazquantum.conf`.

`X-Forwarded-For $remote_addr` сделано намеренно: так посетитель не сможет подделать свой IP и обойти лимиты.

### 7.2. Nginx Proxy Manager

1. Узнайте сеть контейнера NPM:

   ```bash
   docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' ИМЯ_КОНТЕЙНЕРА_NPM
   ```

2. Впишите её в `.env.production`: `PROXY_NETWORK=имя_сети`. Сокращение `qq` — второй вариант из раздела 4. Затем `qq up -d`.
3. В панели NPM: Hosts → Proxy Hosts → Add Proxy Host:
   - Domain Names: `quantum.duckdns.org`
   - Scheme: `http`, Forward Hostname: `qazquantum-web`, Forward Port: `80`
   - включить Block Common Exploits и Websockets Support
   - вкладка SSL: Request a new SSL Certificate, Force SSL, HTTP/2 Support
   - вкладка Advanced: `client_max_body_size 25m;`

### 7.3. Traefik

1. Узнайте сеть Traefik так же, как в 7.2, и впишите её в `PROXY_NETWORK`. Сокращение `qq` — второй вариант.
2. Посмотрите в настройках Traefik имена точки входа HTTPS (часто `websecure`) и выпуска сертификатов (часто `letsencrypt`):

   ```bash
   docker inspect ИМЯ_КОНТЕЙНЕРА_TRAEFIK | grep -E 'entrypoints|certresolver'
   ```

3. Допишите в `docker-compose.proxy.yml` у сервиса `web`, подставив эти имена и домен:

   ```yaml
       labels:
         traefik.enable: "true"
         traefik.docker.network: ${PROXY_NETWORK}
         traefik.http.routers.qazquantum.rule: Host(`quantum.duckdns.org`)
         traefik.http.routers.qazquantum.entrypoints: websecure
         traefik.http.routers.qazquantum.tls.certresolver: letsencrypt
         traefik.http.services.qazquantum.loadbalancer.server.port: "80"
   ```

4. `qq up -d`. Эту правку не коммитьте: она для одного сервера. При `git pull` git может попросить сначала её убрать: `git stash`, `git pull`, `git stash pop`.

### 7.4. Caddy в Docker

1. Сеть Caddy впишите в `PROXY_NETWORK`, сокращение `qq` — второй вариант, затем `qq up -d`.
2. Добавьте в Caddyfile общего Caddy и перезагрузите его (`docker exec ИМЯ caddy reload --config /etc/caddy/Caddyfile`):

   ```
   quantum.duckdns.org {
       request_body {
           max_size 25MB
       }
       reverse_proxy qazquantum-web:80
   }
   ```

Если общий Caddy установлен на самом сервере, а не в Docker, вместо `qazquantum-web:80` укажите `127.0.0.1:8090` и не задавайте `PROXY_NETWORK`.

## 8. Администратор

1. Откройте `https://quantum.duckdns.org`.
2. Зарегистрируйтесь своей почтой и перейдите по ссылке из письма. Если аккаунт уже перенесён с компьютера (вариант А), этот шаг не нужен.
3. Выдайте себе роль:

   ```bash
   qq exec backend python -m app.make_admin ваша@почта
   ```

4. **Обязательно** заблокируйте демо-аккаунты, у них общие тестовые пароли:

   ```bash
   qq exec -T db psql -U quantum -d quantum -c "UPDATE users SET banned_at = now() WHERE email IN ('admin@digitalem.kz','user@digitalem.kz','user2@digitalem.kz','teacher@digitalem.kz'); DELETE FROM auth_sessions WHERE user_id IN (SELECT id FROM users WHERE banned_at IS NOT NULL);"
   ```

## 9. Проверка

```bash
qq ps
curl -s https://quantum.duckdns.org/api/v1/ready; echo    # {"db":"ok","redis":"ok","s3":"ok"}
```

В браузере:

- [ ] главная открывается по HTTPS, замок в адресной строке без предупреждений;
- [ ] каталог и страница курса показывают занятия;
- [ ] регистрация присылает письмо (проверьте и папку «Спам»);
- [ ] вход по паролю и по ссылке из письма работает;
- [ ] конструктор схем считает схему;
- [ ] меню админки видно под вашим аккаунтом;
- [ ] загрузка аватара работает;
- [ ] другие сайты на сервере открываются как раньше.

## 10. Вход через Google, GitHub, Microsoft, Apple (по желанию)

Кнопка появляется, только если заданы оба ключа. В кабинете провайдера укажите адрес возврата:

```
https://quantum.duckdns.org/api/auth/callback/google
https://quantum.duckdns.org/api/auth/callback/github
https://quantum.duckdns.org/api/auth/callback/microsoft
https://quantum.duckdns.org/api/auth/callback/apple
```

Впишите ключи в `.env.production` и выполните `qq up -d`.

## 11. Резервные копии и обновление

### Копии

Скрипт копирует базу и файлы QazQuantum, хранит 14 дней. В строке `QQ=` при прокси в Docker допишите `-f docker-compose.proxy.yml`.

```bash
cat > /opt/quantum-backup.sh <<'EOF'
#!/bin/sh
set -e
cd /opt/quantum
QQ="docker compose --env-file .env.production -f docker-compose.prod.yml"
mkdir -p backups
day=$(date +%F)
$QQ exec -T db pg_dump -Fc -U quantum quantum > backups/db-$day.dump
docker run --rm -v qazquantum_s3data:/data:ro -v /opt/quantum/backups:/backup alpine tar czf /backup/files-$day.tar.gz -C /data .
find backups -type f -mtime +14 -delete
EOF
chmod +x /opt/quantum-backup.sh
/opt/quantum-backup.sh && ls -lh /opt/quantum/backups

# каждый день в 03:00
(crontab -l 2>/dev/null; echo "0 3 * * * /opt/quantum-backup.sh >> /opt/quantum/backups/backup.log 2>&1") | crontab -
```

Если на сервере уже настроено общее копирование, добавьте в него папку `/opt/quantum/backups`. Копии на том же сервере не спасут при потере диска, поэтому раз в неделю скачивайте их к себе: `scp -r ВАШ_ПОЛЬЗОВАТЕЛЬ@IP_СЕРВЕРА:/opt/quantum/backups .`

Восстановление: команды из раздела 6, вариант А, с нужными файлами копии.

### Обновление

Сначала на компьютере: коммит и `git push`. Затем на сервере:

```bash
cd /opt/quantum
/opt/quantum-backup.sh
git pull
qq build
qq run --rm backend alembic upgrade head
qq up -d
docker image prune -f
```

`docker image prune -f` удаляет только образы без имени, оставшиеся от старых сборок. Образы других сайтов, которые используются, он не трогает.

Если в обновлении изменились занятия в `backend/app/content/`, загрузите их отдельно:

```bash
qq exec backend python -m app.import_lesson app/content/qc101/05-single-gates.json
```

Загрузка заменяет все шаги этого занятия, включая правки через админку и прогресс студентов по нему.

### Откат

```bash
git log --oneline -5          # найти прежний коммит
git checkout КОММИТ
qq build && qq up -d
```

Если обновление включало миграции, восстановите также базу из копии, сделанной перед ним. Вернуться к последней версии: `git checkout main`.

## 12. Если что-то не работает

Логи: `qq logs -f --tail 100 ИМЯ`, где имя — `web`, `frontend`, `backend`, `worker`, `sim-worker`, `mail`, `db`. Логи общего прокси смотрите там, где вы их обычно смотрите.

| Признак | Где смотреть и что делать |
|---|---|
| Ошибка сертификата | сертификат выдаёт общий прокси: его логи; проверьте `getent hosts quantum.duckdns.org` |
| 502 Bad Gateway | прокси не достаёт до QazQuantum. `qq ps`; для прокси на сервере: `curl http://127.0.0.1:8090/ru`; для прокси в Docker: заданы ли `PROXY_NETWORK` и второй файл в `qq` |
| Открылся другой сайт | у прокси два правила на один домен или неверный `server_name` |
| Ошибка 500, в логах backend `column ... does not exist` | не применены миграции: `qq exec backend alembic upgrade head` |
| Вход не работает, `403 Invalid origin` | `SITE_URL` не совпадает с адресом в браузере или прокси не передаёт `Host` и `X-Forwarded-Proto` |
| После смены `SITE_URL` фронтенд ходит по старому адресу | адрес вшит в сборку: `qq build frontend && qq up -d` |
| Загрузка картинки обрывается, `413` | у прокси не задан `client_max_body_size 25m` |
| Письма не приходят | `qq logs mail` (строки `status=` и `authentication failed`), `qq logs frontend` (строки `[mail]`), `qq exec mail postqueue -p` |
| В логах mail `535 Username and Password not accepted` | для Gmail нужен пароль приложения, а не пароль от почты. После правки `SMTP_RELAY_*` пересоздайте сервис с ключом `-V`: `qq up -d --force-recreate -V mail`, иначе останется старый пароль. Затем `qq exec mail postqueue -f` |
| Симуляция висит в очереди | `qq logs sim-worker` |
| Сборка обрывается, `Killed` | не хватает памяти. Добавьте подкачку: `sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile` |
| Кончается место | `docker system df`, `docker image prune -f`, `docker builder prune -f` |

`qq down` останавливает только QazQuantum, данные сохраняются. **`qq down -v` удаляет базу и файлы QazQuantum** — не выполняйте без свежей копии. Команды `docker system prune --volumes` и `docker volume prune` на общем сервере не используйте: они удаляют данные остановленных проектов, в том числе чужих.
