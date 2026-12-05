import 'dotenv/config';
import {
  GeminiServiceError,
  generateText,
  getGeminiModel,
} from '../services/geminiClient.js';

async function runSmokeTest() {
  const model = getGeminiModel();
  console.log(`Running Gemini smoke test with model: ${model}`);

  try {
    const text = await generateText(
      'Reply with one short sentence confirming the Gemini API is reachable.'
    );
    console.log('Smoke test passed. Response:', text);
  } catch (error) {
    if (error instanceof GeminiServiceError) {
      console.error(`Smoke test failed [${error.code}]: ${error.message}`);
      if (error.diagnostics) {
        console.error('Diagnostics:', JSON.stringify(error.diagnostics));
      }
    } else {
      console.error('Smoke test failed with an unexpected error.');
    }
    process.exitCode = 1;
  }
}

void runSmokeTest();
