# Визуальные материалы

Новые фотографии, иллюстрации из фотобанков и загруженные из интернета изображения не используются.

- Геометрическая лягушка, листья и круги на воде нарисованы для проекта кодом: `mobile/src/components/PondMark.tsx`, SVG-символы в `desktop/index.html` и CSS в `desktop/styles.css`.
- Значки мобильного интерфейса — Ionicons из уже установленного `@expo/vector-icons`. Источник: https://github.com/ionic-team/ionicons. Лицензия для самостоятельной проверки: https://github.com/ionic-team/ionicons/blob/main/LICENSE.
- Миниатюры постов — пользовательские файлы из Telegram, которые приложение запрашивает через защищённый API.
- Значки запуска в `mobile/assets` и `desktop/icon.ico` воспроизводят жабку из логотипа `PondMark`: создаются локально скриптом `mobile/scripts/generate-icons.js` без сторонних изображений. Повторная генерация: `npm run generate:icons` в `mobile/`.

Анимации выполнены штатными средствами CSS и React Native Animated. Системная настройка уменьшения движения отключает декоративные анимации.
