# MOLODST TUSA

Статический сайт вечеринок. Локально: `python3 -m http.server 8080` в корне.
Деплой: push в `main` → VPS 213.136.64.174 сам делает `git pull` (cron, 5 мин), Caddy отдаёт файлы.
Контент (события, тексты, ссылки) — в `content.json`; на проде его правит Telegram-бот (`bot/`), живая копия в `/var/lib/molodost-bot`.
Схема и реестр — в репозитории `infra` (`registry/molodst-tusa.yaml`).
