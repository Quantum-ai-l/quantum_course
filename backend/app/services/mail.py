"""Тексты писем. Отправка — задачей Celery (очередь default)."""

from urllib.parse import quote

from app.core.config import get_settings

_TEXTS: dict[str, dict[str, tuple[str, str]]] = {
    "verify_email": {
        "ru": ("Подтвердите почту — DigitAlem Quantum",
               "Здравствуйте, {name}!\n\nЧтобы завершить регистрацию, откройте ссылку "
               "(действует 24 часа):\n{link}\n\nЕсли вы не регистрировались, просто "
               "проигнорируйте это письмо."),
        "kk": ("Поштаңызды растаңыз — DigitAlem Quantum",
               "Сәлеметсіз бе, {name}!\n\nТіркелуді аяқтау үшін сілтемені ашыңыз "
               "(24 сағат жарамды):\n{link}\n\nЕгер сіз тіркелмесеңіз, хатты елемеңіз."),
        "en": ("Confirm your email — DigitAlem Quantum",
               "Hello, {name}!\n\nTo finish signing up, open this link (valid for 24 hours):"
               "\n{link}\n\nIf you did not sign up, just ignore this email."),
    },
    "reset_password": {
        "ru": ("Сброс пароля — DigitAlem Quantum",
               "Здравствуйте, {name}!\n\nЧтобы задать новый пароль, откройте ссылку "
               "(действует 1 час):\n{link}\n\nЕсли вы не запрашивали сброс, ничего делать "
               "не нужно."),
        "kk": ("Құпиясөзді қалпына келтіру — DigitAlem Quantum",
               "Сәлеметсіз бе, {name}!\n\nЖаңа құпиясөз орнату үшін сілтемені ашыңыз "
               "(1 сағат жарамды):\n{link}\n\nЕгер сіз сұрамасаңыз, ештеңе істеудің қажеті жоқ."),
        "en": ("Password reset — DigitAlem Quantum",
               "Hello, {name}!\n\nTo set a new password, open this link (valid for 1 hour):"
               "\n{link}\n\nIf you did not request a reset, no action is needed."),
    },
}

_PAGES = {"verify_email": "verify-email", "reset_password": "reset-password"}


def send_email(to: str, subject: str, text: str) -> None:
    """Ставит письмо в очередь. Отдельная функция — чтобы подменять в тестах."""
    from app.workers.mail import send_email as task

    task.delay(to, subject, text)


def send_token_email(kind: str, to: str, name: str, locale: str, token: str) -> None:
    lang = locale if locale in _TEXTS[kind] else "ru"
    subject, body = _TEXTS[kind][lang]
    link = f"{get_settings().app_base_url}/{lang}/{_PAGES[kind]}?token={quote(token)}"
    send_email(to, subject, body.format(name=name, link=link))
