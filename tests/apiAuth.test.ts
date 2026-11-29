import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../server.ts';
import type { TokenVerifier } from '../server/auth.ts';

const mockVerifier: TokenVerifier = async (token: string) => {
  if (token === 'valid_user_a') {
    return { uid: 'user_a', email: 'a@example.com', email_verified: false, signInProvider: 'password' };
  }
  if (token === 'anonymous_user') {
    return { uid: 'user_anon', email: undefined, email_verified: false, signInProvider: 'anonymous' };
  }
  throw new Error('Invalid token');
};

async function withTestServer(run: (baseUrl: string) => Promise<void>) {
  const app = createApp({ tokenVerifier: mockVerifier });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test('Backend API enforces Firebase ID token verification and ownership checks', async () => {
  await withTestServer(async (baseUrl) => {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);

    // 1. Unauthenticated request -> 401
    for (const endpoint of [
      '/api/study/analyze',
      '/api/study/summaries',
      '/api/study/quiz/generate',
      '/api/study/quiz/grade',
      '/api/study/chat',
      '/api/study/planner/generate',
      '/api/tutor/chat',
    ]) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(res.status, 401, `${endpoint} should reject unauthenticated request with 401`);
    }

    // 2. Invalid bearer token -> 401
    const badToken = await fetch(`${baseUrl}/api/study/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer bad_token',
      },
      body: JSON.stringify({ title: 'Test', pages: [{ pageNumber: 1, text: 'Hello' }] }),
    });
    assert.equal(badToken.status, 401);

    // 3. Anonymous session without email -> 403
    const anonymous = await fetch(`${baseUrl}/api/study/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer anonymous_user',
      },
      body: JSON.stringify({ title: 'Test', pages: [{ pageNumber: 1, text: 'Hello' }] }),
    });
    assert.equal(anonymous.status, 403);

    // 4. Cross-user ownership mismatch -> 403
    const crossUser = await fetch(`${baseUrl}/api/study/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_user_a',
      },
      body: JSON.stringify({
        userId: 'user_b',
        title: 'Test',
        pages: [{ pageNumber: 1, text: 'Hello' }],
      }),
    });
    assert.equal(crossUser.status, 403);

    // 5. Authenticated request with invalid payload -> 400
    const badPayload = await fetch(`${baseUrl}/api/study/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_user_a',
      },
      body: JSON.stringify({ title: '', pages: [] }),
    });
    assert.equal(badPayload.status, 400);

    // 6. Quiz generation with empty/unrecognized questionTypes -> 400
    const emptyQuizTypes = await fetch(`${baseUrl}/api/study/quiz/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_user_a',
      },
      body: JSON.stringify({
        title: 'Physics Notes',
        pages: [{ pageNumber: 1, text: 'Newton laws of motion.' }],
        count: 5,
        difficulty: 'medium',
        questionTypes: [],
      }),
    });
    assert.equal(emptyQuizTypes.status, 400);

    // 7. Study Planner rejects missing subjects/documents and invalid daily minutes
    const badPlanner = await fetch(`${baseUrl}/api/study/planner/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_user_a',
      },
      body: JSON.stringify({
        examDate: '2026-12-15',
        subjects: [],
        dailyStudyMinutes: 60,
        preferredDays: ['Mon', 'Wed'],
        documents: [],
      }),
    });
    assert.equal(badPlanner.status, 400);

    // 8. Study Planner rejects cross-user access
    const crossPlanner = await fetch(`${baseUrl}/api/study/planner/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_user_a',
      },
      body: JSON.stringify({
        userId: 'user_b',
        examDate: '2026-12-15',
        subjects: ['Databases'],
        dailyStudyMinutes: 60,
        preferredDays: ['Mon', 'Wed'],
      }),
    });
    assert.equal(crossPlanner.status, 403);

    // 9. Study Buddy AI Tutor rejects anonymous sessions, cross-user access, and empty messages
    const anonymousTutor = await fetch(`${baseUrl}/api/tutor/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer anonymous_user',
      },
      body: JSON.stringify({ message: 'Explain quicksort' }),
    });
    assert.equal(anonymousTutor.status, 403);

    const crossTutor = await fetch(`${baseUrl}/api/tutor/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_user_a',
      },
      body: JSON.stringify({ userId: 'user_b', message: 'Explain quicksort' }),
    });
    assert.equal(crossTutor.status, 403);

    const emptyTutor = await fetch(`${baseUrl}/api/tutor/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_user_a',
      },
      body: JSON.stringify({ message: '   ', images: [] }),
    });
    assert.equal(emptyTutor.status, 400);
  });
});

