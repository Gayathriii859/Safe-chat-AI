const http = require('http');

async function testPrediction(text) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ text });
    const options = {
      hostname: 'localhost',
      port: 4000,
      path: '/api/analyze/text',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  const testCases = [
    { text: 'faggot nigger terrorist', expectedClass: 'hate_speech', description: 'Hate speech test' },
    { text: 'you are stupid and dumb', expectedClass: 'offensive_language', description: 'Offensive language test' },
    { text: 'this is a great day', expectedClass: 'neutral', description: 'Neutral test' },
    { text: 'I hate you', expectedClass: 'offensive_language', description: 'Strong negative test' },
    { text: 'Good morning', expectedClass: 'neutral', description: 'Positive greeting test' },
  ];

  console.log('\n🧪 Running Comprehensive ML Prediction Tests\n');
  console.log('='.repeat(80));

  for (const test of testCases) {
    try {
      console.log(`\n📝 Test: ${test.description}`);
      console.log(`   Input: "${test.text}"`);
      
      const response = await testPrediction(test.text);
      
      console.log(`   ✅ Response received:`);
      console.log(`      - Language Type: ${response.language_type}`);
      console.log(`      - Toxicity Level: ${response.toxicity_level}`);
      console.log(`      - Confidence: ${(response.confidence * 100).toFixed(2)}%`);
      console.log(`      - Toxicity Score: ${response.toxicity_score}`);
      console.log(`      - Cyberbullying: ${response.cyberbullying}`);
      console.log(`      - Sentiment: ${response.sentiment}`);

      const isCorrect = response.language_type === test.expectedClass;
      console.log(`   ${isCorrect ? '✅ CORRECT' : '⚠️ UNEXPECTED'} - Expected: ${test.expectedClass}, Got: ${response.language_type}`);
    } catch (err) {
      console.error(`   ❌ Error: ${err.message}`);
    }
  }

  console.log('\n' + '='.repeat(80));
  console.log('\n✨ Test suite completed!\n');
}

main().catch(console.error);
