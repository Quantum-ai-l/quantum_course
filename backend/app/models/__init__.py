"""Все модели импортируются здесь, чтобы Alembic видел полную схему."""

from app.db.base import Base
from app.models.catalog import (
    Discipline,
    DisciplineAuthor,
    DisciplineTranslation,
    LearningOutcome,
    LearningOutcomeTranslation,
    Lesson,
    LessonBlock,
    LessonContent,
    LessonTerm,
    LessonTranslation,
    LibraryItem,
    Module,
    ModuleTranslation,
    Term,
    TermTranslation,
)
from app.models.circuits import Circuit, SimulationJob
from app.models.files import AuditLog, Certificate, File, Notification
from app.models.labs import (
    Device,
    DeviceRun,
    DeviceSlot,
    Lab,
    LabAnswer,
    LabAssignment,
    LabCriterion,
    LabCriterionTranslation,
    LabQuestion,
    LabQuestionTranslation,
    LabScore,
    LabSubmission,
    LabTranslation,
)
from app.models.learning import Enrollment, LessonProgress, ModuleProgress
from app.models.quizzes import (
    Quiz,
    QuizAcceptedAnswer,
    QuizAnswer,
    QuizAttempt,
    QuizOption,
    QuizOptionTranslation,
    QuizQuestion,
    QuizQuestionTranslation,
    QuizTranslation,
)
from app.models.users import (
    AuthAccount,
    AuthJwk,
    AuthSession,
    AuthVerification,
    Group,
    GroupMember,
    User,
)

__all__ = [
    "Base",
    "AuditLog", "AuthAccount", "AuthJwk", "AuthSession", "AuthVerification", "Certificate",
    "Circuit", "Device", "DeviceRun",
    "DeviceSlot", "Discipline", "DisciplineAuthor", "DisciplineTranslation", "Enrollment",
    "File", "Group", "GroupMember", "Lab", "LabAnswer", "LabAssignment", "LabCriterion",
    "LabCriterionTranslation", "LabQuestion", "LabQuestionTranslation", "LabScore",
    "LabSubmission", "LabTranslation", "LearningOutcome", "LearningOutcomeTranslation",
    "Lesson", "LessonBlock", "LessonContent", "LessonProgress", "LessonTerm",
    "LessonTranslation", "LibraryItem", "Module", "ModuleProgress", "ModuleTranslation",
    "Notification", "Quiz", "QuizAcceptedAnswer", "QuizAnswer", "QuizAttempt", "QuizOption",
    "QuizOptionTranslation", "QuizQuestion", "QuizQuestionTranslation", "QuizTranslation",
    "SimulationJob", "Term", "TermTranslation", "User",
]
