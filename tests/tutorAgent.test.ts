import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTutorAgentPromptConfig,
  deriveConversationTitle,
  sanitizeDifficultyLevel,
} from '../server/tutorAgent.ts';

test('sanitizeDifficultyLevel allows valid modes and falls back to auto', () => {
  assert.equal(sanitizeDifficultyLevel('beginner'), 'beginner');
  assert.equal(sanitizeDifficultyLevel('intermediate'), 'intermediate');
  assert.equal(sanitizeDifficultyLevel('advanced'), 'advanced');
  assert.equal(sanitizeDifficultyLevel('auto'), 'auto');
  assert.equal(sanitizeDifficultyLevel('expert'), 'auto');
  assert.equal(sanitizeDifficultyLevel(null), 'auto');
});

test('deriveConversationTitle normalizes whitespace and bounds title length', () => {
  assert.equal(deriveConversationTitle('   '), 'Study Buddy AI Session');
  assert.equal(deriveConversationTitle('  "Explain binary search"  '), 'Explain binary search');
  const longTitle = deriveConversationTitle(
    'Please explain the difference between dynamic programming and greedy algorithms with examples'
  );
  assert.ok(longTitle.length <= 56);
  assert.ok(longTitle.endsWith('...'));
});

import {
  TUTOR_FALLBACK_MODEL_ID,
  TUTOR_FAST_MODEL_ID,
  TUTOR_MODELS,
} from '../server/gemini.ts';

test('Tutor agent uses fast gemini-3.1-flash-lite primary model with hydrogen fallback', () => {
  assert.equal(TUTOR_FAST_MODEL_ID, 'gemini-3.1-flash-lite');
  assert.equal(TUTOR_FALLBACK_MODEL_ID, 'gemini-4-hydrogen');
  assert.deepEqual(TUTOR_MODELS, ['gemini-3.1-flash-lite', 'gemini-4-hydrogen']);
});

test('buildTutorAgentPromptConfig adapts difficulty and preserves 8-turn optimized conversational memory', () => {
  const history = Array.from({ length: 20 }, (_, idx) => ({
    role: (idx % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
    content: `Turn ${idx + 1} content`,
  }));

  const beginnerConfig = buildTutorAgentPromptConfig({
    message: 'Now give me 5 MCQs on recursion only',
    history,
    difficultyLevel: 'beginner',
    subjectFocus: 'Computer Science',
  });

  assert.ok(beginnerConfig.systemInstruction.includes('DIFFICULTY LEVEL (Beginner)'));
  assert.ok(beginnerConfig.systemInstruction.includes('Current subject focus: Computer Science'));
  assert.ok(beginnerConfig.systemInstruction.includes('ONLY the exact question type(s)'));
  // Optimized: Last 8 history turns + 1 current user turn = 9 contents entries
  assert.equal(beginnerConfig.contents.length, 9);
  const firstTurnPart = beginnerConfig.contents[0].parts[0];
  assert.equal('text' in firstTurnPart ? firstTurnPart.text : null, 'Turn 13 content');
  assert.equal(beginnerConfig.contents[0].role, 'user');
  assert.equal(beginnerConfig.contents[1].role, 'model');
  const lastTurnPart = beginnerConfig.contents[beginnerConfig.contents.length - 1].parts[0];
  assert.equal(
    'text' in lastTurnPart ? lastTurnPart.text : null,
    'Now give me 5 MCQs on recursion only'
  );

  const advancedConfig = buildTutorAgentPromptConfig({
    message: 'Prove time complexity of mergesort',
    history: [],
    difficultyLevel: 'advanced',
    subjectFocus: 'Algorithms',
  });
  assert.ok(advancedConfig.systemInstruction.includes('DIFFICULTY LEVEL (Advanced)'));
  assert.equal(advancedConfig.contents.length, 1);
});

test('buildTutorAgentPromptConfig converts attached images to Gemini inlineData parts and enforces 4-image limit', () => {
  const mockImages = [
    { name: 'problem1.png', mimeType: 'image/png', dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' },
    { name: 'equation2.jpg', mimeType: 'image/jpeg', dataBase64: '/9j/4AAQSkZJRg==' },
    { name: 'diagram3.webp', mimeType: 'image/webp', dataBase64: 'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAQAcJaQAA3AA/v39gAA=' },
    { name: 'code4.png', mimeType: 'image/png', dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' },
    { name: 'extra5.png', mimeType: 'image/png', dataBase64: 'ignoredFifthImage==' },
  ];

  const configWithImages = buildTutorAgentPromptConfig({
    message: 'What is wrong with this code and why does it fail?',
    history: [],
    difficultyLevel: 'intermediate',
    subjectFocus: 'Programming & Debugging',
    images: mockImages,
  });

  const lastContent = configWithImages.contents[0];
  assert.equal(lastContent.role, 'user');
  // 4 inlineData parts + 1 text part = 5 parts
  assert.equal(lastContent.parts.length, 5);

  const inlineParts = lastContent.parts.filter(p => 'inlineData' in p) as Array<{ inlineData: { mimeType: string; data: string } }>;
  assert.equal(inlineParts.length, 4);
  assert.equal(inlineParts[0].inlineData.mimeType, 'image/png');
  assert.equal(inlineParts[1].inlineData.mimeType, 'image/jpeg');
  assert.equal(inlineParts[2].inlineData.mimeType, 'image/webp');
  assert.equal(inlineParts[3].inlineData.mimeType, 'image/png');

  const textPart = lastContent.parts.find(p => 'text' in p) as { text: string };
  assert.equal(textPart.text, 'What is wrong with this code and why does it fail?');

  // When message text is empty but image is present, fallback prompt text is generated
  const imageOnlyConfig = buildTutorAgentPromptConfig({
    message: '   ',
    history: [],
    difficultyLevel: 'auto',
    subjectFocus: 'Mathematics',
    images: [mockImages[0]],
  });
  const fallbackTextPart = imageOnlyConfig.contents[0].parts.find(p => 'text' in p) as { text: string };
  assert.ok(fallbackTextPart.text.includes('Please analyze the attached image(s)'));
  assert.equal(deriveConversationTitle('   ', 1), 'Image Problem Analysis');
  assert.equal(deriveConversationTitle('   ', 3), '3 Images Analysis');
});
