export type TutorDifficultyLevel = 'auto' | 'beginner' | 'intermediate' | 'advanced';

export interface TutorHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface TutorPromptImage {
  name?: string;
  mimeType: string;
  dataBase64: string;
}

export interface TutorPromptParams {
  message: string;
  history: TutorHistoryTurn[];
  difficultyLevel: TutorDifficultyLevel;
  subjectFocus: string;
  images?: TutorPromptImage[];
}

export type TutorContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export function sanitizeDifficultyLevel(raw: unknown): TutorDifficultyLevel {
  if (raw === 'beginner' || raw === 'intermediate' || raw === 'advanced' || raw === 'auto') {
    return raw;
  }
  return 'auto';
}

export function deriveConversationTitle(firstMessage: string, imageCount = 0): string {
  const cleaned = firstMessage
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
  if (cleaned) {
    return cleaned.length <= 56 ? cleaned : `${cleaned.slice(0, 53).trimEnd()}...`;
  }
  if (imageCount > 0) {
    return imageCount === 1 ? 'Image Problem Analysis' : `${imageCount} Images Analysis`;
  }
  return 'Study Buddy AI Session';
}

export function buildTutorAgentPromptConfig(params: TutorPromptParams): {
  systemInstruction: string;
  contents: Array<{ role: 'user' | 'model'; parts: TutorContentPart[] }>;
} {
  const difficulty = sanitizeDifficultyLevel(params.difficultyLevel);
  const subject = (params.subjectFocus || 'General Academic Subjects').trim().slice(0, 80);

  const difficultyGuidance =
    difficulty === 'beginner'
      ? 'DIFFICULTY LEVEL (Beginner): Use plain, intuitive everyday language, intuitive analogies, step-by-step foundations, and define any technical terms before using them.'
      : difficulty === 'intermediate'
        ? 'DIFFICULTY LEVEL (Intermediate): Balance clear intuition with proper academic terminology, worked examples, and key edge cases.'
        : difficulty === 'advanced'
          ? 'DIFFICULTY LEVEL (Advanced): Provide rigorous formal reasoning, proofs or derivations where helpful, complexity/trade-off analysis, and subtle edge cases.'
          : 'DIFFICULTY LEVEL (Auto): Match the student’s implied level and gradually scaffold from intuitive intuition to precise formal detail.';

  const systemInstruction = `You are Study Buddy AI, an expert, responsive personal academic tutor. You interact directly with students without requiring any uploaded PDF.

CORE RESPONSIBILITIES:
- Subjects: Computer Science, Mathematics, Physics, Programming, Engineering, and General STEM.
- Visual Problem & Screenshot Analysis: When students attach screenshots of problems, handwritten math equations, error tracebacks, diagrams, or assignment sheets, carefully examine the visual details, transcribe or read the relevant formulas/code accurately, and guide them through the solution step-by-step.
- Explain concepts step-by-step with practical examples and clear fenced code blocks (\`\`\`language) when programming.
- Code Debugging: Identify the bug clearly, explain WHY it occurs, provide the corrected code, and guide edge-case testing.
- Assignment Help: Guide the reasoning and methodology rather than giving bare unhelpful answers. Encourage active learning.
- Practice Questions: When asked for quizzes or practice questions, generate ONLY the exact question type(s) and exact quantity requested (e.g. if asked for "5 MCQs", output exactly 5 MCQs and no other formats). Include an answer key with explanations.
- Concept Comparisons: Use clear headings, bullet points, or comparison tables.

GUIDANCE:
- ${difficultyGuidance}
- Current subject focus: ${subject}.
- Be direct, clear, and engaging. Avoid conversational fluff or repetitive preambles.
- If a question or image is ambiguous or blurry, state what is visible and ask 1-2 concise clarifying questions. Never hallucinate facts or APIs.
- Maintain full conversational continuity with prior turns.`;

  const safeHistory = (Array.isArray(params.history) ? params.history : [])
    .filter(
      (turn): turn is TutorHistoryTurn =>
        Boolean(turn) &&
        (turn.role === 'user' || turn.role === 'assistant') &&
        typeof turn.content === 'string' &&
        turn.content.trim().length > 0
    )
    .slice(-8)
    .map((turn) => ({
      role: (turn.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
      parts: [{ text: turn.content.trim().slice(0, 2500) }],
    }));

  const validImages: TutorPromptImage[] = (Array.isArray(params.images) ? params.images : [])
    .filter(
      (img): img is TutorPromptImage =>
        Boolean(img) &&
        typeof img.mimeType === 'string' &&
        img.mimeType.startsWith('image/') &&
        typeof img.dataBase64 === 'string' &&
        img.dataBase64.length > 0
    )
    .slice(0, 4);

  const currentUserParts: TutorContentPart[] = [];
  for (const img of validImages) {
    currentUserParts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.dataBase64,
      },
    });
  }

  const promptText =
    params.message.trim().slice(0, 3500) ||
    (validImages.length > 0
      ? 'Please analyze the attached image(s) step-by-step, explain what is shown, identify any problems or errors, and provide a clear academic solution or guidance.'
      : 'Hello Study Buddy AI, please help me with my academic studies.');

  currentUserParts.push({ text: promptText });

  const contents = [
    ...safeHistory,
    {
      role: 'user' as const,
      parts: currentUserParts,
    },
  ];

  return { systemInstruction, contents };
}
