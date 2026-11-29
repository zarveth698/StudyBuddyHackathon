import { ThinkingLevel } from '@google/genai';
import assert from 'node:assert/strict';
import test from 'node:test';
import { formatApiError } from '../server.ts';
import {
  FAST_MODEL_ID,
  FAST_MODELS,
  getThinkingLevelForModel,
  isTransientAiError,
  parseJsonResponse,
  PRIMARY_MODEL_ID,
  withModelRetryAndFallback,
} from '../server/gemini.ts';

test('FAST_MODELS uses gemini-3.1-flash-lite with MINIMAL thinking', () => {
  assert.equal(FAST_MODEL_ID, 'gemini-3.1-flash-lite');
  assert.deepEqual([...FAST_MODELS], ['gemini-3.1-flash-lite']);
  assert.equal(getThinkingLevelForModel('gemini-3.1-flash-lite'), ThinkingLevel.MINIMAL);
});

test('withModelRetryAndFallback retries model on 503 error', async () => {
  const attempts: string[] = [];
  const result = await withModelRetryAndFallback(
    async (model) => {
      attempts.push(model);
      if (attempts.length === 1) {
        throw new Error(
          '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}'
        );
      }
      return { ok: true, model };
    },
    { maxRetriesPerModel: 2, baseDelayMs: 5 }
  );

  assert.deepEqual(attempts, [PRIMARY_MODEL_ID, PRIMARY_MODEL_ID]);
  assert.equal(result.model, PRIMARY_MODEL_ID);
});

test('withModelRetryAndFallback does not retry non-transient client errors', async () => {
  const attempts: string[] = [];
  await assert.rejects(
    () =>
      withModelRetryAndFallback(
        async (model) => {
          attempts.push(model);
          throw new Error('400 INVALID_ARGUMENT: Invalid JSON schema');
        },
        { maxRetriesPerModel: 2, baseDelayMs: 5 }
      ),
    /INVALID_ARGUMENT/
  );
  assert.deepEqual(attempts, [PRIMARY_MODEL_ID]);
});

test('isTransientAiError and parseJsonResponse handle 503 spikes and fenced JSON', () => {
  assert.equal(
    isTransientAiError(
      new Error('{"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}}')
    ),
    true
  );
  assert.equal(isTransientAiError(new Error('400 Bad Request')), false);

  const parsed = parseJsonResponse<{ questions: number[] }>('```json\n{"questions":[1,2,3]}\n```');
  assert.deepEqual(parsed.questions, [1, 2, 3]);
});

test('formatApiError converts raw 503 UNAVAILABLE payloads into clean HTTP 503 messages', () => {
  const formatted = formatApiError(
    new Error(
      '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
    )
  );
  assert.equal(formatted.status, 503);
  assert.match(formatted.message, /temporarily experiencing high demand/i);
  assert.doesNotMatch(formatted.message, /"status":"UNAVAILABLE"/);
});
