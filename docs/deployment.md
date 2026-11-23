# Развёртывание публичного демо

Демо опубликовано на `alina2` в каталоге `/var/www/alinaorekhova.ru/html/vtb-garant`. Nginx обслуживает подстраницу в корне существующего лендинга. Сборка должна использовать базу `/vtb-garant/`. Маршруты после `#` обрабатывает приложение. [Открыть демо](https://alinaorekhova.ru/vtb-garant/)

## Подготовка сборки

```bash
npm ci
npm test
npm run build -- --base=/vtb-garant/
```

При установленном Playwright полный сценарий проверяется командой `npm run test:browser`. Перед публикацией проверьте, что сборка содержит только статику и синтетические пресеты. Учётные данные в артефакт не включаются. [Отчёт о проверке](testing.md)

## Загрузка через SSH

Команды выполняются из корня рабочей копии в Git Bash. Для `alina2` нужен уже настроенный SSH-доступ с проверенным ключом сервера. Сборка распаковывается вне каталога лендинга. Предыдущая версия сохраняется для отката.

```bash
(
set -euo pipefail
mkdir -p artifacts
archive=artifacts/vtb-garant-release.tar.gz
tar -czf "$archive" -C dist .
staging=$(ssh alina2 'mktemp -d /var/www/alinaorekhova.ru/.vtb-garant-XXXXXX')
[[ "$staging" =~ ^/var/www/alinaorekhova\.ru/\.vtb-garant-[[:alnum:]]+$ ]] || exit 1
scp "$archive" "alina2:$staging/release.tar.gz"
ssh alina2 bash -s -- "$staging" <<'REMOTE'
set -euo pipefail
staging=$1
target=/var/www/alinaorekhova.ru/html/vtb-garant
[[ "$staging" =~ ^/var/www/alinaorekhova\.ru/\.vtb-garant-[[:alnum:]]+$ ]]
[[ -d "$staging" && ! -L "$staging" && ! -L "$target" ]]
mkdir -m 0755 "$staging/site"
tar -xzf "$staging/release.tar.gz" -C "$staging/site"
test -f "$staging/site/index.html"
test -f "$staging/site/mobile.html"
test -d "$staging/site/assets"
find "$staging/site" -type d -exec chmod 0755 {} +
find "$staging/site" -type f -exec chmod 0644 {} +
if [[ -d "$target/assets" ]]; then
  cp -an "$target/assets/." "$staging/site/assets/"
fi
if [[ -e "$target" ]]; then
  mv -T "$target" "$staging/previous"
fi
if ! mv -T "$staging/site" "$target"; then
  if [[ -d "$staging/previous" ]]; then mv -T "$staging/previous" "$target"; fi
  exit 1
fi
printf 'Release directory: %s\n' "$staging"
REMOTE
)
```

Сохраните выведенный путь к релизу. Файлы прошлых сборок в `assets` сохраняются при переключении, чтобы уже открытые вкладки могли загрузить прежние хешированные ресурсы.

## Проверка и откат

```bash
curl -fsS https://alinaorekhova.ru/vtb-garant/ | grep -F '<title>ВТБ Гарант</title>'
curl -fsSI https://alinaorekhova.ru/vtb-garant/mobile.html
curl -fsSI https://alinaorekhova.ru/
```

Откройте приложение, прямую ссылку на этап и мобильное превью. Проверьте загрузку JavaScript, CSS и шрифта, навигацию, консоль и сохранение синтетической сделки после перезагрузки. Если проверка показала регрессию, переместите текущий каталог в отдельную папку внутри каталога релиза и верните `previous` на `/var/www/alinaorekhova.ru/html/vtb-garant`. Затем повторите HTTPS-проверку. При обычной публикации конфигурация Nginx и главная страница лендинга сохраняются.
