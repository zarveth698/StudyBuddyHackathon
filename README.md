# Study Buddy 📚
### Your Personal AI Study Assistant

Study Buddy is an AI-powered study assistant designed to help students understand, organize, and revise their study materials more effectively.

## 🎯 Problem
Students often spend too much time understanding lengthy study materials, preparing notes, and creating practice questions. Managing different subjects and tracking learning progress can also be challenging.

## 💡 Solution
Study Buddy makes studying easier by using Gemini AI and Firebase to analyze learning materials, explain difficult concepts, generate adaptive quizzes, build personalized study schedules, and support standalone AI tutoring.

## ✨ Key Features

- **PDF Upload & Cloud Sync:** Upload PDFs up to 50 MB / 500 pages with cross-device Firebase sync.
- **AI Summaries & Exam Topics:** Generate short, detailed, and chapter-wise summaries plus key definitions and formulas.
- **Adaptive Quiz Generator:** Create MCQs, True/False, and Short Answer questions strictly matching your selected types, with partial-credit grading and weak-topic detection.
- **Chat with PDF:** Ask grounded questions about uploaded study materials with clickable page citations.
- **Flashcards:** Active-recall flashcards linked to document pages with mastery tracking.
- **Personalized AI Study Planner:** Generate adaptive daily and weekly study schedules around your exam date, available study minutes, and quiz performance.
- **Study Buddy AI Tutor:** Standalone conversational AI tutor supporting beginner/intermediate/advanced explanations and multi-image screenshot analysis.
- **Email & Password Authentication:** Private per-user accounts backed by Firebase Authentication and owner-isolated Firestore Security Rules.

## 🔐 Authentication & Demo Credentials (Hackathon Judges)

Judges can explore the full application immediately using the **Demo Login** button on the login page or by signing in with the demo credentials below:

- **Demo Email:** `demo@studybuddy.app`
- **Demo Password:** `StudyBuddyDemo!2026` *(configurable via `VITE_DEMO_EMAIL` and `VITE_DEMO_PASSWORD`)*

Upon signing in with the demo account, Study Buddy automatically seeds a sample DBMS study document (with PDF preview, summaries, topics, flashcards, quiz history, weak-topic analytics, an active study plan, and an AI tutor conversation) once so all features can be tested right away.

## ⚙️ Firebase Console Setup Checklist

To ensure Email & Password authentication and demo login work on your Firebase project (`liquid-fx-vsmzh`):

1. Open the [Firebase Console](https://console.firebase.google.com/project/liquid-fx-vsmzh/authentication/providers) for your project.
2. Go to **Authentication → Sign-in method**.
3. Click **Add new provider** (or edit **Email/Password**), enable **Email/Password**, and click **Save**.
4. *(Optional)* Under **Authentication → Users**, you can pre-create `demo@studybuddy.app` with `StudyBuddyDemo!2026`—or simply click **Log In with Demo Account** in the app, which creates the single demo account automatically on first click if it does not yet exist.
5. Make sure `firestore.rules` and `storage.rules` are deployed so each user's documents, quizzes, flashcards, study plans, and AI conversations remain strictly isolated by `uid`.

## 🛠️ Technology

- React 19 + TypeScript + Vite + Tailwind CSS
- Express API Proxy + Gemini AI (`@google/genai`)
- Firebase Authentication, Cloud Firestore, and Cloud Storage

---

**Study Buddy — Learn Smarter, Not Harder.**
