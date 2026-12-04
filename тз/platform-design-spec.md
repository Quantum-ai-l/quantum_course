# Дизайн-спецификация платформы и промпты для Stitch

Версия 1 от 13.11.2026. Рабочее название платформы в макетах: **QazQuantum** (заменить, когда выберете имя).

> **Обновление 14.11.2026 (ТЗ 1.1).** Первая версия платформы открыта для всех и работает без роли преподавателя: в интерфейсе только гость, пользователь и администратор, вход — почта, ссылка на почту, Google, GitHub, Microsoft, Apple (без выбора роли и группы). Экраны преподавателя 15–17 — v2. Карта экранов и промпты ниже — исходные; при расхождении действует ТЗ (`03-ТЗ-фронтенд.md`). **Раздел 5 «Блок стиля» остаётся обязательным.**

> **Обновление 04.12.2026 (ТЗ 00 версии 1.3).** Занятие (экран 7) идёт по шагам, как на Stepik: под заголовком полоска шагов, ниже один шаг теории или один вопрос, кнопки «Назад» / «Далее»; правой колонки с оглавлением нет. Экран 8 «Самопроверка» заменён шагами-вопросами внутри занятия, по адресу экрана 8 теперь контрольный тест занятия. Промпты экранов 7 и 8 ниже — исходные; поведение и вид полоски — `03-ТЗ-фронтенд.md`, раздел 5.1.

## 1. Что мы проектируем

Не «сайт курса», а образовательную платформу: дипломная работа «Разработка образовательной платформы для обучения квантовым вычислениям с использованием устройств SpinQ», которую факультет сможет использовать для новых дисциплин.

Отсюда три требования, которых не было в первых пяти макетах:

1. **Несколько дисциплин, а не один курс.** Курс «Основы квантовых вычислений» — первая дисциплина в каталоге, а не вся система.
2. **Роли.** Гость, студент, преподаватель, администратор. У преподавателя свои экраны: группы, журнал, проверка отчётов.
3. **Практика на SpinQ.** Это отличие от IBM Quantum Learning, PennyLane Codebook и других курсов: лабораторные работы на настоящем устройстве факультета, сравнение «симулятор — устройство», отчёт. Этот блок должен быть виден на главной и в навигации.

## 2. Карта экранов

Всего 20 экранов. «MVP» — то, что нужно показать на защите; «v2» — можно показать макетом без реализации.

### A. Публичная часть

| № | Экран | Зачем | Что на экране | Этап |
|---|---|---|---|---|
| 1 | Главная | Объяснить за 10 секунд, что это и для кого | Название, тезис, 2 кнопки; три опоры (теория, симулятор, SpinQ); дисциплины; как устроено обучение; лаборатория; футер | MVP |
| 2 | Каталог дисциплин | Точка входа для новых курсов факультета | Список дисциплин с кодом, семестром, кредитами, статусом; фильтры | MVP |
| 3 | Страница дисциплины | Силлабус: студент и комиссия видят программу | Аннотация, результаты обучения, модули и занятия, лабораторные, авторы, литература, кнопки «Начать» и «Скачать PDF» | MVP |
| 4 | Вход и регистрация | Доступ к прогрессу и лабораторным | Вход по университетской почте, выбор роли при регистрации (студент указывает группу) | MVP |
| 5 | О проекте и лаборатории | Доверие: кто сделал, на каком оборудовании | Лаборатория, устройства SpinQ с характеристиками, авторы, правообладатель, контакты | MVP |

### B. Обучение (студент)

| № | Экран | Зачем | Что на экране | Этап |
|---|---|---|---|---|
| 6 | Кабинет студента | «Что мне делать сегодня» | Продолжить занятие, прогресс по дисциплинам, ближайшие дедлайны лабораторных, последние результаты тестов | MVP |
| 7 | Занятие | Главный экран, 90% времени | Навигация по курсу, текст, формулы, схема, код Qiskit/PennyLane, блоки «Аналогия», «Запомнить», термины с подсказкой, переход к тесту | MVP |
| 8 | Самопроверка | Закрепление | Один вопрос на экран, варианты, объяснение после ответа, прогресс, итог с разбором ошибок | MVP |
| 9 | Конструктор схем (песочница) | Эксперименты без кода | Палитра вентилей, линии кубитов, гистограмма результата, сфера Блоха, экспорт в Qiskit, «Отправить на SpinQ» | MVP (упрощённо) |
| 10 | Список лабораторных | Обзор практики | Работы по дисциплине: статус, срок, устройство, оценка | MVP |
| 11 | Лабораторная работа на SpinQ | Ключевое отличие платформы | Цель, шаги, схема, запуск на симуляторе, результаты с устройства, сравнение двух гистограмм, вопросы, сдача отчёта | MVP |
| 12 | Глоссарий | Простые объяснения терминов | Алфавит, поиск, термин (рус/англ), определение, в каких занятиях встречается | MVP |
| 13 | Библиотека | Литература и приложения | Учебники, статьи, инструкции по установке, версии библиотек, PDF пособия | MVP |
| 14 | Профиль и достижения | Итог обучения | Данные студента, пройденные дисциплины, оценки, сертификат о прохождении | v2 |

### C. Преподаватель и администратор

| № | Экран | Зачем | Что на экране | Этап |
|---|---|---|---|---|
| 15 | Панель преподавателя | Обзор по дисциплинам и группам | Группы, средний прогресс, отчёты на проверке, трудные вопросы тестов | MVP |
| 16 | Журнал группы | Успеваемость | Таблица «студент × занятие/лабораторная», фильтры, экспорт в Excel | MVP |
| 17 | Проверка отчёта | Оценивание лабораторных | Отчёт студента, его результаты с устройства, критерии, оценка, комментарий | v2 |
| 18 | Редактор дисциплины | Добавление новых курсов без программиста | Структура модулей и занятий, статус публикации, загрузка материалов | v2 |
| 19 | Администрирование | Пользователи и доступы | Пользователи, роли, группы, расписание устройств SpinQ | v2 |

### D. Служебное

| № | Экран | Зачем | Этап |
|---|---|---|---|
| 20 | Мобильные версии экранов 6 и 7; состояния «пусто», «ошибка», 404 | Студенты читают с телефона | MVP |

**Что нужно решить вам (влияет на макеты):**

- Как студент работает с SpinQ: очно в лаборатории по записи и потом загружает результаты (в макетах принято это), или платформа сама отправляет схему на устройство.
- Вход: только университетская почта или любая.
- Языки интерфейса: в макетах заложен переключатель ҚАЗ / РУС / ENG.

## 3. Дизайн-система

Направление: **швейцарская типографика, академическое издание**. Платформа должна выглядеть как хорошо свёрстанный научный журнал, а не как шаблон стартапа. Белый и синий остаются основой, но убираем то, что даёт «навайбкоденный» вид: градиенты, тени, большие скругления, цветные таблетки, эмодзи, пять акцентных цветов сразу.

### Цвета

| Роль | HEX | Где |
|---|---|---|
| Фон | `#FFFFFF` | Страница |
| Второй фон | `#F5F7FA` | Полосы секций, код, боковые панели |
| Чернила | `#0B1B3F` | Заголовки, шапка, футер |
| Текст | `#1F2937` | Основной текст |
| Вторичный текст | `#5B6474` | Подписи, метаданные |
| Линии | `#D5DBE5` | Разделители, рамки 1px |
| Синий | `#1D4ED8` | Ссылки, главная кнопка, активное состояние |
| Фиолетовый | `#6D28D9` | Только квантовая нотация и термины |
| Верно / ошибка | `#15803D` / `#B91C1C` | Только тесты и статусы |

Пропорция: около 85% белого и серого, 10% чернил, 5% синего. Фиолетовый — точечно.

### Шрифты (все с кириллицей)

- Заголовки: **Source Serif 4** Semibold — 48 / 36 / 28 / 22 px.
- Текст и интерфейс: **IBM Plex Sans** — 16/26 px, в занятии 18/30 px.
- Подписи разделов: IBM Plex Sans 12 px, прописные, разрядка 0.08em.
- Код, числа, нотация: **IBM Plex Mono** 14 px.

### Сетка по golden canon

Ваша картинка делит кадр на гармонические доли: 1/2, 1/3, 1/4, 1/6, 1/8, 1/12, 1/24. Stitch не умеет «читать» картинку сетки, поэтому переводим её в числа для холста 1440 px:

| Доля | px | Применение |
|---|---|---|
| 1/24 | 60 | Высота шапки, базовый модуль, шаг колонок (24 колонки по 60) |
| 1/12 | 120 | Внешние поля публичных страниц |
| 1/8 | 180 | Узкие карточки-метрики |
| 1/6 | 240 | Боковая навигация, оглавление справа |
| 1/4 | 360 | Карточка в ряду из трёх-четырёх |
| 1/3 | 480 | Иллюстрация в первом экране, боковая панель результатов |
| 1/2 | 720 | Колонка текста занятия |
| 2/3 | 960 | Рабочая область между боковыми панелями |

Правила:

- Любой блок начинается и заканчивается на линии, кратной 60 px.
- Вертикальные отступы только 8, 16, 24, 48, 96 px.
- Главный заголовок и главная кнопка первого экрана ставятся у линий 1/3 по высоте и ширине — там пересекаются диагонали канона.
- Экран занятия: 240 (навигация) + 960 (область, в ней текст 720) + 240 (оглавление) = 1440. С 04.12 — 240 (навигация) + 1200 (область шага, текст 720) = 1440, оглавления нет.

### Компоненты

- Рамки 1px `#D5DBE5` вместо теней. Радиус 4 px.
- Кнопки высотой 44 px: главная — синяя заливка; вторая — контур чернилами.
- Иконки линейные, толщина 1.5 px, без заливки.
- Иллюстрации только технические: схемы цепей, сфера Блоха, гистограммы — тонкими линиями чернилами и синим. Никаких стоковых фото и 3D-картинок.
- Таблицы: без вертикальных линий, шапка прописными 12 px.

## 4. Как работать со Stitch

1. Каждый промпт = **блок стиля** (раздел 5) + промпт экрана (раздел 6). Блок стиля вставляйте каждый раз: Stitch между экранами теряет стиль.
2. Начните с экрана 7 «Занятие». Когда он получится, остальные экраны генерируйте в том же проекте.
3. Правки — по одной за раз: «make the sidebar exactly 240px», «remove all shadows».
4. Режим Desktop, ширина 1440.
5. После генерации экспортируйте в Figma, положите поверх картинку golden canon grid (растянуть на 1440×810, прозрачность 10–15%) и выровняйте блоки по линиям вручную.

## 5. Блок стиля (вставлять в начало каждого промпта)

```
DESIGN SYSTEM — apply strictly, do not improvise.
Product: "QazQuantum", a university platform for teaching quantum computing with real SpinQ desktop quantum computers. Audience: students and lecturers of an IT faculty.
Look: Swiss editorial, academic. It should look like a well-typeset scientific journal or university press, NOT like a SaaS startup template.
Canvas: desktop 1440px. Grid: 24 columns of 60px. Every block width is one of 240, 360, 480, 720, 960, 1200px. Vertical spacing only 8, 16, 24, 48, 96px.
Colors: background #FFFFFF; alt surface #F5F7FA; ink #0B1B3F for headings, header text and footer; body text #1F2937; muted text #5B6474; hairlines #D5DBE5; primary blue #1D4ED8 for links, primary buttons and active states; violet #6D28D9 ONLY for quantum notation like |ψ⟩ and highlighted terms; green #15803D and red #B91C1C only for correct/incorrect states. No other colors.
Typography: headings Source Serif 4 Semibold (48/36/28/22px); body and UI IBM Plex Sans 16px/26px; section labels IBM Plex Sans 12px uppercase with 0.08em letter spacing; code, numbers and notation IBM Plex Mono 14px.
Shapes: 1px hairline borders instead of shadows; corner radius 4px; no gradients, no glassmorphism, no drop shadows, no pill badges, no emoji, no stock photos, no 3D illustrations. Icons: thin line icons, 1.5px stroke. Illustrations: only technical line drawings (quantum circuits, Bloch sphere, histograms) in ink and blue.
Buttons: 44px high; primary = solid blue with white text; secondary = 1px ink outline.
Tables: no vertical lines, uppercase 12px header row, hairline row dividers.
Header (60px high, white, hairline bottom border): wordmark "QazQuantum" at left; navigation "Дисциплины", "Лабораторные", "Конструктор схем", "Глоссарий", "Библиотека"; at right a language switch "ҚАЗ / РУС / ENG", search icon and "Войти" button.
All interface text in Russian with correct Cyrillic.
```

## 6. Промпты экранов

### 1. Главная

```
Screen: public landing page. Outer margins 120px, content width 1200px.
1. Hero, 600px high: on the left (720px wide) a 12px uppercase label "Образовательная платформа · КазНУ", headline in serif 48px "Квантовые вычисления: от теории к настоящему кубиту", one paragraph of muted text (max 3 lines), buttons "Перейти к дисциплинам" (primary) and "О лаборатории" (secondary). On the right (480px wide) a precise thin-line drawing of a Bloch sphere with a state vector in blue and the label |ψ⟩ in violet. No background color, no gradient.
2. A hairline-separated row of four numbers in mono type with labels: "14 занятий", "8 лабораторных работ", "3 кубита SpinQ", "2 библиотеки: Qiskit и PennyLane".
3. Section "Как устроено обучение": three columns of 360px separated by hairlines, numbered 01, 02, 03 in mono: "Теория" (понятные объяснения и схемы), "Симулятор" (конструктор схем и код в браузере), "Устройство SpinQ" (лабораторные работы на настоящем квантовом компьютере).
4. Section "Дисциплины": a table-like list of 3 rows: course code, title in serif, semester, credits, status ("Открыта" / "Скоро"), arrow link.
5. Section "Лаборатория" on #F5F7FA band: left 720px text about the quantum lab and SpinQ devices, right 480px a line drawing of a desktop quantum computer.
6. Footer in ink #0B1B3F with white text: "© 2026 ТОО DigitAlem", links, contacts.
```

### 2. Каталог дисциплин

```
Screen: course catalog. Outer margins 120px.
Page title in serif 36px "Дисциплины" with a muted one-line description. Below, a filter row: search field (480px), dropdowns "Уровень", "Семестр", "Язык".
Main content: a list of 5 disciplines, each a full-width row with hairline dividers (not cards): mono course code like "QC 101", title in serif 22px (first: "Основы квантовых вычислений: от кубита до квантовых нейросетей"), two-line description, metadata columns "14 занятий", "8 лабораторных", "5 кредитов", "Русский", status text "Открыта" in blue or "Скоро" in muted, and a text link "Открыть →".
Other example titles: "Квантовые алгоритмы", "Квантовое машинное обучение", "Квантовая криптография", "Практикум на SpinQ".
```

### 3. Страница дисциплины

```
Screen: course syllabus page. Layout: main column 720px at left margin 120px, sticky side panel 360px at right.
Main column: breadcrumb; mono code "QC 101"; serif 36px title "Основы квантовых вычислений"; annotation paragraph; section "Результаты обучения" as a numbered list of 5 outcomes; section "Программа" as 4 modules, each a hairline-bordered block with module number, title and its lessons as rows (number, title, tags in plain muted text: "теория", "Qiskit", "PennyLane", "тест", duration); section "Лабораторные работы" as rows with device name "SpinQ Gemini"; section "Авторы" as plain names with roles; section "Литература".
Side panel (hairline border, no shadow): progress "0 из 14 занятий" with a thin 2px progress line, primary button "Начать обучение", secondary button "Скачать PDF пособия", then a definition list: "Уровень: начальный", "Объём: 5 кредитов", "Язык: русский", "Версии: Qiskit 2.x, PennyLane 0.4x", "Обновлено: 13.11.2026".
```

### 4. Вход и регистрация

```
Screen: sign-in page. Two halves of 720px each.
Left half on ink #0B1B3F: wordmark in white, serif 36px white line "Платформа квантового образования", and a thin white line drawing of a 3-qubit circuit.
Right half white, form 360px wide centered: tabs "Вход" and "Регистрация" as underlined text tabs; fields with visible labels above them "Университетская почта" and "Пароль"; link "Забыли пароль?"; primary button "Войти" full width; divider; secondary button "Войти через университетский аккаунт". Under the form, a muted note about registration: role choice "Студент" or "Преподаватель" as two radio options and a field "Группа".
Do not show the main navigation header on this screen.
```

### 5. О проекте и лаборатории

```
Screen: about page. Outer margins 120px.
Title in serif 36px "О платформе и лаборатории". Lead paragraph 720px wide.
Section "Оборудование": a table with hairline rows: device name ("SpinQ Gemini Mini", "SpinQ Triangulum"), number of qubits (2, 3), technology ("ЯМР"), operating temperature ("комнатная"), use in courses. Next to it (480px) a thin-line drawing of a desktop NMR quantum computer.
Section "Как проходит лабораторная работа": 4 numbered steps in a row of 4 columns.
Section "Авторы": list of names "Дарибаев, Шинасылов, Муханбет, Азатбекулы, Сарсенбай" with roles as plain text, no avatars.
Section "Правообладатель и контакты": "ТОО DigitAlem", address, e-mail. Footer in ink.
```

### 6. Кабинет студента

```
Screen: student dashboard, signed-in state (header shows user name instead of "Войти"). Layout: left navigation 240px on #F5F7FA with items "Обзор", "Мои дисциплины", "Лабораторные", "Результаты", "Профиль"; main area 1200px with 60px padding.
Main area: greeting in serif 28px "Продолжим, Ернар"; a wide hairline block "Продолжить": lesson "Занятие 5. Однокубитные вентили", thin progress line 40%, primary button "Продолжить".
Below, two columns (720px and 360px). Left: "Мои дисциплины" as rows with title, "5 из 14 занятий", 2px progress line, last activity date. Right: "Ближайшие сроки" as a list of lab works with dates in mono, and "Последние тесты" as rows with score like "6 / 7".
At the bottom a row of four plain metrics in mono numerals with labels: "Занятий пройдено", "Тестов сдано", "Лабораторных сдано", "Часов на платформе". No charts, no colored cards.
```

### 7. Занятие (главный экран, начинать с него)

```
Screen: lesson reader "Занятие 2. Что такое кубит". Three columns: left course navigation 240px on #F5F7FA; center work area 960px with a 720px text column; right sticky table of contents 240px.
Left navigation: course title, 4 collapsible modules, 14 lessons with mono numbers; completed lessons have a small check mark, the current lesson is marked by a 2px blue line at left and ink text.
Center, in order:
- breadcrumb and 12px uppercase label "Модуль 1 · Занятие 2"; serif 36px title; muted line "25 минут · теория, код, тест".
- "Цели занятия": a block with a 2px blue left rule and 3 list items.
- Section "Теория": body text 18px/30px, max 720px wide; one term in the text highlighted in violet with a dotted underline and an open tooltip showing its short definition; a centered formula in mono "|ψ⟩ = α|0⟩ + β|1⟩".
- "Аналогия": block with 2px violet left rule on #F5F7FA.
- Figure: thin-line Bloch sphere, with caption "Рисунок 1. Сфера Блоха" in muted 14px.
- "Схема цепи": a quantum circuit drawing in a hairline frame and a numbered step-by-step explanation.
- Code block with two text tabs "Qiskit" and "PennyLane", light #F5F7FA background, mono 14px, line numbers, "Копировать" link and a secondary button "Открыть в Colab"; below it an output histogram with two thin blue bars.
- "Попробуйте изменить": block with 3 short tasks.
- "Что важно запомнить": block with a 2px ink left rule and 4 points.
- Bottom: primary button "Перейти к самопроверке" and links "← Занятие 1" / "Занятие 3 →".
Right column: "На этой странице" list of sections with the current one in blue, and below it "Термины занятия" list.
```

### 8. Самопроверка

```
Screen: quiz inside a lesson. Same left navigation 240px as the lesson screen; center column 720px.
Top: label "Самопроверка · Занятие 2", a thin 2px progress line and text "Вопрос 3 из 6".
Question in serif 22px: "Кубит в состоянии 0.8|0⟩ + 0.6|1⟩. С какой вероятностью выпадет 0?" Four answer options as full-width rows with hairline borders, letter in mono (А, Б, В, Г) and text. State shown: the user picked a wrong option (red 1px border, small cross icon), the correct one has a green 1px border and check icon. Below, an explanation block with a 2px green left rule: "Вероятность равна квадрату амплитуды: 0.8² = 0.64." Buttons: secondary "Назад", primary "Следующий вопрос".
Right side panel 360px: "Итог" preview with a list of question numbers marked correct or incorrect.
```

### 9. Конструктор схем

```
Screen: quantum circuit composer (sandbox). Full-width app layout below the 60px header.
Left panel 240px "Вентили": a grid of square 48px gate tiles with hairline borders and mono letters: H, X, Y, Z, S, T, RX, RY, RZ, CNOT, CZ, Toffoli, and "Измерение"; grouped under labels "Однокубитные", "Многокубитные", "Измерение".
Center 720px: toolbar with circuit name field, "Кубитов: 3" stepper, buttons "Очистить", secondary "Экспорт в Qiskit", primary "Запустить". Canvas: three horizontal qubit wires labeled q0, q1, q2 in mono, with gates placed on them: H on q0, CNOT from q0 to q1, CNOT from q1 to q2, measurements at the end. Thin ink lines, gates as outlined squares, control dots and target circles drawn precisely.
Right panel 480px "Результаты": tabs "Гистограмма", "Вектор состояния", "Сфера Блоха"; a histogram with thin blue bars for states 000 and 111 near 50% each and mono axis labels; "Shots: 1024"; below it a generated code block in mono; at the bottom a hairline block "Устройство SpinQ: свободно" with a secondary button "Отправить на SpinQ".
```

### 10. Список лабораторных

```
Screen: lab works list for the course "Основы квантовых вычислений". Left navigation 240px as in the student dashboard; main area 1200px.
Title serif 36px "Лабораторные работы", muted description that works are done on SpinQ devices in the faculty lab.
A table with hairline rows and uppercase 12px header: "№", "Работа", "Занятие", "Устройство", "Срок", "Статус", "Оценка". 8 rows, for example "Состояния Белла на двух кубитах", "Алгоритм Дойча", "Алгоритм Гровера на 2 кубитах", "Квантовая телепортация". Statuses as plain colored text with a small dot: "Не начата" muted, "В работе" blue, "На проверке" ink, "Зачтена" green. Dates and grades in mono.
Above the table a hairline block "Запись в лабораторию": next free slot date and a secondary button "Выбрать время".
```

### 11. Лабораторная работа на SpinQ

```
Screen: lab work page "Лабораторная работа 3. Состояния Белла на SpinQ". Left: vertical stepper 240px with steps "1 Цель и теория", "2 Схема", "3 Симулятор", "4 Устройство SpinQ", "5 Анализ", "6 Отчёт"; step 5 is active. Main area 960px, right info panel 240px.
Main area for step 5 "Анализ": two histograms side by side, 480px each, in hairline frames: left "Идеальный симулятор" with bars only at 00 and 11; right "Устройство SpinQ Gemini" with bars at 00 and 11 plus small bars at 01 and 10. Thin blue bars, mono axis labels. Under them a comparison table: state, simulator probability, device probability, difference. Then a metric line in mono "Точность (fidelity): 0.93".
Below: "Вопросы для анализа" with two questions and text areas with visible labels.
Bottom: secondary "Назад", primary "Перейти к отчёту".
Right info panel: "Устройство: SpinQ Gemini, 2 кубита", "Дата запуска", "Shots: 1024", "Срок сдачи", "Преподаватель", and a link "Методические указания (PDF)".
```

### 12. Глоссарий

```
Screen: glossary. Outer margins 120px.
Title serif 36px "Глоссарий" and a search field 480px. A sticky horizontal alphabet index in mono: Cyrillic letters А–Я then A–Z, active letter in blue with a 2px underline.
Content in two columns: left 240px shows a large serif letter for the current group; right 960px lists terms as rows with hairline dividers: the term in serif 22px, the English equivalent in muted text ("Суперпозиция — Superposition"), a definition of 1–2 lines in plain language, and a muted line "Занятия: 2, 5, 8" with numbers as links. Show about 8 terms: "Амплитуда", "Вентиль Адамара", "Декогеренция", "Запутанность", "Кубит", "Суперпозиция", "Сфера Блоха", "Транспиляция".
```

### 13. Библиотека

```
Screen: library. Outer margins 120px. Title serif 36px "Библиотека".
Text tabs: "Литература", "Приложения", "Пособие".
Tab "Литература" shown: left filter column 240px with checkboxes "Учебники", "Статьи", "Онлайн-ресурсы" and course filter; right 960px a numbered bibliography in academic citation style with hairline dividers, each item with authors, title in ink, source in muted italics, year in mono and a small "DOI" or "Открыть" link.
Below, section "Приложения" as 4 rows: "Установка библиотек", "Версии библиотек" (with mono versions "qiskit 2.6", "pennylane 0.45"), "Работа с IBM Quantum", "Частые ошибки".
A hairline block at the bottom: "Электронное учебное пособие, PDF, 100 страниц" with a primary button "Скачать".
```

### 14. Профиль и достижения

```
Screen: student profile. Left navigation 240px as in the student dashboard; main area.
Top block: name in serif 28px, muted lines "Группа", "Факультет информационных технологий", e-mail; secondary button "Редактировать". No avatar photo, use initials in a 60px outlined square.
Section "Дисциплины": table with course, progress, average test score, labs passed, final grade in mono.
Section "Сертификаты": one row with a small thin-line preview of a certificate, title "Основы квантовых вычислений", date, number in mono and a secondary button "Скачать PDF".
Section "Настройки": language, notification toggles, password change link.
```

### 15. Панель преподавателя

```
Screen: lecturer dashboard. Left navigation 240px on #F5F7FA: "Обзор", "Группы", "Проверка отчётов", "Дисциплины", "Расписание лаборатории". Main area 1200px.
Title serif 28px "Обзор". Row of four plain metrics in mono numerals with hairline separators: "Студентов: 86", "Групп: 4", "Отчётов на проверке: 12", "Средний балл тестов: 78%".
Two columns (720px and 360px). Left: table "Группы" with group name, course, students, average progress as a 2px line with percent, link "Журнал →". Under it "Трудные вопросы": list of quiz questions with the lowest share of correct answers, percent in mono.
Right: "На проверке" list of submitted lab reports with student name, lab title, date, link "Проверить"; and "Лаборатория сегодня": time slots with group names.
```

### 16. Журнал группы

```
Screen: gradebook for a group. Left navigation 240px as in the lecturer dashboard. Main area.
Title serif 28px "Журнал · группа ИС-22-1 · Основы квантовых вычислений". Toolbar: search by name, dropdown "Модуль", toggle "Тесты / Лабораторные", secondary button "Экспорт в Excel".
A dense table: first sticky column with numbered student names (12 rows), then narrow columns for lessons 1–14 with quiz scores in mono (for example "6/7"), then columns Л1–Л8 for labs with grades, then "Итог". Empty cells show a muted dash. Low scores in red text, no colored cell backgrounds. Hairline row dividers, no vertical lines. A summary row "Среднее" at the bottom.
```

### 17. Проверка отчёта

```
Screen: lab report review. Two columns: left 720px the student's report, right 480px grading panel; 240px lecturer navigation hidden, show a back link "← К списку отчётов".
Left: header with student name, group, lab title and submission date; the report content: circuit drawing, two histograms (simulator and SpinQ device), comparison table, the student's written answers.
Right panel (hairline border): "Критерии" as a list of 4 criteria each with a score input out of a maximum in mono; total "17 / 20"; field with visible label "Комментарий преподавателя"; secondary button "Вернуть на доработку" and primary button "Зачесть".
```

### 18. Редактор дисциплины

```
Screen: course editor for lecturers. Left 360px: course structure tree with modules and lessons, drag handles, status dots "Черновик" / "Опубликовано", link "+ Добавить занятие". Right 960px: lesson settings form with visible labels: "Название", "Модуль", "Длительность", checkboxes for lesson parts ("Теория", "Схема", "Код Qiskit", "Код PennyLane", "Тест", "Лабораторная"), a file upload area with hairline dashed border "Загрузить файл занятия (.qmd)", a preview pane of the rendered lesson, and buttons secondary "Сохранить черновик", primary "Опубликовать".
```

### 19. Администрирование

```
Screen: admin area. Left navigation 240px: "Пользователи", "Группы", "Дисциплины", "Устройства", "Журнал действий". Shown: "Пользователи".
Toolbar: search, role filter, primary button "Добавить пользователя". Table: name, e-mail, role ("Студент", "Преподаватель", "Администратор"), group, last sign-in in mono, status, actions menu.
Below, block "Устройства SpinQ": two rows with device name, qubits, state ("Свободно", "Занято до 14:30", "Калибровка"), today's load, link "Расписание".
```

### 20. Мобильные версии и состояния

```
Mobile 390px version of the lesson reader. Header 56px with a menu icon, wordmark and search icon. Course navigation becomes a bottom sheet opened by a sticky bottom bar button "Содержание курса". Text 17px/28px with 20px side margins. Code block scrolls horizontally. Formula centered. Blocks "Аналогия" and "Что важно запомнить" keep their 2px left rules. Sticky bottom bar: "← Назад", progress "2 / 14", "Далее →". Touch targets at least 44px.
```

```
Mobile 390px version of the student dashboard: "Продолжить" block first, then disciplines as stacked rows, then deadlines. Bottom navigation with 4 items: "Обзор", "Дисциплины", "Лабораторные", "Профиль" with line icons and labels.
```

```
Three small desktop states on one screen, 480px each: empty state "У вас пока нет дисциплин" with a thin-line icon and primary button "Открыть каталог"; error state "Не удалось загрузить результаты с устройства" with button "Повторить"; 404 page with large mono "404", serif line "Страница не найдена" and a link to the home page.
```

## 7. Что придётся исправлять вручную после Stitch

Stitch даёт черновик. Типичные места, которые нужно проверить на каждом экране:

1. **Сетка.** Ширины блоков почти никогда не попадают точно в 240/360/480/720/960. Выравнивать по наложенной сетке в Figma.
2. **Вертикальный ритм.** Отступы получаются случайными (13, 22, 37 px). Привести к 8/16/24/48/96.
3. **Шрифты и кириллица.** Stitch может подставить Inter или шрифт без кириллицы. Проверить, что стоят Source Serif 4, IBM Plex Sans, IBM Plex Mono.
4. **Лишние цвета и эффекты.** Удалять тени, градиенты, скругления больше 4 px, цветные таблетки, эмодзи.
5. **Шапка и футер.** На разных экранах получаются разными. Сделать один компонент и заменить везде.
6. **Квантовые схемы и графики.** Сгенерированные схемы физически бессмысленны. Заменить настоящими рисунками из Qiskit (они уже есть в пособии) и перерисовать их в тонких линиях.
7. **Формулы и нотация.** Проверить символы |ψ⟩, α, β, √; в реализации формулы рендерить через KaTeX.
8. **Тексты.** Русский текст местами с ошибками или обрезан. Вычитать.
9. **Контраст и состояния.** Текст не светлее `#5B6474` на белом. Дорисовать состояния наведения, фокуса, отключённой кнопки — Stitch их не делает.
10. **Одинаковые компоненты.** Кнопки, поля, таблицы, блоки с левой линейкой должны совпадать на всех экранах. Собрать их в Figma как компоненты.

Порядок работы: экран 7 → 3 → 6 → 11 → 9 → 1, затем остальные.
