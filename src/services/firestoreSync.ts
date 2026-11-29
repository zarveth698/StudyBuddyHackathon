import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getBytes, ref, uploadBytesResumable } from 'firebase/storage';
import type {
  AiChatMessage,
  AiConversation,
  AttachedImageItem,
  ChapterSummary,
  ChatMessageItem,
  CitationRef,
  DocumentChapter,
  ExtractedPage,
  FlashcardItem,
  ImportantTopicItem,
  KeyConcept,
  ProcessingStatus,
  QuestionGradingResult,
  QuizAnswerEntry,
  QuizDifficulty,
  QuizQuestion,
  StudyDocument,
  StudyPlan,
  StudyPlanTask,
  StudyQuiz,
  TutorDifficultyLevel,
  UserProfile,
  WeakTopicRecord,
  Weekday,
} from '../types.ts';
import {
  consumePendingProfileName,
  db,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase.ts';
import {
  getCachedDocumentPages,
  getCachedPdfBytes,
  removeCachedPdfBytes,
  setCachedDocumentPages,
  setCachedPdfBytes,
} from './pdfCache.ts';

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let nextIdx = 0;
  const count = Math.min(concurrency, items.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (true) {
        const current = nextIdx;
        nextIdx += 1;
        if (current >= items.length) break;
        await worker(items[current], current);
      }
    })
  );
}

export async function ensureUserProfile(user: User, explicitFullName?: string): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const pendingName = consumePendingProfileName();
  const emailFallback = user.email?.split('@')[0]?.trim() || 'Student';
  const resolvedInputName = (
    explicitFullName ||
    pendingName ||
    user.displayName ||
    ''
  )
    .trim()
    .slice(0, 120);

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const existing = snap.data() as Partial<UserProfile> & { createdAt?: unknown };
      const resolvedName = (
        resolvedInputName ||
        existing.fullName ||
        existing.displayName ||
        emailFallback
      ).slice(0, 120);
      const resolvedPhoto = (user.photoURL || existing.photoURL || '').slice(0, 512);
      const resolvedWeak = Array.isArray(existing.weakTopics) ? existing.weakTopics.slice(0, 50) : [];
      const resolvedTotalQuizzes =
        typeof existing.totalQuizzesCompleted === 'number' && existing.totalQuizzesCompleted >= 0
          ? existing.totalQuizzesCompleted
          : 0;
      const resolvedAvgScore =
        typeof existing.averageScore === 'number' &&
        existing.averageScore >= 0 &&
        existing.averageScore <= 100
          ? existing.averageScore
          : 0;
      const resolvedEmail = (
        typeof existing.email === 'string' && existing.email.length > 0
          ? existing.email
          : user.email || ''
      ).slice(0, 254);

      const missingCoreFields =
        existing.uid !== user.uid ||
        typeof existing.fullName !== 'string' ||
        existing.fullName.length === 0 ||
        typeof existing.displayName !== 'string' ||
        typeof existing.email !== 'string' ||
        typeof existing.photoURL !== 'string' ||
        !Array.isArray(existing.weakTopics) ||
        typeof existing.totalQuizzesCompleted !== 'number' ||
        typeof existing.averageScore !== 'number' ||
        existing.createdAt == null;

      const profileChanged =
        existing.fullName !== resolvedName ||
        existing.displayName !== resolvedName ||
        existing.photoURL !== resolvedPhoto;

      if (missingCoreFields) {
        const patch: Record<string, unknown> = {
          uid: user.uid,
          fullName: resolvedName,
          displayName: resolvedName,
          email: resolvedEmail,
          photoURL: resolvedPhoto,
          weakTopics: resolvedWeak,
          totalQuizzesCompleted: resolvedTotalQuizzes,
          averageScore: resolvedAvgScore,
          updatedAt: serverTimestamp(),
        };
        if (existing.createdAt == null) {
          patch.createdAt = serverTimestamp();
        }
        await updateDoc(userRef, patch);
      } else if (profileChanged) {
        await updateDoc(userRef, {
          fullName: resolvedName,
          displayName: resolvedName,
          photoURL: resolvedPhoto,
          updatedAt: serverTimestamp(),
        });
      }

      return {
        uid: user.uid,
        fullName: resolvedName,
        displayName: resolvedName,
        email: resolvedEmail,
        photoURL: resolvedPhoto,
        weakTopics: resolvedWeak,
        totalQuizzesCompleted: resolvedTotalQuizzes,
        averageScore: resolvedAvgScore,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      };
    }

    const initialName = (resolvedInputName || emailFallback).slice(0, 120);
    const freshProfile = {
      uid: user.uid,
      fullName: initialName,
      displayName: initialName,
      email: (user.email || '').slice(0, 254),
      photoURL: (user.photoURL || '').slice(0, 512),
      weakTopics: [] as WeakTopicRecord[],
      totalQuizzesCompleted: 0,
      averageScore: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, freshProfile);
    return {
      ...freshProfile,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeDocuments(
  uid: string,
  onData: (docs: StudyDocument[]) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}/documents`;
  const q = query(
    collection(db, 'users', uid, 'documents'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<StudyDocument, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeQuizzes(
  uid: string,
  onData: (quizzes: StudyQuiz[]) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}/quizzes`;
  const q = query(
    collection(db, 'users', uid, 'quizzes'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<StudyQuiz, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeFlashcards(
  uid: string,
  docId: string,
  onData: (cards: FlashcardItem[]) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}/documents/${docId}/flashcards`;
  const q = query(
    collection(db, 'users', uid, 'documents', docId, 'flashcards'),
    where('userId', '==', uid),
    where('documentId', '==', docId),
    orderBy('createdAt', 'asc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<FlashcardItem, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeChatMessages(
  uid: string,
  docId: string,
  onData: (messages: ChatMessageItem[]) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}/documents/${docId}/chatMessages`;
  const q = query(
    collection(db, 'users', uid, 'documents', docId, 'chatMessages'),
    where('userId', '==', uid),
    where('documentId', '==', docId),
    orderBy('createdAt', 'asc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<ChatMessageItem, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createStudyDocumentRecord(params: {
  uid: string;
  docId: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  storagePath: string;
  processingStatus: ProcessingStatus;
}) {
  const path = `users/${params.uid}/documents/${params.docId}`;
  try {
    await setDoc(doc(db, 'users', params.uid, 'documents', params.docId), {
      userId: params.uid,
      title: params.title.slice(0, 200),
      fileName: params.fileName.slice(0, 255),
      fileSizeBytes: params.fileSizeBytes,
      pageCount: params.pageCount,
      chunkCount: 0,
      storagePath: params.storagePath.slice(0, 512),
      processingStatus: params.processingStatus,
      errorMessage: '',
      chapters: [],
      keyConcepts: [],
      shortSummary: '',
      detailedSummary: '',
      chapterSummaries: [],
      importantTopics: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDocumentStatus(
  uid: string,
  docId: string,
  fields: {
    processingStatus: ProcessingStatus;
    errorMessage?: string;
    chunkCount?: number;
    storagePath?: string;
  }
) {
  const path = `users/${uid}/documents/${docId}`;
  try {
    const payload: Record<string, unknown> = {
      processingStatus: fields.processingStatus,
      errorMessage: (fields.errorMessage ?? '').slice(0, 500),
      updatedAt: serverTimestamp(),
    };
    if (typeof fields.chunkCount === 'number') payload.chunkCount = fields.chunkCount;
    if (typeof fields.storagePath === 'string') payload.storagePath = fields.storagePath;
    await updateDoc(doc(db, 'users', uid, 'documents', docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveDocumentAnalysis(
  uid: string,
  docId: string,
  analysis: {
    chapters: DocumentChapter[];
    keyConcepts: KeyConcept[];
    importantTopics: ImportantTopicItem[];
  },
  extraFields?: {
    storagePath?: string;
    chunkCount?: number;
  }
) {
  const path = `users/${uid}/documents/${docId}`;
  try {
    const payload: Record<string, unknown> = {
      processingStatus: 'ready',
      errorMessage: '',
      chapters: analysis.chapters.slice(0, 100),
      keyConcepts: analysis.keyConcepts.slice(0, 150),
      importantTopics: analysis.importantTopics.slice(0, 150),
      updatedAt: serverTimestamp(),
    };
    if (typeof extraFields?.storagePath === 'string') {
      payload.storagePath = extraFields.storagePath.slice(0, 512);
    }
    if (typeof extraFields?.chunkCount === 'number') {
      payload.chunkCount = Math.max(0, Math.min(100, Math.round(extraFields.chunkCount)));
    }
    await updateDoc(doc(db, 'users', uid, 'documents', docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveDocumentSummaries(
  uid: string,
  docId: string,
  summaries: {
    shortSummary: string;
    detailedSummary: string;
    chapterSummaries: ChapterSummary[];
  }
) {
  const path = `users/${uid}/documents/${docId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'documents', docId), {
      shortSummary: summaries.shortSummary.slice(0, 15000),
      detailedSummary: summaries.detailedSummary.slice(0, 45000),
      chapterSummaries: summaries.chapterSummaries.slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveExtractedPageChunks(
  uid: string,
  docId: string,
  pages: ExtractedPage[],
  options?: { skipCleanup?: boolean }
): Promise<number> {
  // Split into safe chunks (~15 pages or <= 320 KB per Firestore doc)
  const chunks: ExtractedPage[][] = [];
  let current: ExtractedPage[] = [];
  let currentBytes = 0;

  for (const page of pages) {
    const trimmedText = page.text.slice(0, 45000);
    const pageBytes = trimmedText.length + 200;
    if (current.length > 0 && (current.length >= 15 || currentBytes + pageBytes > 320000)) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push({ ...page, text: trimmedText });
    currentBytes += pageBytes;
  }
  if (current.length > 0) chunks.push(current);

  const path = `users/${uid}/documents/${docId}/pageChunks`;
  try {
    if (!options?.skipCleanup) {
      const existingSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'documents', docId, 'pageChunks'),
          where('userId', '==', uid),
          where('documentId', '==', docId)
        )
      );
      await runWithConcurrency(existingSnap.docs, 5, async (existingDoc) => {
        await deleteDoc(existingDoc.ref);
      });
    }

    await runWithConcurrency(chunks, 5, async (chunkPages, i) => {
      const chunkId = `chunk_${String(i).padStart(4, '0')}`;
      await setDoc(doc(db, 'users', uid, 'documents', docId, 'pageChunks', chunkId), {
        userId: uid,
        documentId: docId,
        chunkIndex: i,
        startPage: chunkPages[0].pageNumber,
        endPage: chunkPages[chunkPages.length - 1].pageNumber,
        pages: chunkPages,
        createdAt: serverTimestamp(),
      });
    });

    void setCachedDocumentPages(uid, docId, pages);
    return chunks.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadAllDocumentPages(
  uid: string,
  docId: string
): Promise<ExtractedPage[]> {
  const cached = await getCachedDocumentPages(uid, docId);
  if (cached && cached.length > 0) {
    return cached;
  }

  const path = `users/${uid}/documents/${docId}/pageChunks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'documents', docId, 'pageChunks'),
      where('userId', '==', uid),
      where('documentId', '==', docId),
      orderBy('chunkIndex', 'asc')
    );
    const snap = await getDocs(q);
    const allPages: ExtractedPage[] = [];
    for (const d of snap.docs) {
      const chunk = d.data() as { pages?: ExtractedPage[] };
      if (Array.isArray(chunk.pages)) {
        allPages.push(...chunk.pages);
      }
    }
    const sorted = allPages.sort((a, b) => a.pageNumber - b.pageNumber);
    if (sorted.length > 0) {
      void setCachedDocumentPages(uid, docId, sorted);
    }
    return sorted;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const STORAGE_UNAVAILABLE_KEY = 'study_buddy_storage_unavailable';
let storageKnownUnavailable = (() => {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(STORAGE_UNAVAILABLE_KEY) === '1';
  } catch {
    return false;
  }
})();

function markStorageUnavailable() {
  storageKnownUnavailable = true;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(STORAGE_UNAVAILABLE_KEY, '1');
    }
  } catch {
    // ignore storage access issues
  }
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function savePdfBinaryChunksToFirestore(
  uid: string,
  docId: string,
  fileBytes: Uint8Array,
  onProgress?: (percent: number) => void,
  options?: { skipCleanup?: boolean }
): Promise<string> {
  const rawChunkSize = 420 * 1024; // ~560 KB base64 (< 700 KB rule & 1 MB Firestore cap)
  const totalChunks = Math.max(1, Math.ceil(fileBytes.length / rawChunkSize));
  const path = `users/${uid}/documents/${docId}/pdfBinaryChunks`;

  try {
    if (!options?.skipCleanup) {
      const existingSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'documents', docId, 'pdfBinaryChunks'),
          where('userId', '==', uid),
          where('documentId', '==', docId)
        )
      );
      await runWithConcurrency(existingSnap.docs, 5, async (existingDoc) => {
        await deleteDoc(existingDoc.ref);
      });
    }

    const chunkIndices = Array.from({ length: totalChunks }, (_, idx) => idx);
    let completed = 0;

    await runWithConcurrency(chunkIndices, 4, async (i) => {
      const start = i * rawChunkSize;
      const end = Math.min(fileBytes.length, start + rawChunkSize);
      const slice = fileBytes.subarray(start, end);
      const chunkId = `bin_${String(i).padStart(4, '0')}`;
      await setDoc(doc(db, 'users', uid, 'documents', docId, 'pdfBinaryChunks', chunkId), {
        userId: uid,
        documentId: docId,
        chunkIndex: i,
        totalChunks,
        dataBase64: uint8ArrayToBase64(slice),
        createdAt: serverTimestamp(),
      });
      completed += 1;
      onProgress?.(Math.round((completed / totalChunks) * 100));
    });

    return 'firestore://pdfBinaryChunks';
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadPdfBinaryChunksFromFirestore(
  uid: string,
  docId: string
): Promise<Uint8Array> {
  const path = `users/${uid}/documents/${docId}/pdfBinaryChunks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'documents', docId, 'pdfBinaryChunks'),
      where('userId', '==', uid),
      where('documentId', '==', docId),
      orderBy('chunkIndex', 'asc')
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      throw new Error('Original PDF binary chunks were not found in cloud storage.');
    }
    const decodedChunks = snap.docs.map((d) => {
      const data = d.data() as { dataBase64: string };
      return base64ToUint8Array(data.dataBase64);
    });
    const totalLen = decodedChunks.reduce((sum, c) => sum + c.length, 0);
    const combined = new Uint8Array(totalLen);
    let offset = 0;
    for (const chunk of decodedChunks) {
      combined.set(chunk, offset);
      offset += chunk.length;
    }
    return combined;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Original PDF binary chunks')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function tryFirebaseStorageUpload(
  uid: string,
  docId: string,
  fileBytes: Uint8Array,
  onProgress?: (percent: number) => void
): Promise<string> {
  const storagePath = `users/${uid}/documents/${docId}/source.pdf`;
  const storageRef = ref(storage, storagePath);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, fileBytes, {
      contentType: 'application/pdf',
      customMetadata: {
        userId: uid,
        documentId: docId,
      },
    });

    let madeProgress = false;
    let settled = false;
    const stallTimer = setTimeout(() => {
      if (!madeProgress && !settled) {
        settled = true;
        try {
          task.cancel();
        } catch {
          // ignore cancel errors
        }
        reject(new Error('STORAGE_STALLED_AT_ZERO'));
      }
    }, 1500);

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.bytesTransferred > 0) {
          madeProgress = true;
          clearTimeout(stallTimer);
        }
        if (snapshot.totalBytes > 0) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          onProgress?.(pct);
        }
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(stallTimer);
        reject(new Error(error?.message || 'Firebase Storage upload failed.'));
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(stallTimer);
        resolve();
      }
    );
  });

  return storagePath;
}

export async function uploadPdfToFirebaseStorage(
  uid: string,
  docId: string,
  fileBytes: Uint8Array,
  onProgress?: (percent: number) => void,
  options?: { skipCleanup?: boolean }
): Promise<string> {
  // Warm local IndexedDB & memory cache immediately so workspace renders instantaneously
  const cacheWarmPromise = setCachedPdfBytes(uid, docId, fileBytes);

  let finalPath: string;
  if (!storageKnownUnavailable) {
    try {
      finalPath = await tryFirebaseStorageUpload(uid, docId, fileBytes, onProgress);
    } catch {
      // Storage bucket unprovisioned / CORS blocked / stalled at 0%: fall back to Firestore binary chunks
      markStorageUnavailable();
      onProgress?.(0);
      finalPath = await savePdfBinaryChunksToFirestore(uid, docId, fileBytes, onProgress, options);
    }
  } else {
    finalPath = await savePdfBinaryChunksToFirestore(uid, docId, fileBytes, onProgress, options);
  }

  await cacheWarmPromise;
  return finalPath;
}

export async function fetchPdfBytesWithCloudFallback(
  uid: string,
  docId: string,
  storagePath: string
): Promise<{ bytes: Uint8Array; source: 'cache' | 'cloud' }> {
  const cached = await getCachedPdfBytes(uid, docId);
  if (cached && cached.length > 0) {
    return { bytes: cached, source: 'cache' };
  }

  let bytes: Uint8Array;
  if (storagePath === 'firestore://pdfBinaryChunks') {
    bytes = await loadPdfBinaryChunksFromFirestore(uid, docId);
  } else {
    try {
      const resolvedPath = storagePath || `users/${uid}/documents/${docId}/source.pdf`;
      const buffer = await getBytes(ref(storage, resolvedPath));
      bytes = new Uint8Array(buffer);
    } catch {
      bytes = await loadPdfBinaryChunksFromFirestore(uid, docId);
    }
  }

  await setCachedPdfBytes(uid, docId, bytes);
  return { bytes, source: 'cloud' };
}

export async function createStudyQuiz(params: {
  uid: string;
  quizId: string;
  documentId: string;
  documentTitle: string;
  difficulty: QuizDifficulty;
  effectiveDifficulty: 'easy' | 'medium' | 'hard';
  targetedWeakTopics: string[];
  questions: QuizQuestion[];
}) {
  const path = `users/${params.uid}/quizzes/${params.quizId}`;
  try {
    await setDoc(doc(db, 'users', params.uid, 'quizzes', params.quizId), {
      userId: params.uid,
      documentId: params.documentId,
      documentTitle: params.documentTitle.slice(0, 200),
      difficulty: params.difficulty,
      effectiveDifficulty: params.effectiveDifficulty,
      targetedWeakTopics: params.targetedWeakTopics.slice(0, 20),
      status: 'in_progress',
      questions: params.questions,
      answers: [],
      gradingResults: [],
      scorePercent: 0,
      totalEarned: 0,
      totalPossible: params.questions.length,
      weakTopicsDetected: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveQuizGradingOutcome(params: {
  uid: string;
  quizId: string;
  answers: QuizAnswerEntry[];
  gradingResults: QuestionGradingResult[];
  status: 'pending_retry' | 'completed';
  scorePercent: number;
  totalEarned: number;
  totalPossible: number;
  weakTopicsDetected: string[];
}) {
  const path = `users/${params.uid}/quizzes/${params.quizId}`;
  try {
    await updateDoc(doc(db, 'users', params.uid, 'quizzes', params.quizId), {
      answers: params.answers,
      gradingResults: params.gradingResults,
      status: params.status,
      scorePercent: params.scorePercent,
      totalEarned: params.totalEarned,
      totalPossible: params.totalPossible,
      weakTopicsDetected: params.weakTopicsDetected.slice(0, 30),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordQuizAnalyticsToUserProfile(params: {
  uid: string;
  documentId: string;
  documentTitle: string;
  questions: QuizQuestion[];
  gradingResults: QuestionGradingResult[];
  allCompletedQuizzes: StudyQuiz[];
  currentQuizScorePercent: number;
}) {
  const userPath = `users/${params.uid}`;
  const userRef = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(userRef);
    const existing = snap.exists() ? (snap.data() as UserProfile) : null;
    const existingWeak = Array.isArray(existing?.weakTopics) ? [...existing.weakTopics] : [];

    const map = new Map<string, WeakTopicRecord>();
    for (const item of existingWeak) {
      map.set(`${item.documentId}::${item.topic}`, item);
    }

    const nowIso = new Date().toISOString();
    for (const q of params.questions) {
      const res = params.gradingResults.find((r) => r.questionId === q.id);
      if (!res || res.gradingStatus !== 'graded') continue;
      const key = `${params.documentId}::${q.topic}`;
      const prev = map.get(key) ?? {
        topic: q.topic.slice(0, 120),
        documentId: params.documentId,
        documentTitle: params.documentTitle.slice(0, 160),
        attempts: 0,
        correctCount: 0,
        accuracy: 100,
        lastPracticedAt: nowIso,
      };
      const attempts = prev.attempts + 1;
      const correctCount = Number((prev.correctCount + res.earned).toFixed(2));
      const accuracy = Math.round((correctCount / attempts) * 100);
      map.set(key, {
        ...prev,
        attempts,
        correctCount,
        accuracy,
        lastPracticedAt: nowIso,
      });
    }

    const updatedWeak = [...map.values()]
      .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts)
      .slice(0, 50);

    const completedCount = params.allCompletedQuizzes.length + 1;
    const sumScores =
      params.allCompletedQuizzes.reduce((s, q) => s + q.scorePercent, 0) +
      params.currentQuizScorePercent;
    const averageScore = Math.round(sumScores / completedCount);

    await updateDoc(userRef, {
      weakTopics: updatedWeak,
      totalQuizzesCompleted: completedCount,
      averageScore,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function saveGeneratedFlashcards(
  uid: string,
  docId: string,
  cards: Array<{ front: string; back: string; topic: string; pageRef: number }>
) {
  const path = `users/${uid}/documents/${docId}/flashcards`;
  try {
    const batch = writeBatch(db);
    cards.forEach((c, idx) => {
      const cardId = `card_${Date.now()}_${idx}`;
      const cardRef = doc(db, 'users', uid, 'documents', docId, 'flashcards', cardId);
      batch.set(cardRef, {
        userId: uid,
        documentId: docId,
        front: c.front.slice(0, 1000),
        back: c.back.slice(0, 3000),
        topic: c.topic.slice(0, 160),
        pageRef: c.pageRef,
        masteryStatus: 'unseen',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateFlashcardMastery(
  uid: string,
  docId: string,
  cardId: string,
  masteryStatus: 'unseen' | 'learning' | 'mastered'
) {
  const path = `users/${uid}/documents/${docId}/flashcards/${cardId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'documents', docId, 'flashcards', cardId), {
      masteryStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveChatMessage(params: {
  uid: string;
  docId: string;
  messageId: string;
  role: 'user' | 'assistant';
  content: string;
  citations: CitationRef[];
  grounded: boolean;
}) {
  const path = `users/${params.uid}/documents/${params.docId}/chatMessages/${params.messageId}`;
  try {
    await setDoc(
      doc(db, 'users', params.uid, 'documents', params.docId, 'chatMessages', params.messageId),
      {
        userId: params.uid,
        documentId: params.docId,
        role: params.role,
        content: params.content.slice(0, 25000),
        citations: params.citations.slice(0, 30),
        grounded: params.grounded,
        createdAt: serverTimestamp(),
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteStudyDocumentFull(uid: string, docItem: StudyDocument) {
  const docPath = `users/${uid}/documents/${docItem.id}`;
  try {
    // 1. Delete Storage file if stored in Firebase Storage
    if (docItem.storagePath && !docItem.storagePath.startsWith('firestore://')) {
      try {
        await deleteObject(ref(storage, docItem.storagePath));
      } catch {
        // Storage object may not exist if upload failed early
      }
    }

    // 2. Delete subcollections in parallel (pageChunks, pdfBinaryChunks, flashcards, chatMessages)
    await Promise.all(
      (['pageChunks', 'pdfBinaryChunks', 'flashcards', 'chatMessages'] as const).map(
        async (subName) => {
          const subQ = query(
            collection(db, 'users', uid, 'documents', docItem.id, subName),
            where('userId', '==', uid),
            where('documentId', '==', docItem.id)
          );
          const snap = await getDocs(subQ);
          await runWithConcurrency(snap.docs, 5, async (d) => {
            await deleteDoc(d.ref);
          });
        }
      )
    );

    // 3. Delete quizzes linked to this document
    const quizQ = query(
      collection(db, 'users', uid, 'quizzes'),
      where('userId', '==', uid),
      where('documentId', '==', docItem.id)
    );
    const quizSnap = await getDocs(quizQ);
    await runWithConcurrency(quizSnap.docs, 5, async (qDoc) => {
      await deleteDoc(qDoc.ref);
    });

    // 4. Delete the document record itself & clear local cache
    await Promise.all([
      deleteDoc(doc(db, 'users', uid, 'documents', docItem.id)),
      removeCachedPdfBytes(uid, docItem.id),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeStudyPlans(
  uid: string,
  onData: (plans: StudyPlan[]) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}/studyPlans`;
  const q = query(
    collection(db, 'users', uid, 'studyPlans'),
    where('userId', '==', uid),
    orderBy('updatedAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<StudyPlan, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

function sanitizeTasksForFirestore(tasks: StudyPlanTask[]): StudyPlanTask[] {
  return tasks.slice(0, 60).map((t) => ({
    id: String(t.id).slice(0, 80),
    date: String(t.date).slice(0, 20),
    dayOfWeek: t.dayOfWeek,
    topic: String(t.topic).slice(0, 160),
    subject: String(t.subject).slice(0, 100),
    activityType: t.activityType,
    durationMinutes: Math.max(5, Math.min(240, Math.round(Number(t.durationMinutes) || 30))),
    priority: t.priority,
    completed: Boolean(t.completed),
    completedAt: String(t.completedAt || '').slice(0, 60),
    documentId: String(t.documentId || '').slice(0, 128),
    chapterRef: String(t.chapterRef || '').slice(0, 80),
    notes: String(t.notes || '').slice(0, 300),
  }));
}

export async function createStudyPlanRecord(params: {
  uid: string;
  planId: string;
  title: string;
  examDate: string;
  subjects: string[];
  dailyStudyMinutes: number;
  preferredDays: Weekday[];
  studyGoals: string;
  aiRecommendations: string[];
  adaptiveSummary: string;
  masteredTopicsSnapshot: string[];
  weakTopicsSnapshot: string[];
  tasks: StudyPlanTask[];
  lastQuizCount: number;
  lastQuizSignature: string;
  lastAdaptedAt: string;
}) {
  const path = `users/${params.uid}/studyPlans/${params.planId}`;
  try {
    await setDoc(doc(db, 'users', params.uid, 'studyPlans', params.planId), {
      userId: params.uid,
      title: params.title.slice(0, 200),
      examDate: params.examDate.slice(0, 20),
      subjects: params.subjects.slice(0, 20).map((s) => s.slice(0, 120)),
      dailyStudyMinutes: Math.max(15, Math.min(720, Math.round(params.dailyStudyMinutes))),
      preferredDays: params.preferredDays.slice(0, 7),
      studyGoals: params.studyGoals.slice(0, 1000),
      status: 'active',
      aiRecommendations: params.aiRecommendations.slice(0, 10).map((r) => r.slice(0, 300)),
      adaptiveSummary: params.adaptiveSummary.slice(0, 1500),
      masteredTopicsSnapshot: params.masteredTopicsSnapshot.slice(0, 30).map((m) => m.slice(0, 120)),
      weakTopicsSnapshot: params.weakTopicsSnapshot.slice(0, 30).map((w) => w.slice(0, 120)),
      tasks: sanitizeTasksForFirestore(params.tasks),
      lastQuizCount: Math.max(0, Math.round(params.lastQuizCount)),
      lastQuizSignature: params.lastQuizSignature.slice(0, 300),
      lastAdaptedAt: params.lastAdaptedAt.slice(0, 60),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudyPlanSchedule(params: {
  uid: string;
  planId: string;
  title: string;
  examDate: string;
  subjects: string[];
  dailyStudyMinutes: number;
  preferredDays: Weekday[];
  studyGoals: string;
  aiRecommendations: string[];
  adaptiveSummary: string;
  masteredTopicsSnapshot: string[];
  weakTopicsSnapshot: string[];
  tasks: StudyPlanTask[];
  lastQuizCount: number;
  lastQuizSignature: string;
  lastAdaptedAt: string;
}) {
  const path = `users/${params.uid}/studyPlans/${params.planId}`;
  try {
    await updateDoc(doc(db, 'users', params.uid, 'studyPlans', params.planId), {
      title: params.title.slice(0, 200),
      examDate: params.examDate.slice(0, 20),
      subjects: params.subjects.slice(0, 20).map((s) => s.slice(0, 120)),
      dailyStudyMinutes: Math.max(15, Math.min(720, Math.round(params.dailyStudyMinutes))),
      preferredDays: params.preferredDays.slice(0, 7),
      studyGoals: params.studyGoals.slice(0, 1000),
      aiRecommendations: params.aiRecommendations.slice(0, 10).map((r) => r.slice(0, 300)),
      adaptiveSummary: params.adaptiveSummary.slice(0, 1500),
      masteredTopicsSnapshot: params.masteredTopicsSnapshot.slice(0, 30).map((m) => m.slice(0, 120)),
      weakTopicsSnapshot: params.weakTopicsSnapshot.slice(0, 30).map((w) => w.slice(0, 120)),
      tasks: sanitizeTasksForFirestore(params.tasks),
      lastQuizCount: Math.max(0, Math.round(params.lastQuizCount)),
      lastQuizSignature: params.lastQuizSignature.slice(0, 300),
      lastAdaptedAt: params.lastAdaptedAt.slice(0, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateStudyPlanTasks(
  uid: string,
  planId: string,
  tasks: StudyPlanTask[]
) {
  const path = `users/${uid}/studyPlans/${planId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'studyPlans', planId), {
      tasks: sanitizeTasksForFirestore(tasks),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyPlanRecord(uid: string, planId: string) {
  const path = `users/${uid}/studyPlans/${planId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'studyPlans', planId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAiConversations(
  uid: string,
  onData: (conversations: AiConversation[]) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}/aiConversations`;
  const q = query(
    collection(db, 'users', uid, 'aiConversations'),
    where('userId', '==', uid),
    orderBy('updatedAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<AiConversation, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeAiMessages(
  uid: string,
  conversationId: string,
  onData: (messages: AiChatMessage[]) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}/aiConversations/${conversationId}/messages`;
  const q = query(
    collection(db, 'users', uid, 'aiConversations', conversationId, 'messages'),
    where('userId', '==', uid),
    where('conversationId', '==', conversationId),
    orderBy('createdAt', 'asc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<AiChatMessage, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createAiConversation(params: {
  uid: string;
  conversationId: string;
  title: string;
  difficultyLevel: TutorDifficultyLevel;
  subjectFocus: string;
  lastMessagePreview: string;
  messageCount?: number;
}) {
  const path = `users/${params.uid}/aiConversations/${params.conversationId}`;
  try {
    await setDoc(doc(db, 'users', params.uid, 'aiConversations', params.conversationId), {
      userId: params.uid,
      title: (params.title.trim() || 'Study Buddy AI Session').slice(0, 160),
      difficultyLevel: params.difficultyLevel,
      subjectFocus: params.subjectFocus.slice(0, 100),
      messageCount: Math.max(0, Math.min(500, Math.round(params.messageCount ?? 0))),
      lastMessagePreview: params.lastMessagePreview.slice(0, 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAiConversationMeta(params: {
  uid: string;
  conversationId: string;
  title?: string;
  difficultyLevel?: TutorDifficultyLevel;
  subjectFocus?: string;
  messageCount?: number;
  lastMessagePreview?: string;
}) {
  const path = `users/${params.uid}/aiConversations/${params.conversationId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof params.title === 'string') {
      payload.title = (params.title.trim() || 'Study Buddy AI Session').slice(0, 160);
    }
    if (params.difficultyLevel !== undefined) {
      payload.difficultyLevel = params.difficultyLevel;
    }
    if (typeof params.subjectFocus === 'string') {
      payload.subjectFocus = params.subjectFocus.slice(0, 100);
    }
    if (typeof params.messageCount === 'number') {
      payload.messageCount = Math.max(0, Math.min(500, Math.round(params.messageCount)));
    }
    if (typeof params.lastMessagePreview === 'string') {
      payload.lastMessagePreview = params.lastMessagePreview.slice(0, 240);
    }
    await updateDoc(doc(db, 'users', params.uid, 'aiConversations', params.conversationId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveAiMessage(params: {
  uid: string;
  conversationId: string;
  messageId: string;
  role: 'user' | 'assistant';
  content: string;
  difficultyLevel: TutorDifficultyLevel;
  images?: AttachedImageItem[];
}) {
  const path = `users/${params.uid}/aiConversations/${params.conversationId}/messages/${params.messageId}`;
  try {
    const docData: Record<string, unknown> = {
      userId: params.uid,
      conversationId: params.conversationId,
      role: params.role,
      content: (params.content.trim() || ' ').slice(0, 30000),
      difficultyLevel: params.difficultyLevel,
      createdAt: serverTimestamp(),
    };
    if (Array.isArray(params.images) && params.images.length > 0) {
      const safeImages: Array<{ name: string; mimeType: string; dataBase64: string }> = [];
      let totalBase64Chars = 0;
      for (const img of params.images.slice(0, 4)) {
        const b64 = String(img.dataBase64 || '');
        if (!b64 || b64.length > 500000) continue;
        if (totalBase64Chars + b64.length > 750000) break;
        totalBase64Chars += b64.length;
        safeImages.push({
          name: String(img.name || 'image').slice(0, 120),
          mimeType: String(img.mimeType || 'image/jpeg').slice(0, 50),
          dataBase64: b64,
        });
      }
      if (safeImages.length > 0) {
        docData.images = safeImages;
      }
    }
    await setDoc(
      doc(db, 'users', params.uid, 'aiConversations', params.conversationId, 'messages', params.messageId),
      docData
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAiConversationFull(uid: string, conversationId: string) {
  const convPath = `users/${uid}/aiConversations/${conversationId}`;
  try {
    const msgQ = query(
      collection(db, 'users', uid, 'aiConversations', conversationId, 'messages'),
      where('userId', '==', uid),
      where('conversationId', '==', conversationId)
    );
    const snap = await getDocs(msgQ);
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
    }
    await deleteDoc(doc(db, 'users', uid, 'aiConversations', conversationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, convPath);
  }
}


