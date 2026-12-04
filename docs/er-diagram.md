# ER-диаграмма базы данных

Сгенерировано из моделей SQLAlchemy командой `python scripts/gen_er.py`. Таблиц: 53. Не редактировать вручную.

```mermaid
erDiagram
    audit_log {
        uuid actor_id FK
        text action
        text entity_type
        uuid entity_id
        jsonb data
        inet ip
        uuid id PK
        datetime created_at
    }
    auth_accounts {
        uuid user_id FK
        text provider_id
        text account_id
        text password
        text access_token
        text refresh_token
        text id_token
        datetime access_token_expires_at
        datetime refresh_token_expires_at
        text scope
        uuid id PK
        datetime updated_at
        datetime created_at
    }
    auth_jwks {
        text public_key
        text private_key
        datetime expires_at
        text alg
        text crv
        uuid id PK
        datetime created_at
    }
    auth_sessions {
        uuid user_id FK
        text token
        datetime expires_at
        text ip_address
        text user_agent
        uuid id PK
        datetime updated_at
        datetime created_at
    }
    auth_verifications {
        text identifier
        text value
        datetime expires_at
        uuid id PK
        datetime updated_at
        datetime created_at
    }
    certificates {
        uuid user_id FK
        uuid discipline_id FK
        text number
        datetime issued_at
        uuid file_id FK
        uuid id PK
    }
    circuits {
        uuid owner_id FK
        text title
        smallint num_qubits
        jsonb definition
        text qasm
        uuid lesson_id FK
        boolean is_template
        uuid id PK
        datetime updated_at
        datetime created_at
    }
    device_runs {
        uuid device_id FK
        uuid user_id FK
        uuid slot_id FK
        jsonb circuit_snapshot
        integer shots
        jsonb counts
        varchar source
        uuid raw_file_id FK
        datetime ran_at
        uuid id PK
        datetime created_at
    }
    device_slots {
        uuid device_id FK
        datetime starts_at
        datetime ends_at
        uuid group_id FK
        uuid booked_by FK
        uuid lab_id FK
        varchar status
        uuid id PK
        datetime created_at
    }
    devices {
        text name
        text model
        smallint qubits
        text technology
        varchar status
        text location
        jsonb specs
        uuid id PK
        datetime updated_at
        datetime created_at
    }
    discipline_authors {
        uuid discipline_id FK
        uuid user_id FK
        text display_name
        text role
        smallint position
        uuid id PK
    }
    discipline_translations {
        uuid discipline_id PK,FK
        text locale PK
        text title
        text summary
        text description
    }
    disciplines {
        text code
        text slug
        text level
        text direction
        smallint credits
        smallint semester
        varchar status
        uuid pdf_file_id FK
        uuid owner_id FK
        boolean sequential
        datetime published_at
        uuid id PK
        datetime updated_at
        datetime created_at
        datetime deleted_at
    }
    enrollments {
        uuid user_id PK,FK
        uuid discipline_id PK,FK
        uuid group_id FK
        varchar status
        datetime enrolled_at
        datetime completed_at
    }
    files {
        uuid owner_id FK
        text bucket
        text object_key
        text filename
        text mime_type
        bigint size_bytes
        text sha256
        uuid id PK
        datetime created_at
    }
    group_members {
        uuid group_id PK,FK
        uuid user_id PK,FK
        datetime joined_at
    }
    groups {
        text code
        text faculty
        smallint admission_year
        uuid curator_id FK
        uuid id PK
        datetime created_at
    }
    lab_answers {
        uuid submission_id PK,FK
        uuid question_id PK,FK
        text answer
        datetime updated_at
    }
    lab_assignments {
        uuid lab_id FK
        uuid group_id FK
        uuid teacher_id FK
        datetime opens_at
        datetime due_at
        uuid id PK
        datetime created_at
    }
    lab_criteria {
        uuid lab_id FK
        smallint position
        smallint max_points
        uuid id PK
    }
    lab_criterion_translations {
        uuid criterion_id PK,FK
        text locale PK
        text title
    }
    lab_question_translations {
        uuid question_id PK,FK
        text locale PK
        text text
    }
    lab_questions {
        uuid lab_id FK
        smallint position
        uuid id PK
    }
    lab_scores {
        uuid submission_id PK,FK
        uuid criterion_id PK,FK
        smallint points
    }
    lab_submissions {
        uuid lab_id FK
        uuid user_id FK
        uuid assignment_id FK
        smallint current_step
        numeric circuit_fidelity
        uuid circuit_id FK
        uuid simulation_job_id FK
        uuid device_run_id FK
        numeric fidelity
        numeric tvd
        uuid report_file_id FK
        varchar status
        datetime accepted_at
        smallint total_score
        text teacher_comment
        uuid grader_id FK
        datetime submitted_at
        datetime graded_at
        datetime updated_at
        uuid id PK
    }
    lab_translations {
        uuid lab_id PK,FK
        text locale PK
        text title
        text goal
        text instructions
    }
    labs {
        uuid discipline_id FK
        uuid lesson_id FK
        smallint number
        uuid template_circuit_id FK
        uuid reference_circuit_id FK
        boolean requires_device
        smallint min_qubits
        numeric min_fidelity
        uuid demo_device_run_id FK
        smallint max_score
        varchar status
        uuid id PK
    }
    learning_outcome_translations {
        uuid outcome_id PK,FK
        text locale PK
        text text
    }
    learning_outcomes {
        uuid discipline_id FK
        smallint position
        uuid id PK
    }
    lesson_blocks {
        uuid lesson_id FK
        text locale
        smallint position
        varchar type
        text text
        smallint heading_level
        text anchor
        boolean list_ordered
        varchar callout_kind
        text tex
        text code_qiskit
        text code_pennylane
        uuid file_id FK
        text alt
        text caption
        uuid circuit_id FK
        uuid updated_by FK
        uuid id PK
        datetime updated_at
        datetime created_at
    }
    lesson_contents {
        uuid lesson_id PK,FK
        text locale PK
        text html
        jsonb toc
        tsvector search_text
        datetime built_at
    }
    lesson_progress {
        uuid user_id PK,FK
        uuid lesson_id PK,FK
        varchar status
        text last_anchor
        boolean reached_end
        integer time_spent_sec
        datetime completed_at
        datetime updated_at
    }
    lesson_terms {
        uuid lesson_id PK,FK
        uuid term_id PK,FK
        boolean is_introduced
    }
    lesson_translations {
        uuid lesson_id PK,FK
        text locale PK
        text title
    }
    lessons {
        uuid module_id FK
        uuid discipline_id FK
        smallint number
        text slug
        smallint duration_min
        text colab_url
        varchar status
        uuid id PK
        datetime updated_at
        datetime created_at
        datetime deleted_at
    }
    library_items {
        uuid discipline_id FK
        varchar kind
        smallint position
        text authors
        text title
        text source
        smallint year
        text url
        text doi
        uuid file_id FK
        uuid id PK
    }
    module_progress {
        uuid user_id PK,FK
        uuid module_id PK,FK
        datetime unlocked_at
        datetime completed_at
    }
    module_translations {
        uuid module_id PK,FK
        text locale PK
        text title
        text description
    }
    modules {
        uuid discipline_id FK
        smallint number
        boolean is_preview
        uuid id PK
    }
    notifications {
        uuid user_id FK
        text type
        jsonb payload
        datetime read_at
        uuid id PK
        datetime created_at
    }
    quiz_accepted_answers {
        uuid question_id FK
        text text
        text locale
        uuid id PK
    }
    quiz_answers {
        uuid attempt_id PK,FK
        uuid question_id PK,FK
        uuid option_id FK
        text text_answer
        jsonb circuit_definition
        boolean is_correct
        datetime answered_at
    }
    quiz_attempts {
        uuid quiz_id FK
        uuid user_id FK
        datetime started_at
        datetime finished_at
        smallint score
        smallint max_score
        uuid id PK
    }
    quiz_option_translations {
        uuid option_id PK,FK
        text locale PK
        text text
    }
    quiz_options {
        uuid question_id FK
        smallint position
        boolean is_correct
        uuid id PK
    }
    quiz_question_translations {
        uuid question_id PK,FK
        text locale PK
        text prompt
        text explanation
    }
    quiz_questions {
        uuid quiz_id FK
        smallint position
        text kind
        boolean is_hidden
        uuid circuit_id FK
        uuid id PK
    }
    quiz_translations {
        uuid quiz_id PK,FK
        text locale PK
        text title
    }
    quizzes {
        uuid lesson_id FK
        uuid lab_id FK
        uuid module_id FK
        smallint position
        boolean is_control
        numeric pass_ratio
        boolean is_final
        uuid id PK
    }
    simulation_jobs {
        uuid user_id FK
        uuid circuit_id FK
        jsonb definition
        text engine
        integer shots
        varchar status
        jsonb result
        text error
        integer duration_ms
        datetime started_at
        datetime finished_at
        uuid id PK
        datetime created_at
    }
    term_translations {
        uuid term_id PK,FK
        text locale PK
        text term
        text definition
    }
    terms {
        text slug
        uuid id PK
        datetime updated_at
        datetime created_at
    }
    users {
        citext email
        boolean email_verified
        text full_name
        text image_url
        varchar role
        text locale
        boolean lab_access
        datetime banned_at
        uuid id PK
        datetime updated_at
        datetime created_at
    }
    users |o--o{ audit_log : actor_id
    users ||--o{ auth_accounts : user_id
    users ||--o{ auth_sessions : user_id
    disciplines ||--o{ certificates : discipline_id
    files |o--o{ certificates : file_id
    users ||--o{ certificates : user_id
    lessons |o--o{ circuits : lesson_id
    users ||--o{ circuits : owner_id
    devices ||--o{ device_runs : device_id
    files |o--o{ device_runs : raw_file_id
    device_slots |o--o{ device_runs : slot_id
    users ||--o{ device_runs : user_id
    users |o--o{ device_slots : booked_by
    devices ||--o{ device_slots : device_id
    groups |o--o{ device_slots : group_id
    labs |o--o{ device_slots : lab_id
    disciplines ||--o{ discipline_authors : discipline_id
    users |o--o{ discipline_authors : user_id
    disciplines ||--o{ discipline_translations : discipline_id
    users |o--o{ disciplines : owner_id
    files |o--o{ disciplines : pdf_file_id
    disciplines ||--o{ enrollments : discipline_id
    groups |o--o{ enrollments : group_id
    users ||--o{ enrollments : user_id
    users |o--o{ files : owner_id
    groups ||--o{ group_members : group_id
    users ||--o{ group_members : user_id
    users |o--o{ groups : curator_id
    lab_questions ||--o{ lab_answers : question_id
    lab_submissions ||--o{ lab_answers : submission_id
    groups ||--o{ lab_assignments : group_id
    labs ||--o{ lab_assignments : lab_id
    users |o--o{ lab_assignments : teacher_id
    labs ||--o{ lab_criteria : lab_id
    lab_criteria ||--o{ lab_criterion_translations : criterion_id
    lab_questions ||--o{ lab_question_translations : question_id
    labs ||--o{ lab_questions : lab_id
    lab_criteria ||--o{ lab_scores : criterion_id
    lab_submissions ||--o{ lab_scores : submission_id
    lab_assignments |o--o{ lab_submissions : assignment_id
    circuits |o--o{ lab_submissions : circuit_id
    device_runs |o--o{ lab_submissions : device_run_id
    users |o--o{ lab_submissions : grader_id
    labs ||--o{ lab_submissions : lab_id
    files |o--o{ lab_submissions : report_file_id
    simulation_jobs |o--o{ lab_submissions : simulation_job_id
    users ||--o{ lab_submissions : user_id
    labs ||--o{ lab_translations : lab_id
    device_runs |o--o{ labs : demo_device_run_id
    disciplines ||--o{ labs : discipline_id
    lessons |o--o{ labs : lesson_id
    circuits ||--o{ labs : reference_circuit_id
    circuits |o--o{ labs : template_circuit_id
    learning_outcomes ||--o{ learning_outcome_translations : outcome_id
    disciplines ||--o{ learning_outcomes : discipline_id
    circuits |o--o{ lesson_blocks : circuit_id
    files |o--o{ lesson_blocks : file_id
    lessons ||--o{ lesson_blocks : lesson_id
    users |o--o{ lesson_blocks : updated_by
    lessons ||--o{ lesson_contents : lesson_id
    lessons ||--o{ lesson_progress : lesson_id
    users ||--o{ lesson_progress : user_id
    lessons ||--o{ lesson_terms : lesson_id
    terms ||--o{ lesson_terms : term_id
    lessons ||--o{ lesson_translations : lesson_id
    disciplines ||--o{ lessons : discipline_id
    modules ||--o{ lessons : module_id
    disciplines |o--o{ library_items : discipline_id
    files |o--o{ library_items : file_id
    modules ||--o{ module_progress : module_id
    users ||--o{ module_progress : user_id
    modules ||--o{ module_translations : module_id
    disciplines ||--o{ modules : discipline_id
    users ||--o{ notifications : user_id
    quiz_questions ||--o{ quiz_accepted_answers : question_id
    quiz_attempts ||--o{ quiz_answers : attempt_id
    quiz_options |o--o{ quiz_answers : option_id
    quiz_questions ||--o{ quiz_answers : question_id
    quizzes ||--o{ quiz_attempts : quiz_id
    users ||--o{ quiz_attempts : user_id
    quiz_options ||--o{ quiz_option_translations : option_id
    quiz_questions ||--o{ quiz_options : question_id
    quiz_questions ||--o{ quiz_question_translations : question_id
    circuits |o--o{ quiz_questions : circuit_id
    quizzes ||--o{ quiz_questions : quiz_id
    quizzes ||--o{ quiz_translations : quiz_id
    labs |o--o{ quizzes : lab_id
    lessons |o--o{ quizzes : lesson_id
    modules |o--o{ quizzes : module_id
    circuits |o--o{ simulation_jobs : circuit_id
    users ||--o{ simulation_jobs : user_id
    terms ||--o{ term_translations : term_id
```
