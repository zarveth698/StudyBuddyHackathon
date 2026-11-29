# Study Buddy — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Owner Isolation (PII & Private Study Data)**: No authenticated user may read, list, create, update, or delete another user's profile, documents, page chunks, quizzes, flashcards, chat messages, or Storage PDF files.
2. **Authenticated Non-Anonymous Identity**: All Firestore and Storage operations require `request.auth != null`, a non-anonymous sign-in provider (`sign_in_provider != 'anonymous'`), and a valid account email claim matching the owner `{userId}`.
3. **Referential Integrity**: Every `StudyQuiz` created at `/users/{userId}/quizzes/{quizId}` must reference an existing parent document at `/users/{userId}/documents/{documentId}`. Every subcollection item (`pageChunks`, `flashcards`, `chatMessages`) must match its parent `{userId}` and `{docId}` path variables and verify parent document existence.
4. **Immutability & Temporal Integrity**: `userId`, `documentId`, `uid`, and `createdAt` are immutable after creation. All `createdAt` (on create) and `updatedAt` (on create & update) timestamps must strictly equal `request.time`.
5. **Terminal State Locking**: Once a `StudyQuiz` reaches `status == 'completed'`, its questions, answers, grading results, and score cannot be tampered with via client updates.
6. **PDF Storage Safety**: Uploaded Storage files under `/users/{userId}/documents/{docId}/{fileName}` must be `application/pdf` and `<= 50 MiB`.
7. **Study Plan Ownership & Terminal Archiving**: Every `StudyPlan` under `/users/{userId}/studyPlans/{planId}` is strictly owner-isolated (`isOwner(userId)`), validates bounded arrays (`subjects <= 20`, `preferredDays <= 7`, `aiRecommendations <= 10`, `tasks <= 60`), and forbids updates once `status == 'archived'`.
8. **Standalone AI Tutor Isolation**: Every `AiConversation` under `/users/{userId}/aiConversations/{conversationId}` and nested `AiMessage` under `/messages/{messageId}` is strictly owner-isolated (`isOwner(userId)`), verifies parent conversation existence on message creation, and keeps messages immutable.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated Profile Read**: Anonymous client attempts `get /users/userA`.
2. **Cross-User Document Read**: Authenticated `userB` attempts `get /users/userA/documents/doc1`.
3. **User Directory Scraping (PII Leak)**: Authenticated `userB` attempts `list /users`.
4. **Anonymous / Missing-Email Provider Write**: Anonymous auth user attempts `create /users/userB/documents/doc1`.
5. **Identity Spoofing on Create**: `userB` creates `/users/userB/documents/doc1` with `userId: "userA"`.
6. **Shadow / Ghost Field Injection**: `userB` creates `/users/userB/documents/doc1` with an extra unlisted field `isAdmin: true`.
7. **Timestamp Forgery**: `userB` creates `/users/userB/documents/doc1` with a backdated `createdAt` instead of `serverTimestamp()` (`request.time`).
8. **ID Poisoning**: `userB` attempts `create /users/userB/documents/invalid$id!..` with illegal characters or oversized ID (`> 128` chars).
9. **Orphaned Quiz Creation**: `userB` creates `/users/userB/quizzes/q1` referencing a non-existent `documentId: "missing_doc"`.
10. **Completed Quiz Score Tampering**: `userB` attempts `update /users/userB/quizzes/q1` (already `status == 'completed'`) to raise `scorePercent` to `100`.
11. **Oversized String / Resource Poisoning**: `userB` attempts to write a `shortSummary` exceeding `15000` characters or a `StudyPlan` with `> 60` tasks.
12. **Storage Non-PDF / Oversized Upload**: `userB` uploads `malware.exe` (`application/x-msdownload`) or a `60 MiB` PDF to `/users/userB/documents/doc1/source.pdf`, or attempts to read `/users/userA/documents/doc1/source.pdf`.
