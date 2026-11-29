import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

test('firestore.rules enforces Eight Pillars and Dirty Dozen invariants', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');

  assert.ok(rules.includes("rules_version = '2';"));
  assert.ok(rules.includes('match /{document=**} {\n      allow read, write: if false;'));
  assert.ok(rules.includes("request.auth.token.firebase.sign_in_provider != 'anonymous'"));
  assert.ok(rules.includes('request.auth.token.email is string'));
  assert.ok(rules.includes('data.fullName is string'));
  assert.ok(rules.includes('allow list: if false;'), 'Users collection must forbid listing');
  assert.ok(rules.includes('isValidId('));
  assert.ok(rules.includes('isValidPdfBinaryChunk('));
  assert.ok(rules.includes('match /pdfBinaryChunks/{chunkId}'));
  assert.ok(rules.includes('isValidStudyPlan('));
  assert.ok(rules.includes('match /studyPlans/{planId}'));
  assert.ok(rules.includes('isValidAiConversation('));
  assert.ok(rules.includes('isValidAiMessage('));
  assert.ok(rules.includes('match /aiConversations/{conversationId}'));
  assert.ok(rules.includes('match /messages/{messageId}'));
  assert.ok(rules.includes("existing().status == 'active'"));
  assert.ok(rules.includes("existing().status != 'completed'"), 'Completed quizzes must be locked');
  assert.ok(rules.includes('incoming().createdAt == request.time'));
  assert.ok(rules.includes('incoming().updatedAt == request.time'));
  assert.ok(rules.includes("'importantTopics', 'chunkCount', 'storagePath', 'updatedAt'"));
  assert.ok(!rules.includes('allow read: if isSignedIn();'));
  assert.ok(!rules.includes('allow list: if isSignedIn();'));
});

test('storage.rules enforces strict owner isolation, PDF MIME type, and 50MB size limit', () => {
  const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf-8');

  assert.ok(storageRules.includes('match /{allPaths=**} {\n      allow read, write: if false;'));
  assert.ok(storageRules.includes('request.auth.uid == userId'));
  assert.ok(storageRules.includes("request.auth.token.firebase.sign_in_provider != 'anonymous'"));
  assert.ok(storageRules.includes("request.resource.contentType == 'application/pdf'"));
  assert.ok(storageRules.includes('request.resource.size <= 52428800'));
});
